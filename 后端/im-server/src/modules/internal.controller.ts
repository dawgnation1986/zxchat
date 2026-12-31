import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { InternalGuard } from '../common/auth.guard';
import { fail, ok, toInt } from '../common/http';
import { ConfigCenterService } from './config-center.service';
import { GroupService } from './group.service';
import { FileService } from './file.service';
import { DbService } from '../db.service';
import { RealtimeService } from './realtime.service';

/**
 * 内部接口（Laravel 后台 → Node IM）：`X-IM-Internal-Secret`
 * - 配置热刷新 / 写配置
 * - 后台群管理动作（禁言/踢人/删消息/解散/恢复/单群额度）2.5s 内 WS 生效
 * - 文件过期清理手动触发、统计
 */
@Controller('api/im/internal')
@UseGuards(InternalGuard)
export class InternalController {
  constructor(
    private readonly config: ConfigCenterService,
    private readonly groups: GroupService,
    private readonly files: FileService,
    private readonly db: DbService,
    private readonly realtime: RealtimeService,
  ) {}

  @Post('config/refresh')
  async refreshConfig() {
    this.config.invalidate();
    return ok({});
  }

  @Post('config/set')
  async setConfig(@Body() body: any) {
    const k = String(body?.k || '').trim();
    if (!k || !k.startsWith('im.')) fail('配置键必须以 im. 开头');
    const v = body?.v === undefined || body?.v === null ? '' : typeof body.v === 'boolean' ? (body.v ? '1' : '0') : String(body.v);
    const grp = String(body?.group || k.split('.')[1] || 'general');
    const type = String(body?.type || (['0', '1'].includes(v) ? 'bool' : /^-?\d+(\.\d+)?$/.test(v) ? 'number' : 'string'));
    await this.db.exec(
      'INSERT INTO im_config (`k`, `v`, `group`, `type`, updated_at) VALUES (?, ?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE `v`=VALUES(`v`), `group`=VALUES(`group`), `type`=VALUES(`type`), updated_at=NOW()',
      [k, v, grp, type],
    );
    this.config.invalidate();
    return ok({ k, v });
  }

  @Post('files/cleanup')
  async cleanup() {
    return ok(await this.files.sweep());
  }

  @Post('group-action')
  async groupAction(@Body() body: any) {
    const action = String(body?.action || '');
    const gid = toInt(body?.group_id ?? body?.id ?? 0);
    if (!gid) fail('缺少 group_id');
    const group = await this.groups.find(gid);
    if (!group) fail('群聊不存在', 404);
    const owner = Number(group.owner_id || 0);
    if (!owner) fail('群主缺失');

    if (action === 'mute') {
      const res = await this.groups.muteMember(owner, gid, toInt(body?.user_id ?? body?.member_user_id ?? 0), toInt(body?.minutes ?? 0, 0));
      return ok(res.data, res.message);
    }
    if (action === 'mute_all') {
      const res = await this.groups.muteAll(owner, gid, body?.muted_all);
      return ok(res.data, res.message);
    }
    if (action === 'kick') {
      const res = await this.groups.kick(owner, gid, toInt(body?.user_id ?? body?.member_user_id ?? 0));
      return ok(res.data, res.message);
    }
    if (action === 'dissolve') {
      const res = await this.groups.dissolve(owner, gid);
      return ok(res.data, res.message);
    }
    if (action === 'restore') {
      await this.db.exec('UPDATE chat_groups SET status = 1, updated_at = NOW() WHERE id = ?', [gid]);
      await this.groups.notifyGroup(gid);
      return ok({ restored: true }, '群聊已恢复');
    }
    if (action === 'set_quota') {
      const mb = Math.max(0, Math.min(200, toInt(body?.file_quota_mb ?? 0, 0)));
      await this.db.exec('UPDATE chat_groups SET file_quota_mb = ?, updated_at = NOW() WHERE id = ?', [mb, gid]);
      await this.groups.notifyGroup(gid);
      return ok({ file_quota_mb: mb }, '群附件额度已更新');
    }
    if (action === 'delete_message') {
      const msgId = toInt(body?.message_id ?? body?.msg_id ?? 0);
      if (!msgId) fail('缺少 message_id');
      await this.db.exec('DELETE FROM chat_group_messages WHERE id = ? AND group_id = ?', [msgId, gid]);
      const uids = await this.groups.activeMemberIds(gid);
      this.realtime.emitToUsers(uids, 'im:recalled', { msg_id: msgId, conversation_id: `group:${gid}`, scope: 'group', operator_id: 0 });
      await this.groups.notifyGroup(gid);
      return ok({ deleted: true }, '消息已删除');
    }
    fail('不支持的后台操作：' + action);
  }

  @Get('stats')
  async stats() {
    const one = async (sql: string, args: any[] = []) => Number((await this.db.first<{ c: number }>(sql, args))?.c || 0);
    const today = new Date();
    const dayStart = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')} 00:00:00`;
    return ok({
      stats: {
        users: await one('SELECT COUNT(*) AS c FROM users WHERE status = 1'),
        dm_messages_today: await one('SELECT COUNT(*) AS c FROM direct_messages WHERE created_at >= ?', [dayStart]),
        group_messages_today: await one('SELECT COUNT(*) AS c FROM chat_group_messages WHERE created_at >= ?', [dayStart]),
        public_messages_today: await one('SELECT COUNT(*) AS c FROM messages WHERE created_at >= ?', [dayStart]),
        groups: await one('SELECT COUNT(*) AS c FROM chat_groups WHERE status = 1'),
        files_active: await one('SELECT COUNT(*) AS c FROM im_files WHERE expired_at IS NULL'),
        files_expired: await one('SELECT COUNT(*) AS c FROM im_files WHERE expired_at IS NOT NULL'),
        files_bytes: await one('SELECT COALESCE(SUM(size),0) AS c FROM im_files'),
        transfers_pending: await one("SELECT COUNT(*) AS c FROM transfers WHERE status = 'pending'"),
        transfers_total: await one('SELECT COUNT(*) AS c FROM transfers'),
        moments: await one('SELECT COUNT(*) AS c FROM moments WHERE deleted_at IS NULL'),
      },
    });
  }
}
