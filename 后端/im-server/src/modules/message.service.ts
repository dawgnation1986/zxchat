import { Injectable } from '@nestjs/common';
import { AuthService, AuthUser } from './auth.service';
import { DbService } from '../db.service';
import { RealtimeService } from './realtime.service';
import { ConfigCenterService } from './config-center.service';
import { fail, nowText, parseJson, textPreview, toDate, toInt } from '../common/http';

type VoicePayload = { path?: string; duration?: number } | null;

export type SendInput = {
  scope?: 'dm' | 'group' | 'public' | 'assistant';
  to_id?: number;
  to_user_id?: number;
  group_id?: number;
  content?: string;
  images?: string[];
  voice?: VoicePayload;
  client_msg_id?: string;
  type?: string;
  extra?: Record<string, any> | null;
};

export type GroupUpdatePayload = { group_id: number };

const FEATURE_KEY: Record<string, string> = {
  dm: 'im.feature.dm',
  group: 'im.feature.group',
  public: 'im.feature.public_room',
  assistant: 'im.feature.file_assistant',
};

/**
 * 消息核心（M1 完整版，见 02 技术栈文档 §5）：
 * - 幂等：client_msg_id 唯一（重复发送返回首次结果，duplicate:true）
 * - 排序：seq = 消息行 id（会话内单调递增游标）
 * - 撤回：im.message.recall_seconds（0=关闭），广播 im:recalled
 * - 会话：单聊 dm:{min}:{max} / 群聊 group:{gid} / 公共群 public / 文件助手 assistant
 * - 会话偏好：conversation_prefs（置顶/免打扰/隐藏/标为未读）
 */
@Injectable()
export class MessageService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly realtime: RealtimeService,
    private readonly config: ConfigCenterService,
  ) {}

  /* ------------------------------------------------------------ 基础工具 */

  dmConversation(a: number, b: number): string {
    const [x, y] = a < b ? [a, b] : [b, a];
    return `dm:${x}:${y}`;
  }

  parseConversation(convId: string): { scope: 'dm' | 'group' | 'public' | 'assistant'; a?: number; b?: number; gid?: number } {
    const id = String(convId || '').trim();
    if (id === 'public') return { scope: 'public' };
    if (id === 'assistant') return { scope: 'assistant' };
    let m = id.match(/^dm:(\d+):(\d+)$/);
    if (m) return { scope: 'dm', a: Number(m[1]), b: Number(m[2]) };
    m = id.match(/^group:(\d+)$/);
    if (m) return { scope: 'group', gid: Number(m[1]) };
    return { scope: 'dm' };
  }

  private previewOf(type: string, content: string, recalled = false): string {
    if (recalled) return '[消息已撤回]';
    switch (type) {
      case 'file':
        return '[文件]';
      case 'voice':
        return '[语音]';
      case 'image':
        return '[图片]';
      case 'transfer':
        return '[转账]';
      case 'red_packet':
      case 'red_packet_tip':
        return '[红包]';
      case 'gift':
        return '[礼物]';
      default:
        return textPreview(content, 40) || (content ? '' : '[消息]');
    }
  }

  private async assertFeature(scope: string): Promise<void> {
    if (!(await this.config.getBool('im.feature.chat', true))) fail('聊天功能已关闭', 403);
    const key = FEATURE_KEY[scope];
    if (key && !(await this.config.getBool(key, true))) fail('该功能已关闭', 403);
  }

  private async normalize(body: SendInput, internal = false) {
    const maxLen = await this.config.getInt('im.message.max_length', 1000);
    const content = String(body.content ?? '').trim();
    const images = Array.isArray(body.images) ? body.images.filter((x) => typeof x === 'string' && x).slice(0, 9) : [];
    const voice = body.voice && typeof body.voice === 'object' && body.voice.path ? { path: String(body.voice.path), duration: Number(body.voice.duration || 0) } : null;
    const extra = internal && body.extra && typeof body.extra === 'object' ? body.extra : null;
    const customType = internal && body.type ? String(body.type) : '';
    if (!content && images.length === 0 && !voice && !customType) fail('消息内容不能为空');
    if (content.length > maxLen) fail(`消息最多 ${maxLen} 字`);
    if (content.length > 1000 && !extra) fail('消息最多 1000 字');
    const type = customType || (voice ? 'voice' : images.length > 0 && !content ? 'image' : 'text');
    return { content: content.slice(0, 1000), images, voice, type, extra };
  }

  /* ------------------------------------------------------------ 行 → 统一消息体 */

  dmPayload(row: any, sender?: AuthUser | null, extraOverride?: Record<string, any> | null) {
    const from = Number(row.from_id);
    const to = Number(row.to_id);
    const extra = extraOverride !== undefined ? extraOverride : parseJson<Record<string, any> | null>(row.extra, null);
    return {
      msg_id: Number(row.id),
      seq: Number(row.seq || row.id),
      client_msg_id: row.client_msg_id || null,
      scope: 'dm',
      conversation_id: this.dmConversation(from, to),
      from_id: from,
      to_id: to,
      content: String(row.content || ''),
      images: parseJson<string[]>(row.images, []),
      voice: parseJson<any>(row.voice, null),
      type: String(row.type || 'text'),
      extra: extra || null,
      read_at: row.read_at || null,
      recalled_at: row.recalled_at || null,
      created_at: String(row.created_at || ''),
      sender: sender || null,
    };
  }

  async dmPayloadWithSender(row: any) {
    const sender = await this.auth.userBrief(Number(row.from_id));
    return this.dmPayload(row, sender);
  }

  async assistantPayload(row: any) {
    const sender = await this.auth.userBrief(Number(row.from_id));
    const extra = parseJson<Record<string, any> | null>(row.extra, null);
    const p = this.dmPayload(row, sender, extra);
    return { ...p, scope: 'assistant', conversation_id: 'assistant', to_id: Number(row.to_id) };
  }

  groupPayload(row: any, sender?: AuthUser | null, member?: { nickname?: string; role?: number } | null) {
    return {
      msg_id: Number(row.id),
      seq: Number(row.seq || row.id),
      client_msg_id: row.client_msg_id || null,
      scope: 'group',
      group_id: Number(row.group_id),
      conversation_id: `group:${row.group_id}`,
      from_id: Number(row.user_id),
      to_id: 0,
      content: String(row.content || ''),
      images: parseJson<string[]>(row.images, []),
      voice: parseJson<any>(row.voice, null),
      type: String(row.type || 'text'),
      file_id: Number(row.file_id || 0),
      extra: parseJson<Record<string, any> | null>(row.extra, null),
      recalled_at: row.recalled_at || null,
      created_at: String(row.created_at || ''),
      sender: sender || null,
      sender_group_nickname: member ? String(member.nickname || '') : '',
      sender_role: member ? Number(member.role || 0) : 0,
    };
  }

  publicPayload(row: any, sender?: AuthUser | null) {
    return {
      msg_id: Number(row.id),
      seq: Number(row.seq || row.id),
      client_msg_id: row.client_msg_id || null,
      scope: 'public',
      conversation_id: 'public',
      from_id: Number(row.user_id),
      to_id: 0,
      content: String(row.content || ''),
      images: parseJson<string[]>(row.images, []),
      voice: parseJson<any>(row.voice, null),
      type: String(row.type || 'text'),
      recalled_at: row.recalled_at || null,
      created_at: String(row.created_at || ''),
      sender: sender || null,
    };
  }

  /* ------------------------------------------------------------ 发送 */

  async send(uid: number, body: SendInput, internal = false) {
    const scope = (body.scope || (body.group_id ? 'group' : body.to_user_id || body.to_id ? 'dm' : 'dm')) as string;
    if (!['dm', 'group', 'public', 'assistant'].includes(scope)) fail('不支持的会话类型');
    await this.assertFeature(scope);
    const { content, images, voice, type, extra } = await this.normalize(body, internal);
    const imagesStore = images.length ? JSON.stringify(images) : null;
    const voiceStore = voice ? JSON.stringify(voice) : null;
    const extraStore = extra ? JSON.stringify(extra) : null;
    const clientMsgId = body.client_msg_id ? String(body.client_msg_id).slice(0, 64) : null;

    if (scope === 'dm') {
      const to = toInt(body.to_id ?? body.to_user_id ?? 0);
      if (!to || to === uid) fail('不能给自己发私信');
      const target = await this.db.first<{ id: number }>('SELECT id FROM users WHERE id = ? AND status = 1 LIMIT 1', [to]);
      if (!target) fail('对方用户不存在');
      if (clientMsgId) {
        const exist = await this.db.first<any>('SELECT * FROM direct_messages WHERE client_msg_id = ? LIMIT 1', [clientMsgId]);
        if (exist) return this.duplicateResult('dm', exist, uid);
      }
      let res;
      try {
        res = await this.db.exec(
          'INSERT INTO direct_messages (from_id, to_id, content, images, voice, type, extra, client_msg_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())',
          [uid, to, content, imagesStore, voiceStore, type, extraStore, clientMsgId],
        );
      } catch (e: any) {
        if (e?.code === 'ER_DUP_ENTRY' && clientMsgId) {
          const exist = await this.db.first<any>('SELECT * FROM direct_messages WHERE client_msg_id = ? LIMIT 1', [clientMsgId]);
          if (exist) return this.duplicateResult('dm', exist, uid);
        }
        throw e;
      }
      const msgId = Number(res.insertId);
      await this.db.exec('UPDATE direct_messages SET seq = id WHERE id = ?', [msgId]);
      const row = await this.db.first<any>('SELECT * FROM direct_messages WHERE id = ?', [msgId]);
      const sender = await this.auth.userBrief(uid);
      const message = this.dmPayload(row, sender, extra);
      const conv = this.dmConversation(uid, to);
      this.realtime.emitToUsers([to, uid], 'im:message', message);
      this.emitConversationDm(uid, to, message);
      return { msg_id: msgId, seq: Number(row.seq || msgId), conversation_id: conv, scope: 'dm', to_id: to, created_at: String(row.created_at), client_msg_id: clientMsgId, message };
    }

    if (scope === 'group') {
      const gid = toInt(body.group_id || 0);
      if (!gid) fail('缺少群 ID');
      const group = await this.db.first<any>('SELECT id, status, muted_all FROM chat_groups WHERE id = ? LIMIT 1', [gid]);
      if (!group || Number(group.status) !== 1) fail('群聊不存在或已解散');
      const member = await this.db.first<any>(
        'SELECT role, status, muted_until, nickname FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1',
        [gid, uid],
      );
      if (!member || Number(member.status) !== 1) fail('你还不在这个群里', 403);
      const until = member.muted_until ? toDate(member.muted_until)?.getTime() || 0 : 0;
      if (until > Date.now()) fail('你已被禁言，暂时不能发言', 403);
      if (Number(group.muted_all) === 1 && Number(member.role) < 1) fail('全员禁言中，只有群主和管理员可以发言', 403);
      if (clientMsgId) {
        const exist = await this.db.first<any>('SELECT * FROM chat_group_messages WHERE client_msg_id = ? LIMIT 1', [clientMsgId]);
        if (exist) return this.duplicateResult('group', exist, uid);
      }
      let res;
      try {
        res = await this.db.exec(
          'INSERT INTO chat_group_messages (group_id, user_id, content, images, voice, type, extra, client_msg_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())',
          [gid, uid, content, imagesStore, voiceStore, type, extraStore, clientMsgId],
        );
      } catch (e: any) {
        if (e?.code === 'ER_DUP_ENTRY' && clientMsgId) {
          const exist = await this.db.first<any>('SELECT * FROM chat_group_messages WHERE client_msg_id = ? LIMIT 1', [clientMsgId]);
          if (exist) return this.duplicateResult('group', exist, uid);
        }
        throw e;
      }
      const msgId = Number(res.insertId);
      await this.db.exec('UPDATE chat_group_messages SET seq = id WHERE id = ?', [msgId]);
      await this.db.exec('UPDATE chat_groups SET updated_at = NOW() WHERE id = ?', [gid]);
      const row = await this.db.first<any>('SELECT * FROM chat_group_messages WHERE id = ?', [msgId]);
      const sender = await this.auth.userBrief(uid);
      const message = this.groupPayload(row, sender, member);
      const uids = await this.activeGroupMemberIds(gid);
      this.realtime.emitToUsers(uids, 'im:message', message);
      this.emitConversationGroup(gid, message, uids);
      return { msg_id: msgId, seq: Number(row.seq || msgId), conversation_id: `group:${gid}`, scope: 'group', group_id: gid, created_at: String(row.created_at), client_msg_id: clientMsgId, message };
    }

    if (scope === 'public') {
      if (!(await this.config.getBool('im.feature.public_room', true))) fail('公共群已关闭', 403);
      if (clientMsgId) {
        const exist = await this.db.first<any>('SELECT * FROM messages WHERE client_msg_id = ? LIMIT 1', [clientMsgId]);
        if (exist) return this.duplicateResult('public', exist, uid);
      }
      const res = await this.db.exec(
        'INSERT INTO messages (user_id, content, images, voice, type, client_msg_id, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
        [uid, content, imagesStore, voiceStore, type, clientMsgId],
      );
      const msgId = Number(res.insertId);
      await this.db.exec('UPDATE messages SET seq = id WHERE id = ?', [msgId]);
      const row = await this.db.first<any>('SELECT * FROM messages WHERE id = ?', [msgId]);
      const sender = await this.auth.userBrief(uid);
      const message = this.publicPayload(row, sender);
      this.realtime.broadcast('im:message', message);
      this.realtime.broadcast('public_update', {});
      return { msg_id: msgId, seq: Number(row.seq || msgId), conversation_id: 'public', scope: 'public', created_at: String(row.created_at), client_msg_id: clientMsgId, message };
    }

    // assistant：只能发给自己（文件传输助手）
    if (clientMsgId) {
      const exist = await this.db.first<any>('SELECT * FROM direct_messages WHERE client_msg_id = ? LIMIT 1', [clientMsgId]);
      if (exist) return this.duplicateResult('assistant', exist, uid);
    }
    const res = await this.db.exec(
      'INSERT INTO direct_messages (from_id, to_id, content, images, voice, type, extra, client_msg_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())',
      [uid, uid, content, imagesStore, voiceStore, type, extraStore, clientMsgId],
    );
    const msgId = Number(res.insertId);
    await this.db.exec('UPDATE direct_messages SET seq = id WHERE id = ?', [msgId]);
    const row = await this.db.first<any>('SELECT * FROM direct_messages WHERE id = ?', [msgId]);
    const message = await this.assistantPayload(row);
    this.realtime.emitToUsers([uid], 'im:message', message);
    return { msg_id: msgId, seq: Number(row.seq || msgId), conversation_id: 'assistant', scope: 'assistant', created_at: String(row.created_at), client_msg_id: clientMsgId, message };
  }

  private async duplicateResult(scope: string, row: any, uid: number) {
    let message: any;
    let convId = '';
    if (scope === 'dm') {
      message = await this.dmPayloadWithSender(row);
      convId = message.conversation_id;
    } else if (scope === 'group') {
      const member = await this.db.first<any>('SELECT nickname, role FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1', [row.group_id, row.user_id]);
      message = this.groupPayload(row, await this.auth.userBrief(Number(row.user_id)), member);
      convId = message.conversation_id;
    } else if (scope === 'public') {
      message = this.publicPayload(row, await this.auth.userBrief(Number(row.user_id)));
      convId = 'public';
    } else {
      message = await this.assistantPayload(row);
      convId = 'assistant';
    }
    void uid;
    return {
      msg_id: Number(row.id),
      seq: Number(row.seq || row.id),
      conversation_id: convId,
      scope,
      created_at: String(row.created_at),
      client_msg_id: row.client_msg_id || null,
      duplicate: true,
      message,
    };
  }

  /* ------------------------------------------------------------ 会话摘要推送 */

  private emitConversationDm(from: number, to: number, message: any) {
    const payload = {
      conversation_id: this.dmConversation(from, to),
      scope: 'dm',
      last_message: { content: this.previewOf(message.type, message.content, !!message.recalled_at), type: message.type, time: message.created_at, from_id: from },
    };
    this.realtime.emitToUsers([from, to], 'im:conversation', payload);
  }

  private emitConversationGroup(gid: number, message: any, uids: number[]) {
    const payload = {
      conversation_id: `group:${gid}`,
      scope: 'group',
      last_message: { content: this.previewOf(message.type, message.content, !!message.recalled_at), type: message.type, time: message.created_at, from_id: message.from_id },
    };
    this.realtime.emitToUsers(uids, 'im:conversation', payload);
  }

  /* ------------------------------------------------------------ 撤回 */

  async recall(uid: number, msgId: number, conversationId: string) {
    const conv = this.parseConversation(conversationId);
    const seconds = await this.config.getInt('im.message.recall_seconds', 120);
    if (seconds <= 0) fail('撤回功能已关闭', 403);
    const id = toInt(msgId);
    if (!id) fail('缺少消息 ID');

    let table = '';
    let row: any = null;
    let uids: number[] = [];
    if (conv.scope === 'dm' && conv.a && conv.b) {
      if (uid !== conv.a && uid !== conv.b) fail('无权操作该会话', 403);
      table = 'direct_messages';
      row = await this.db.first<any>('SELECT * FROM direct_messages WHERE id = ? AND from_id = ? AND to_id = ? LIMIT 1', [id, uid, conv.a === uid ? conv.b : conv.a]);
      uids = [conv.a, conv.b];
    } else if (conv.scope === 'group' && conv.gid) {
      table = 'chat_group_messages';
      row = await this.db.first<any>('SELECT * FROM chat_group_messages WHERE id = ? AND group_id = ? AND user_id = ? LIMIT 1', [id, conv.gid, uid]);
      uids = await this.activeGroupMemberIds(conv.gid);
    } else if (conv.scope === 'public') {
      table = 'messages';
      row = await this.db.first<any>('SELECT * FROM messages WHERE id = ? AND user_id = ? LIMIT 1', [id, uid]);
    } else if (conv.scope === 'assistant') {
      table = 'direct_messages';
      row = await this.db.first<any>('SELECT * FROM direct_messages WHERE id = ? AND from_id = ? AND to_id = ? LIMIT 1', [id, uid, uid]);
      uids = [uid];
    } else {
      fail('会话不存在');
    }
    if (!row) fail('消息不存在或无权撤回', 404);
    if (row.recalled_at) return { msg_id: id, conversation_id: conversationId, already: true };
    const created = toDate(row.created_at)?.getTime() || 0;
    if (Date.now() - created > seconds * 1000) fail(`超过 ${seconds} 秒撤回时限`, 403);
    await this.db.exec(`UPDATE ${table} SET recalled_at = NOW() WHERE id = ?`, [id]);
    const payload = { msg_id: id, conversation_id: conversationId, scope: conv.scope, operator_id: uid };
    if (conv.scope === 'public') this.realtime.broadcast('im:recalled', payload);
    else this.realtime.emitToUsers(uids, 'im:recalled', payload);
    return payload;
  }

  /* ------------------------------------------------------------ 已读 */

  async markRead(uid: number, body: { scope?: string; to_id?: number; group_id?: number; up_to_seq?: number; conversation_id?: string }) {
    let scope = body.scope || '';
    let target = 0;
    if (body.conversation_id) {
      const c = this.parseConversation(body.conversation_id);
      scope = c.scope;
      if (c.scope === 'dm' && c.a && c.b) target = c.a === uid ? c.b : c.a;
      if (c.scope === 'group') target = Number(c.gid || 0);
    }
    if (!scope) scope = body.group_id ? 'group' : 'dm';
    if (scope === 'dm') {
      const from = toInt(body.to_id || target || 0);
      if (!from) return { read: 0 };
      const res = await this.db.exec(
        "UPDATE direct_messages SET read_at = NOW() WHERE to_id = ? AND from_id = ? AND read_at IS NULL AND type NOT IN ('red_packet_tip','system')",
        [uid, from],
      );
      const conv = this.dmConversation(uid, from);
      await this.upsertPref(uid, 'dm', from, { unread_mark: 0 });
      if (await this.config.getBool('im.message.read_receipt', true)) {
        this.realtime.emitToUsers([from], 'im:read', { conversation_id: conv, reader_id: uid, up_to_seq: 0 });
      }
      return { read: Number(res.affectedRows || 0), conversation_id: conv };
    }
    if (scope === 'group') {
      const gid = toInt(body.group_id || target || 0);
      if (!gid) return { read: 0 };
      let upTo = toInt(body.up_to_seq || 0);
      if (upTo <= 0) {
        const last = await this.db.first<{ m: number }>('SELECT MAX(id) AS m FROM chat_group_messages WHERE group_id = ?', [gid]);
        upTo = Number(last?.m || 0);
      }
      if (upTo > 0) {
        await this.db.exec(
          'UPDATE chat_group_members SET last_read_id = GREATEST(last_read_id, ?) WHERE group_id = ? AND user_id = ?',
          [upTo, gid, uid],
        );
        const uids = await this.activeGroupMemberIds(gid);
        this.realtime.emitToUsers(uids, 'im:read', { conversation_id: `group:${gid}`, reader_id: uid, up_to_seq: upTo });
      }
      await this.upsertPref(uid, 'group', gid, { unread_mark: 0 });
      return { read: 1, conversation_id: `group:${gid}`, up_to_seq: upTo };
    }
    if (scope === 'assistant') {
      await this.upsertPref(uid, 'assistant', uid, { unread_mark: 0 });
      return { read: 1 };
    }
    return { read: 0 };
  }

  /* ------------------------------------------------------------ 拉取消息（after_seq 增量） */

  async getMessages(uid: number, conversationId: string, afterSeq = 0, limit = 50) {
    const conv = this.parseConversation(conversationId);
    const lim = Math.max(1, Math.min(100, toInt(limit) || 50));
    const after = Math.max(0, toInt(afterSeq));

    if (conv.scope === 'dm') {
      if (!conv.a || !conv.b || (uid !== conv.a && uid !== conv.b)) fail('无权查看该会话', 403);
      const other = conv.a === uid ? conv.b : conv.a;
      const rows = after > 0
        ? await this.db.query<any>('SELECT * FROM direct_messages WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) AND id > ? ORDER BY id ASC LIMIT ?', [uid, other, other, uid, after, lim])
        : (await this.db.query<any>('SELECT * FROM direct_messages WHERE ((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)) ORDER BY id DESC LIMIT ?', [uid, other, other, uid, lim])).reverse();
      await this.markReadQuiet(uid, 'dm', other);
      const senders = await this.auth.usersBrief(rows.map((r) => Number(r.from_id)));
      const list = rows.map((r) => this.dmPayload(r, senders[Number(r.from_id)] || null));
      const maxSeq = rows.length ? Math.max(...rows.map((r) => Number(r.seq || r.id))) : after;
      return { conversation_id: this.dmConversation(uid, other), list, max_seq: maxSeq, has_more: rows.length === lim && after === 0 };
    }

    if (conv.scope === 'group' && conv.gid) {
      const gid = conv.gid;
      const member = await this.db.first<any>('SELECT role, status, nickname, last_read_id FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1', [gid, uid]);
      if (!member || Number(member.status) !== 1) fail('你还不在这个群里', 403);
      const rows = after > 0
        ? await this.db.query<any>('SELECT * FROM chat_group_messages WHERE group_id = ? AND id > ? ORDER BY id ASC LIMIT ?', [gid, after, lim])
        : (await this.db.query<any>('SELECT * FROM chat_group_messages WHERE group_id = ? ORDER BY id DESC LIMIT ?', [gid, lim])).reverse();
      const maxSeq = rows.length ? Math.max(...rows.map((r) => Number(r.seq || r.id))) : after;
      if (maxSeq > Number(member.last_read_id || 0)) {
        await this.db.exec('UPDATE chat_group_members SET last_read_id = GREATEST(last_read_id, ?) WHERE group_id = ? AND user_id = ?', [maxSeq, gid, uid]);
      }
      await this.upsertPref(uid, 'group', gid, { unread_mark: 0 });
      const senders = await this.auth.usersBrief(rows.map((r) => Number(r.user_id)));
      const members = await this.db.query<any>('SELECT user_id, nickname, role FROM chat_group_members WHERE group_id = ?', [gid]);
      const memberMap = new Map<number, any>(members.map((m) => [Number(m.user_id), m]));
      const list = rows.map((r) => this.groupPayload(r, senders[Number(r.user_id)] || null, memberMap.get(Number(r.user_id))));
      return { conversation_id: `group:${gid}`, list, max_seq: maxSeq, has_more: rows.length === lim && after === 0 };
    }

    if (conv.scope === 'public') {
      const rows = after > 0
        ? await this.db.query<any>('SELECT * FROM messages WHERE id > ? ORDER BY id ASC LIMIT ?', [after, lim])
        : (await this.db.query<any>('SELECT * FROM messages ORDER BY id DESC LIMIT ?', [lim])).reverse();
      const senders = await this.auth.usersBrief(rows.map((r) => Number(r.user_id)));
      const list = rows.map((r) => this.publicPayload(r, senders[Number(r.user_id)] || null));
      const maxSeq = rows.length ? Math.max(...rows.map((r) => Number(r.seq || r.id))) : after;
      return { conversation_id: 'public', list, max_seq: maxSeq, has_more: rows.length === lim && after === 0 };
    }

    if (conv.scope === 'assistant') {
      if (!(await this.config.getBool('im.feature.file_assistant', true))) fail('文件传输助手已关闭', 403);
      const rows = after > 0
        ? await this.db.query<any>('SELECT * FROM direct_messages WHERE from_id = ? AND to_id = ? AND id > ? ORDER BY id ASC LIMIT ?', [uid, uid, after, lim])
        : (await this.db.query<any>('SELECT * FROM direct_messages WHERE from_id = ? AND to_id = ? ORDER BY id DESC LIMIT ?', [uid, uid, lim])).reverse();
      const list = [];
      for (const r of rows) list.push(await this.assistantPayload(r));
      const maxSeq = rows.length ? Math.max(...rows.map((r) => Number(r.seq || r.id))) : after;
      return { conversation_id: 'assistant', list, max_seq: maxSeq, has_more: rows.length === lim && after === 0 };
    }

    fail('会话不存在', 404);
  }

  private async markReadQuiet(uid: number, scene: string, target: number) {
    if (scene === 'dm') {
      await this.db.exec("UPDATE direct_messages SET read_at = NOW() WHERE to_id = ? AND from_id = ? AND read_at IS NULL AND type NOT IN ('red_packet_tip','system')", [uid, target]);
    }
    await this.upsertPref(uid, scene, target, { unread_mark: 0 });
  }

  /* ------------------------------------------------------------ 会话列表 */

  private async prefMap(uid: number): Promise<Map<string, any>> {
    const rows = await this.db.query<any>('SELECT * FROM conversation_prefs WHERE user_id = ?', [uid]);
    return new Map(rows.map((r) => [`${r.scene}:${r.target_id}`, r]));
  }

  private applyPref(item: any, pref: any): any | null {
    let pinned = 0, muted = 0, unreadMark = 0;
    if (pref) {
      pinned = Number(pref.pinned || 0);
      muted = Number(pref.muted || 0);
      unreadMark = Number(pref.unread_mark || 0);
      if (Number(pref.hidden || 0) === 1) {
        const pu = toDate(pref.updated_at)?.getTime() || 0;
        const lt = toDate(item.last_time)?.getTime() || 0;
        // 隐藏后若没有更新的消息 → 不展示；有新消息自动恢复显示
        if (lt <= pu) return null;
      }
    }
    item.pinned = pinned;
    item.muted = muted;
    item.unread_mark = unreadMark;
    if (unreadMark && item.unread === 0 && item.scene !== 'group') item.unread = 1;
    return item;
  }

  async listConversations(uid: number) {
    const prefs = await this.prefMap(uid);
    const items: any[] = [];

    // 单聊
    const peers = await this.db.query<any>(
      `SELECT CASE WHEN from_id = ? THEN to_id ELSE from_id END AS peer_id, MAX(id) AS last_id, COUNT(*) AS cnt
       FROM direct_messages WHERE (from_id = ? OR to_id = ?) AND from_id <> to_id
       GROUP BY peer_id ORDER BY last_id DESC LIMIT 200`,
      [uid, uid, uid],
    );
    if (peers.length) {
      const peerIds = peers.map((p) => Number(p.peer_id));
      const briefs = await this.auth.usersBrief(peerIds);
      for (const p of peers) {
        const peerId = Number(p.peer_id);
        const last = await this.db.first<any>('SELECT * FROM direct_messages WHERE id = ?', [p.last_id]);
        if (!last) continue;
        const unreadRow = await this.db.first<{ c: number }>('SELECT COUNT(*) AS c FROM direct_messages WHERE to_id = ? AND from_id = ? AND read_at IS NULL', [uid, peerId]);
        const brief = briefs[peerId];
        const item: any = {
          conversation_id: this.dmConversation(uid, peerId),
          scene: 'dm',
          target_id: peerId,
          name: brief?.nickname || `用户${peerId}`,
          avatar: brief?.avatar || '',
          unread: Number(unreadRow?.c || 0),
          last_time: String(last.created_at || ''),
          last_message: {
            msg_id: Number(last.id),
            type: last.recalled_at ? 'recalled' : String(last.type || 'text'),
            content: this.previewOf(String(last.type || 'text'), String(last.content || ''), !!last.recalled_at),
            from_id: Number(last.from_id),
            time: String(last.created_at || ''),
          },
        };
        const out = this.applyPref(item, prefs.get(`dm:${peerId}`));
        if (out) items.push(out);
      }
    }

    // 群聊
    if (await this.config.getBool('im.feature.group', true)) {
      const groups = await this.db.query<any>(
        `SELECT g.id, g.name, g.avatar, m.role, m.last_read_id
         FROM chat_group_members m INNER JOIN chat_groups g ON g.id = m.group_id
         WHERE m.user_id = ? AND m.status = 1 AND g.status = 1 ORDER BY g.updated_at DESC LIMIT 200`,
        [uid],
      );
      for (const g of groups) {
        const gid = Number(g.id);
        const last = await this.db.first<any>('SELECT * FROM chat_group_messages WHERE group_id = ? ORDER BY id DESC LIMIT 1', [gid]);
        const unreadRow = await this.db.first<{ c: number }>(
          "SELECT COUNT(*) AS c FROM chat_group_messages WHERE group_id = ? AND id > ? AND user_id <> ? AND type <> 'system'",
          [gid, Number(g.last_read_id || 0), uid],
        );
        const lastType = last ? (last.recalled_at ? 'recalled' : String(last.type || 'text')) : '';
        const item: any = {
          conversation_id: `group:${gid}`,
          scene: 'group',
          target_id: gid,
          name: String(g.name || '群聊'),
          avatar: String(g.avatar || ''),
          unread: Number(unreadRow?.c || 0),
          my_role: Number(g.role || 0),
          last_time: last ? String(last.created_at) : '',
          last_message: last
            ? { msg_id: Number(last.id), type: lastType, content: this.previewOf(String(last.type || 'text'), String(last.content || ''), !!last.recalled_at), from_id: Number(last.user_id), time: String(last.created_at || '') }
            : null,
        };
        const out = this.applyPref(item, prefs.get(`group:${gid}`));
        if (out) items.push(out);
      }
    }

    // 文件传输助手
    if (await this.config.getBool('im.feature.file_assistant', true)) {
      const last = await this.db.first<any>('SELECT * FROM direct_messages WHERE from_id = ? AND to_id = ? ORDER BY id DESC LIMIT 1', [uid, uid]);
      const item: any = {
        conversation_id: 'assistant',
        scene: 'assistant',
        target_id: uid,
        name: '文件传输助手',
        avatar: '',
        unread: 0,
        pinned_default: 1,
        last_time: last ? String(last.created_at) : '',
        last_message: last
          ? { msg_id: Number(last.id), type: last.recalled_at ? 'recalled' : String(last.type || 'text'), content: this.previewOf(String(last.type || 'text'), String(last.content || ''), !!last.recalled_at), from_id: uid, time: String(last.created_at || '') }
          : null,
      };
      const out = this.applyPref(item, prefs.get(`assistant:${uid}`));
      if (out) items.push(out);
    }

    // 公共群
    if (await this.config.getBool('im.feature.public_room', true)) {
      const last = await this.db.first<any>('SELECT * FROM messages ORDER BY id DESC LIMIT 1');
      const item: any = {
        conversation_id: 'public',
        scene: 'public',
        target_id: 0,
        name: await this.config.get('im.public_room.name') || '公共群聊',
        avatar: '',
        unread: 0,
        last_time: last ? String(last.created_at) : '',
        last_message: last
          ? { msg_id: Number(last.id), type: last.recalled_at ? 'recalled' : String(last.type || 'text'), content: this.previewOf(String(last.type || 'text'), String(last.content || ''), !!last.recalled_at), from_id: Number(last.user_id), time: String(last.created_at || '') }
          : null,
      };
      const out = this.applyPref(item, prefs.get('public:0'));
      if (out) items.push(out);
    }

    items.sort((a, b) => {
      const pa = a.pinned || a.pinned_default || 0;
      const pb = b.pinned || b.pinned_default || 0;
      if (pa !== pb) return pb - pa;
      return (toDate(b.last_time)?.getTime() || 0) - (toDate(a.last_time)?.getTime() || 0);
    });
    return { list: items };
  }

  /* ------------------------------------------------------------ 会话偏好 */

  async upsertPref(uid: number, scene: string, targetId: number, patch: Partial<{ pinned: number; muted: number; hidden: number; unread_mark: number }>) {
    const cur = await this.db.first<any>('SELECT * FROM conversation_prefs WHERE user_id = ? AND scene = ? AND target_id = ? LIMIT 1', [uid, scene, targetId]);
    const next = {
      pinned: patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : Number(cur?.pinned || 0),
      muted: patch.muted !== undefined ? (patch.muted ? 1 : 0) : Number(cur?.muted || 0),
      hidden: patch.hidden !== undefined ? (patch.hidden ? 1 : 0) : Number(cur?.hidden || 0),
      unread_mark: patch.unread_mark !== undefined ? (patch.unread_mark ? 1 : 0) : Number(cur?.unread_mark || 0),
    };
    if (patch.hidden !== undefined && patch.hidden) next.unread_mark = 0;
    if (patch.unread_mark !== undefined && patch.unread_mark) next.hidden = 0;
    await this.db.exec(
      `INSERT INTO conversation_prefs (user_id, scene, target_id, pinned, muted, hidden, unread_mark, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
       ON DUPLICATE KEY UPDATE pinned=VALUES(pinned), muted=VALUES(muted), hidden=VALUES(hidden), unread_mark=VALUES(unread_mark), updated_at=NOW()`,
      [uid, scene, targetId, next.pinned, next.muted, next.hidden, next.unread_mark],
    );
    return { scene, target_id: targetId, ...next };
  }

  async setPrefs(uid: number, body: any) {
    let scene = String(body.scene || '').trim();
    let targetId = toInt(body.target_id || 0);
    if (!scene && body.conversation_id) {
      const c = this.parseConversation(String(body.conversation_id));
      scene = c.scope;
      if (c.scope === 'dm' && c.a && c.b) targetId = c.a === uid ? c.b : c.a;
      if (c.scope === 'group') targetId = Number(c.gid || 0);
      if (c.scope === 'assistant') targetId = uid;
    }
    if (!['dm', 'group', 'assistant', 'public'].includes(scene)) fail('不支持的会话类型');
    if (scene !== 'public' && !targetId) fail('缺少会话目标 ID');
    if (scene === 'dm') {
      const exists = await this.db.first<{ id: number }>('SELECT id FROM users WHERE id = ? LIMIT 1', [targetId]);
      if (!exists) fail('用户不存在');
    }
    if (scene === 'group') {
      if (!(await this.isGroupMember(targetId, uid))) fail('你还不在这个群里', 403);
    }
    const patch: any = {};
    for (const k of ['pinned', 'muted', 'hidden', 'unread_mark']) {
      if (body[k] !== undefined) patch[k] = body[k] ? 1 : 0;
    }
    if (!Object.keys(patch).length) fail('没有需要修改的偏好');
    return this.upsertPref(uid, scene, targetId, patch);
  }

  /* ------------------------------------------------------------ 群相关小工具 */

  async isGroupMember(gid: number, uid: number): Promise<boolean> {
    const row = await this.db.first<{ id: number }>(
      'SELECT id FROM chat_group_members WHERE group_id = ? AND user_id = ? AND status = 1 LIMIT 1',
      [gid, uid],
    );
    return !!row;
  }

  async activeGroupMemberIds(gid: number): Promise<number[]> {
    const rows = await this.db.query<{ user_id: number }>('SELECT user_id FROM chat_group_members WHERE group_id = ? AND status = 1', [gid]);
    return rows.map((r) => Number(r.user_id));
  }

  async activeGroupIds(uid: number): Promise<number[]> {
    const rows = await this.db.query<{ group_id: number }>(
      'SELECT m.group_id FROM chat_group_members m INNER JOIN chat_groups g ON g.id = m.group_id WHERE m.user_id = ? AND m.status = 1 AND g.status = 1',
      [uid],
    );
    return rows.map((r) => Number(r.group_id));
  }
}
