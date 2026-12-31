import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { DbService } from '../db.service';
import { ConfigCenterService } from './config-center.service';
import { MessageService } from './message.service';
import { RealtimeService } from './realtime.service';
import { TaskService } from './task.service';
import { fail, nowText, toDate } from '../common/http';

export type UploadedFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };
export type UploadScene = 'assistant' | 'group' | 'dm' | 'moment';

const DEFAULT_EXT = [
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'pdf', 'txt', 'md', 'zip', 'rar', '7z', 'tar', 'gz',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'mp3', 'mp4', 'wav', 'amr', 'apk', 'json', 'xml', 'epub',
];

/**
 * 文件服务（M1）：统一 `im_files` 表，按场景 TTL 计算 `expires_at`（默认 3 天，`im_config` 可配），
 * 过期后 `expired_at` 标记、下载返回 410，宽限期后物理删除（BullMQ / 定时 sweep）。
 */
@Injectable()
export class FileService implements OnModuleInit {
  private readonly logger = new Logger('FileService');

  constructor(
    private readonly db: DbService,
    private readonly config: ConfigCenterService,
    private readonly messages: MessageService,
    private readonly realtime: RealtimeService,
    private readonly tasks: TaskService,
  ) {}

  onModuleInit(): void {
    this.tasks.register('file-expire', async (payload) => {
      if (payload?.sweep) await this.sweep();
      else if (payload?.id) await this.expireOne(Number(payload.id));
      else await this.sweep();
    });
  }

  uploadDir(): string {
    return process.env.UPLOAD_DIR || path.resolve(process.cwd(), 'storage', 'uploads');
  }

  private appBase(): string {
    return String(process.env.APP_BASE_URL || `http://127.0.0.1:${process.env.PORT || 3001}`).replace(/\/+$/, '');
  }

  private absPath(rel: string): string {
    return path.join(this.uploadDir(), rel.replace(/^[\\/]+/, ''));
  }

  private allowedExts(): string[] {
    return DEFAULT_EXT;
  }

  async saveAvatar(uid: number, file: UploadedFile): Promise<string> {
    if (!file?.buffer?.length) fail('请选择要上传的图片');
    if (file.size > 6 * 1024 * 1024) fail('群头像不能超过 6MB');
    const ext = path.extname(file.originalname || '').replace('.', '').toLowerCase();
    if (!['jpg', 'jpeg', 'png', 'webp'].includes(ext)) fail('群头像只支持 jpg / png / webp 图片');
    const name = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const dir = path.join(this.uploadDir(), 'group_avatar');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), file.buffer);
    void uid;
    return `group_avatar/${name}`;
  }

  filePublic(row: any) {
    const exp = toDate(row.expires_at);
    const expired = !!row.expired_at || (!!exp && exp.getTime() <= Date.now());
    return {
      id: Number(row.id),
      uploader_id: Number(row.uploader_id),
      scene: String(row.scene),
      group_id: Number(row.group_id || 0),
      name: String(row.name || ''),
      ext: String(row.ext || ''),
      size: Number(row.size || 0),
      mime: String(row.mime || ''),
      url: `${this.appBase()}/api/im/files/${Number(row.id)}`,
      expires_at: row.expires_at ? String(row.expires_at) : null,
      expired,
      expired_at: row.expired_at ? String(row.expired_at) : null,
      created_at: String(row.created_at || ''),
    };
  }

  /**
   * 上传：scene=assistant 时同时写入文件传输助手会话（自己给自己）；scene=group 时写入群消息。
   */
  async upload(uid: number, file: UploadedFile, opts: { scene?: string; group_id?: number; to_id?: number }) {
    const scene = (opts.scene || 'assistant') as UploadScene;
    if (!['assistant', 'group', 'dm', 'moment'].includes(scene)) fail('不支持的文件场景');
    if (!file || !file.buffer || !file.size) fail('请选择要上传的文件');
    if (scene === 'assistant' && !(await this.config.getBool('im.feature.file_assistant', true))) fail('文件传输助手已关闭', 403);
    if (scene === 'group' && !(await this.config.getBool('im.feature.group', true))) fail('群聊功能已关闭', 403);

    const ext = path.extname(file.originalname || '').replace('.', '').toLowerCase();
    const allow = (await this.config.getRaw('im.file.allowed_ext')).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    const allowExt = allow.length ? allow : this.allowedExts();
    if (!ext || !allowExt.includes(ext)) fail(`不支持的文件类型：${ext || '未知'}`);

    const groupId = Number(opts.group_id || 0);
    let maxMb = await this.config.getInt('im.file.max_mb', 20);
    if (scene === 'group') {
      if (!groupId) fail('缺少群 ID');
      const group = await this.db.first<any>('SELECT * FROM chat_groups WHERE id = ? AND status = 1 LIMIT 1', [groupId]);
      if (!group) fail('群聊不存在或已解散', 404);
      const member = await this.db.first<any>('SELECT role, status, muted_until FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1', [groupId, uid]);
      if (!member || Number(member.status) !== 1) fail('你还不在这个群里', 403);
      const until = member.muted_until ? toDate(member.muted_until)?.getTime() || 0 : 0;
      if (until > Date.now()) fail('你已被禁言，暂时不能发言', 403);
      if (Number(group.muted_all) === 1 && Number(member.role) < 1) fail('全员禁言中，只有群主和管理员可以发言', 403);
      const globalMb = Math.max(1, Math.min(200, (await this.config.getInt('im.group.file_quota_mb', 20)) || 20));
      const own = Number(group.file_quota_mb || 0);
      maxMb = own > 0 ? Math.max(1, Math.min(globalMb, own)) : globalMb;
    }
    if (file.size > maxMb * 1024 * 1024) {
      fail(scene === 'group' ? `文件不能超过 ${maxMb}MB（群附件额度）` : `文件不能超过 ${maxMb}MB`);
    }

    const ttlDays = await this.config.fileTtlDays(scene);
    const expiresAt = ttlDays > 0 ? new Date(Date.now() + ttlDays * 86400 * 1000) : null;
    const name = path.basename(file.originalname || `file.${ext}`).slice(0, 120);
    const stored = `${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const sub = `files/${scene}`;
    const dir = path.join(this.uploadDir(), sub);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, stored), file.buffer);
    const rel = `${sub}/${stored}`;

    const res = await this.db.exec(
      'INSERT INTO im_files (uploader_id, scene, group_id, name, ext, size, path, mime, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())',
      [uid, scene, groupId, name, ext, file.size, rel, String(file.mimetype || 'application/octet-stream').slice(0, 80), expiresAt ? nowText(expiresAt) : null],
    );
    const fileId = Number(res.insertId);
    const row = await this.db.first<any>('SELECT * FROM im_files WHERE id = ?', [fileId]);
    const pub = this.filePublic(row);

    if (expiresAt) {
      const delay = expiresAt.getTime() - Date.now();
      if (delay <= 2_147_000_000) await this.tasks.schedule('file-expire', { id: fileId }, delay);
    }

    // 消息卡片：assistant / group / dm 各自落消息并推送
    let message: any = null;
    if (scene === 'assistant' || scene === 'group' || scene === 'dm') {
      const body: any = {
        scope: scene,
        type: 'file',
        content: name,
        extra: { file_id: fileId, name, ext, size: file.size, expires_at: pub.expires_at },
      };
      if (scene === 'group') body.group_id = groupId;
      if (scene === 'dm') body.to_id = Number(opts.to_id || 0);
      const sent = await this.messages.send(uid, body, true);
      message = sent.message;
    }
    return { file: pub, message };
  }

  /** 权限 + 有效期校验 → 返回文件行（供下载/元信息） */
  async requireReadable(uid: number, fileId: number): Promise<any> {
    const row = await this.db.first<any>('SELECT * FROM im_files WHERE id = ? LIMIT 1', [fileId]);
    if (!row) fail('文件不存在', 404);
    const scene = String(row.scene);
    const uploader = Number(row.uploader_id);
    if (scene === 'assistant' && uploader !== uid) fail('无权访问该文件', 403);
    if (scene === 'group') {
      const ok = await this.db.first<any>('SELECT id FROM chat_group_members WHERE group_id = ? AND user_id = ? AND status = 1 LIMIT 1', [Number(row.group_id), uid]);
      if (!ok) fail('你还不在这个群里', 403);
    }
    if (scene === 'moment' && uploader !== uid) {
      // 朋友圈图片：登录用户可看（动态本身受可见性控制）
    }
    if (scene === 'dm' && uploader !== uid) {
      // 私聊文件：会话双方可读
      const other = await this.db.first<any>(
        "SELECT id FROM direct_messages WHERE type = 'file' AND ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) AND extra LIKE ? LIMIT 1",
        [uploader, uid, uid, uploader, `%"file_id":${Number(row.id)}%`],
      );
      if (!other) {
        const ref = await this.db.first<any>(
          "SELECT id FROM direct_messages WHERE (from_id = ? OR to_id = ?) AND extra LIKE ? LIMIT 1",
          [uid, uid, `%"file_id":${Number(row.id)}%`],
        );
        if (!ref) fail('无权访问该文件', 403);
      }
    }
    const exp = toDate(row.expires_at);
    if (row.expired_at || (exp && exp.getTime() <= Date.now())) fail('文件已过期', 410);
    return row;
  }

  async meta(uid: number, fileId: number) {
    const row = await this.requireReadable(uid, fileId);
    return { file: this.filePublic(row) };
  }

  async resolveDownload(uid: number, fileId: number): Promise<{ abs: string; name: string; mime: string; size: number }> {
    const row = await this.requireReadable(uid, fileId);
    const abs = this.absPath(String(row.path || ''));
    if (!row.path || !fs.existsSync(abs)) fail('文件已过期或已被清理', 410);
    return { abs, name: String(row.name || 'file'), mime: String(row.mime || 'application/octet-stream'), size: Number(row.size || 0) };
  }

  async listAssistant(uid: number) {
    if (!(await this.config.getBool('im.feature.file_assistant', true))) fail('文件传输助手已关闭', 403);
    const rows = await this.db.query<any>("SELECT * FROM im_files WHERE uploader_id = ? AND scene = 'assistant' ORDER BY id DESC LIMIT 100", [uid]);
    return { list: rows.map((r) => this.filePublic(r)) };
  }

  /* ------------------------------------------------------------ 过期清理 */

  async expireOne(fileId: number): Promise<void> {
    await this.db.exec('UPDATE im_files SET expired_at = NOW() WHERE id = ? AND expired_at IS NULL AND expires_at IS NOT NULL AND expires_at <= NOW()', [fileId]);
  }

  async sweep(): Promise<{ marked: number; removed: number }> {
    const marked = await this.db.exec(
      'UPDATE im_files SET expired_at = NOW() WHERE expires_at IS NOT NULL AND expired_at IS NULL AND expires_at <= NOW()',
    );
    const grace = Math.max(0, await this.config.getInt('im.file.expire_grace_hours', 24));
    const cutoff = nowText(new Date(Date.now() - grace * 3600 * 1000));
    const rows = await this.db.query<any>("SELECT id, path FROM im_files WHERE expired_at IS NOT NULL AND path <> '' AND expired_at <= ? LIMIT 200", [cutoff]);
    let removed = 0;
    for (const r of rows) {
      const abs = this.absPath(String(r.path));
      try {
        if (fs.existsSync(abs)) fs.unlinkSync(abs);
      } catch (e: any) {
        this.logger.warn(`unlink ${r.path} failed: ${e?.message || e}`);
        continue;
      }
      await this.db.exec("UPDATE im_files SET path = '' WHERE id = ?", [Number(r.id)]);
      removed++;
    }
    const markedCount = Number((marked as any)?.affectedRows || 0);
    if (markedCount || removed) this.logger.log(`文件过期清理：标记 ${markedCount}，物理删除 ${removed}`);
    return { marked: markedCount, removed };
  }
}
