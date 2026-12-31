import { Injectable } from '@nestjs/common';
import { DbService } from '../db.service';
import { AuthService } from './auth.service';
import { RealtimeService } from './realtime.service';
import { ConfigCenterService } from './config-center.service';
import { fail, toDate, toInt } from '../common/http';

/**
 * 群管理（迁移自 PHP `groups.php` 全部 20 个接口语义，直连现有 4 张群表）
 * 所有写操作都会通过 Socket.IO 广播 `im:group_update`（后台改额度/禁言/删消息同理）。
 */
@Injectable()
export class GroupService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly realtime: RealtimeService,
    private readonly config: ConfigCenterService,
  ) {}

  /* ------------------------------------------------------------ 基础查询 */

  private async quotaGlobalMb(): Promise<number> {
    const v = await this.config.getInt('im.group.file_quota_mb', 20);
    return Math.max(1, Math.min(200, v || 20));
  }

  private quotaEffective(group: any, global: number): number {
    const own = Number(group.file_quota_mb || 0);
    if (own <= 0) return global;
    return Math.max(1, Math.min(global, own));
  }

  private async generateCode(): Promise<string> {
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    for (let t = 0; t < 10; t++) {
      let code = '';
      for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
      const row = await this.db.first<any>('SELECT id FROM chat_groups WHERE invite_code = ? LIMIT 1', [code]);
      if (!row) return code;
    }
    return Math.random().toString(36).slice(2, 12).padEnd(8, '0');
  }

  async find(id: number): Promise<any | null> {
    if (!id) return null;
    return this.db.first<any>('SELECT * FROM chat_groups WHERE id = ? LIMIT 1', [id]);
  }

  private async findMember(gid: number, uid: number): Promise<any | null> {
    return this.db.first<any>('SELECT * FROM chat_group_members WHERE group_id = ? AND user_id = ? LIMIT 1', [gid, uid]);
  }

  private requireAlive(group: any): any {
    if (Number(group.status) !== 1) fail('群聊已解散', 404);
    return group;
  }

  async requireMember(gid: number, uid: number): Promise<[any, any]> {
    const group = await this.find(gid);
    if (!group) fail('群聊不存在', 404);
    this.requireAlive(group);
    const member = await this.findMember(gid, uid);
    if (!member || Number(member.status) !== 1) fail('你还不在这个群里', 403);
    return [group, member];
  }

  async requireAdmin(gid: number, uid: number): Promise<[any, any]> {
    const [group, member] = await this.requireMember(gid, uid);
    if (Number(member.role) < 1) fail('只有群主或管理员可以这样操作', 403);
    return [group, member];
  }

  async requireOwner(gid: number, uid: number): Promise<[any, any]> {
    const [group, member] = await this.requireMember(gid, uid);
    if (Number(member.role) !== 2) fail('只有群主可以这样操作', 403);
    return [group, member];
  }

  async memberCount(gid: number): Promise<number> {
    const r = await this.db.first<{ c: number }>('SELECT COUNT(*) AS c FROM chat_group_members WHERE group_id = ? AND status = 1', [gid]);
    return Number(r?.c || 0);
  }

  async activeMemberIds(gid: number): Promise<number[]> {
    const rows = await this.db.query<any>('SELECT user_id FROM chat_group_members WHERE group_id = ? AND status = 1', [gid]);
    return rows.map((r) => Number(r.user_id));
  }

  private async systemMessage(gid: number, text: string): Promise<void> {
    await this.db.exec("INSERT INTO chat_group_messages (group_id, user_id, content, type, created_at) VALUES (?, 0, ?, 'system', NOW())", [gid, String(text).slice(0, 200)]);
    await this.db.exec('UPDATE chat_groups SET updated_at = NOW() WHERE id = ?', [gid]);
  }

  private isMuted(group: any, member: any): [boolean, string, string] {
    const role = Number(member.role || 0);
    const until = member.muted_until ? toDate(member.muted_until)?.getTime() || 0 : 0;
    if (until > Date.now()) {
      const d = new Date(until);
      const label = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      return [true, label, `你已被禁言至 ${label}`];
    }
    if (Number(group.muted_all) === 1 && role < 1) return [true, '', '全员禁言中，只有群主和管理员可以发言'];
    return [false, '', ''];
  }

  private async publicView(group: any, uid: number, withCode = true) {
    const member = uid > 0 ? await this.findMember(Number(group.id), uid) : null;
    const isIn = !!(member && Number(member.status) === 1);
    const role = isIn ? Number(member.role) : -1;
    let muted = false;
    let mutedUntilText = '';
    if (isIn) {
      const [m, label] = this.isMuted(group, member);
      muted = m;
      mutedUntilText = label;
    }
    const globalMb = await this.quotaGlobalMb();
    return {
      id: Number(group.id),
      name: String(group.name || ''),
      avatar: String(group.avatar || ''),
      description: String(group.description || ''),
      notice: String(group.notice || ''),
      owner_id: Number(group.owner_id || 0),
      join_mode: Number(group.join_mode || 0),
      invite_code: withCode ? String(group.invite_code || '') : '',
      muted_all: Number(group.muted_all || 0),
      member_count: await this.memberCount(Number(group.id)),
      max_members: Number(group.max_members || 200),
      file_quota_mb: this.quotaEffective(group, globalMb),
      file_quota_own: Number(group.file_quota_mb || 0),
      file_quota_global: globalMb,
      my_role: role,
      my_status: member ? Number(member.status) : 0,
      my_nickname: member ? String(member.nickname || '') : '',
      muted,
      muted_until_text: mutedUntilText,
      created_at: String(group.created_at || ''),
    };
  }

  private memberPublic(row: any) {
    const until = row.muted_until ? toDate(row.muted_until)?.getTime() || 0 : 0;
    return {
      id: Number(row.user_id),
      username: String(row.username || ''),
      nickname: String(row.nickname || row.username || ''),
      group_nickname: String(row.group_nickname || ''),
      avatar: String(row.avatar || ''),
      role: Number(row.role || 0),
      status: Number(row.status || 0),
      muted: until > Date.now(),
      muted_until: until > Date.now() ? String(row.muted_until) : '',
      joined_at: String(row.joined_at || ''),
    };
  }

  private async memberRows(gid: number, statuses: number[]) {
    const ph = statuses.map(() => '?').join(',');
    const rows = await this.db.query<any>(
      `SELECT m.user_id, m.role, m.nickname AS group_nickname, m.muted_until, m.status, m.joined_at,
              u.username, u.nickname, u.avatar
       FROM chat_group_members m INNER JOIN users u ON u.id = m.user_id
       WHERE m.group_id = ? AND m.status IN (${ph})
       ORDER BY (m.role = 2) DESC, (m.role = 1) DESC, m.id ASC LIMIT 300`,
      [gid, ...statuses],
    );
    return rows.map((r) => this.memberPublic(r));
  }

  private async pendingMembers(group: any, uid: number) {
    const me = await this.findMember(Number(group.id), uid);
    if (!me || Number(me.role) < 1) return [];
    return this.memberRows(Number(group.id), [2]);
  }

  async notifyGroup(gid: number, extraUids: number[] = []): Promise<void> {
    const ids = Array.from(new Set([...(await this.activeMemberIds(gid)), ...extraUids.map(Number).filter((n) => n > 0)]));
    this.realtime.emitToUsers(ids, 'im:group_update', { group_id: gid });
    this.realtime.emitToGroup(gid, 'im:group_update', { group_id: gid });
  }

  /* ------------------------------------------------------------ 列表 / 创建 / 详情 */

  async list(uid: number) {
    const rows = await this.db.query<any>(
      `SELECT g.*, m.role AS my_role, m.nickname AS my_group_nickname, m.muted_until AS my_muted_until, m.last_read_id
       FROM chat_group_members m INNER JOIN chat_groups g ON g.id = m.group_id
       WHERE m.user_id = ? AND m.status = 1 AND g.status = 1
       ORDER BY g.updated_at DESC, g.id DESC LIMIT 100`,
      [uid],
    );
    const list = [];
    for (const r of rows) {
      const gid = Number(r.id);
      const last = await this.db.first<any>('SELECT * FROM chat_group_messages WHERE group_id = ? ORDER BY id DESC LIMIT 1', [gid]);
      const unread = await this.db.first<{ c: number }>(
        "SELECT COUNT(*) AS c FROM chat_group_messages WHERE group_id = ? AND id > ? AND user_id <> ? AND type <> 'system'",
        [gid, Number(r.last_read_id || 0), uid],
      );
      let preview = '';
      if (last) {
        const t = String(last.type || 'text');
        if (t === 'file') preview = '[文件]';
        else if (t === 'voice') preview = '[语音]';
        else if (t === 'system') preview = String(last.content || '').slice(0, 40);
        else preview = String(last.content || '').slice(0, 40) || '[图片]';
      }
      const g = await this.publicView(r, uid);
      list.push({
        ...g,
        my_role: Number(r.my_role || 0),
        last_message: preview,
        last_time: last ? String(last.created_at) : String(r.created_at),
        unread: Number(unread?.c || 0),
      });
    }
    return { list };
  }

  async create(uid: number, body: any) {
    const name = String(body?.name || '').trim();
    const desc = String(body?.description || '').trim();
    const joinMode = Math.max(0, Math.min(2, toInt(body?.join_mode, 0)));
    const rawMembers: number[] = Array.isArray(body?.member_ids) ? body.member_ids.map(Number) : [];
    if (name.length < 2) fail('群名称至少 2 个字');
    if (name.length > 30) fail('群名称最多 30 个字');
    if (desc.length > 200) fail('群介绍最多 200 字');
    const maxMembers = Math.max(2, await this.config.getInt('im.group.max_members', 200));
    let members = Array.from(new Set(rawMembers.filter((v) => v > 0 && v !== uid)));
    members = members.slice(0, Math.max(1, maxMembers - 1));

    const code = await this.generateCode();
    const res = await this.db.exec(
      'INSERT INTO chat_groups (name, description, owner_id, join_mode, invite_code, max_members, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, NOW(), NOW())',
      [name, desc, uid, joinMode, code, maxMembers],
    );
    const gid = Number(res.insertId);
    await this.db.exec('INSERT INTO chat_group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 2, 1, NOW())', [gid, uid]);
    for (const mid of members) {
      const v = await this.db.first<any>('SELECT id FROM users WHERE id = ? AND status = 1 LIMIT 1', [mid]);
      if (v) {
        await this.db.exec('INSERT IGNORE INTO chat_group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 0, 1, NOW())', [gid, mid]);
      }
    }
    const me = await this.auth.userBrief(uid);
    await this.systemMessage(gid, `${me?.nickname || me?.username || '用户'} 创建了群聊`);
    await this.notifyGroup(gid, members);
    const group = await this.find(gid);
    return { group: await this.publicView(group, uid) };
  }

  async detail(uid: number, gid: number) {
    const [group] = await this.requireMember(gid, uid);
    return {
      group: await this.publicView(group, uid),
      members: await this.memberRows(gid, [1, 2]),
      pending: await this.pendingMembers(group, uid),
    };
  }

  async members(uid: number, gid: number) {
    const [group] = await this.requireMember(gid, uid);
    return { members: await this.memberRows(gid, [1, 2]), pending: await this.pendingMembers(group, uid) };
  }

  /* ------------------------------------------------------------ 资料 / 头像 / 邀请码 */

  async update(uid: number, gid: number, body: any) {
    const [group] = await this.requireAdmin(gid, uid);
    const fields: string[] = [];
    const args: any[] = [];
    if (body?.name !== undefined && body?.name !== null) {
      const name = String(body.name).trim();
      if (name && name !== String(group.name)) {
        if (name.length < 2 || name.length > 30) fail('群名称需 2-30 个字');
        fields.push('name = ?');
        args.push(name);
      }
    }
    if (body?.description !== undefined && body?.description !== null) {
      const desc = String(body.description).trim();
      if (desc.length > 200) fail('群介绍最多 200 字');
      fields.push('description = ?');
      args.push(desc);
    }
    if (body?.notice !== undefined && body?.notice !== null) {
      const notice = String(body.notice).trim();
      if (notice.length > 500) fail('群公告最多 500 字');
      fields.push('notice = ?');
      args.push(notice);
    }
    if (body?.join_mode !== undefined && body?.join_mode !== null) {
      fields.push('join_mode = ?');
      args.push(Math.max(0, Math.min(2, toInt(body.join_mode, 0))));
    }
    if (body?.file_quota_mb !== undefined && body?.file_quota_mb !== null) {
      fail('群附件额度只允许在管理后台统一设置', 403);
    }
    if (!fields.length) fail('没有需要修改的内容');
    fields.push('updated_at = NOW()');
    args.push(gid);
    await this.db.exec(`UPDATE chat_groups SET ${fields.join(', ')} WHERE id = ?`, args);
    if (body?.notice !== undefined && body?.notice !== null && String(body.notice).trim() !== String(group.notice || '')) {
      await this.systemMessage(gid, '群公告已更新');
    }
    await this.notifyGroup(gid);
    return { group: await this.publicView(await this.find(gid), uid) };
  }

  async inviteReset(uid: number, gid: number) {
    await this.requireAdmin(gid, uid);
    const code = await this.generateCode();
    await this.db.exec('UPDATE chat_groups SET invite_code = ?, updated_at = NOW() WHERE id = ?', [code, gid]);
    await this.notifyGroup(gid);
    return { group: await this.publicView(await this.find(gid), uid) };
  }

  async setAvatar(uid: number, gid: number, relPath: string) {
    await this.requireAdmin(gid, uid);
    await this.db.exec('UPDATE chat_groups SET avatar = ?, updated_at = NOW() WHERE id = ?', [relPath, gid]);
    const me = await this.auth.userBrief(uid);
    await this.systemMessage(gid, `${me?.nickname || me?.username || '用户'} 更新了群头像`);
    await this.notifyGroup(gid);
    return { group: await this.publicView(await this.find(gid), uid) };
  }

  /* ------------------------------------------------------------ 成员 / 审批 / 加入 */

  async addMembers(uid: number, gid: number, memberIds: any) {
    const [group, member] = await this.requireMember(gid, uid);
    const raw: number[] = Array.isArray(memberIds) ? memberIds.map(Number) : [];
    const ids = Array.from(new Set(raw.filter((v) => v > 0 && v !== uid)));
    if (!ids.length) fail('请选择要邀请的成员');
    const isAdmin = Number(member.role) >= 1;
    const joinMode = Number(group.join_mode || 0);
    if (!isAdmin && joinMode === 2) fail('本群仅群主或管理员可以拉人');
    const maxMembers = Number(group.max_members) || 200;
    let current = await this.memberCount(gid);
    let added = 0;
    let pending = 0;
    const me = await this.auth.userBrief(uid);
    for (const mid of ids) {
      const valid = await this.db.first<any>('SELECT id FROM users WHERE id = ? AND status = 1 LIMIT 1', [mid]);
      if (!valid) continue;
      const exist = await this.findMember(gid, mid);
      if (exist && Number(exist.status) === 1) continue;
      if (current + added >= maxMembers) break;
      const status = isAdmin ? 1 : joinMode === 1 ? 2 : 1;
      if (status === 1) {
        current++;
        added++;
        const target = await this.auth.userBrief(mid);
        await this.systemMessage(gid, `${me?.nickname || me?.username || '用户'} 邀请 ${target?.nickname || '用户' + mid} 加入了群聊`);
      } else {
        pending++;
      }
      if (exist) await this.db.exec('UPDATE chat_group_members SET status = ?, role = 0 WHERE group_id = ? AND user_id = ?', [status, gid, mid]);
      else await this.db.exec('INSERT INTO chat_group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 0, ?, NOW())', [gid, mid, status]);
    }
    await this.db.exec('UPDATE chat_groups SET updated_at = NOW() WHERE id = ?', [gid]);
    await this.notifyGroup(gid, ids);
    const message = added ? '已加入群聊' : pending ? '已提交入群申请，等待管理员审核' : '没有可邀请的成员';
    return { data: { added, pending, group: await this.publicView(await this.find(gid), uid) }, message };
  }

  async preview(uid: number, id: number, code: string) {
    const group = id > 0 ? await this.find(id) : code ? await this.findByCode(code) : null;
    if (!group) fail('群聊不存在', 404);
    if (Number(group.status) !== 1) fail('群聊已解散', 404);
    const member = uid > 0 ? await this.findMember(Number(group.id), uid) : null;
    const mc = String(code || '').trim();
    let canJoin = Number(group.join_mode) === 0 || Number(group.join_mode) === 1 || (mc !== '' && mc === String(group.invite_code));
    if (member && Number(member.status) === 1) canJoin = true;
    const owner = await this.auth.userBrief(Number(group.owner_id));
    return { group: await this.publicView(group, uid, false), owner, my_status: member ? Number(member.status) : 0, can_join: canJoin };
  }

  private async findByCode(code: string): Promise<any | null> {
    const c = String(code || '').trim();
    if (!/^[a-zA-Z0-9]{4,20}$/.test(c)) return null;
    return this.db.first<any>('SELECT * FROM chat_groups WHERE invite_code = ? LIMIT 1', [c]);
  }

  async join(uid: number, gid: number, code: string) {
    const group = await this.find(gid);
    if (!group) fail('群聊不存在', 404);
    this.requireAlive(group);
    const c = String(code || '').trim();
    const exist = await this.findMember(gid, uid);
    if (exist && Number(exist.status) === 1) {
      return { data: { group: await this.publicView(group, uid), joined: true }, message: '已经在群里了' };
    }
    if (exist && Number(exist.status) === 2) fail('已提交入群申请，等待管理员审核', 409);
    const maxMembers = Number(group.max_members) || 200;
    if ((await this.memberCount(gid)) >= maxMembers) fail('群成员已满');
    const mode = Number(group.join_mode || 0);
    const byCode = c !== '' && c === String(group.invite_code);
    if (mode === 2 && !byCode) fail('本群仅凭邀请或群二维码加入');
    const status = mode === 1 && !byCode ? 2 : 1;
    if (exist) await this.db.exec('UPDATE chat_group_members SET status = ? WHERE group_id = ? AND user_id = ?', [status, gid, uid]);
    else await this.db.exec('INSERT INTO chat_group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 0, ?, NOW())', [gid, uid, status]);
    if (status === 1) {
      const me = await this.auth.userBrief(uid);
      await this.systemMessage(gid, `${me?.nickname || me?.username || '用户'} 加入了群聊`);
      await this.notifyGroup(gid);
      return { data: { group: await this.publicView(await this.find(gid), uid), joined: true }, message: '已加入群聊' };
    }
    await this.notifyGroup(gid, [uid]);
    return { data: { group: await this.publicView(group, uid), joined: false, pending: true }, message: '已提交入群申请，等待管理员审核' };
  }

  /* ------------------------------------------------------------ 管理操作 */

  async setRole(uid: number, gid: number, targetUid: number, role: number) {
    await this.requireOwner(gid, uid);
    if (targetUid === uid) fail('不能修改自己的群主身份');
    const target = await this.findMember(gid, targetUid);
    if (!target || Number(target.status) !== 1) fail('该成员不在群里');
    const next = toInt(role, 0) === 1 ? 1 : 0;
    await this.db.exec('UPDATE chat_group_members SET role = ? WHERE group_id = ? AND user_id = ?', [next, gid, targetUid]);
    const me = await this.auth.userBrief(uid);
    const who = await this.auth.userBrief(targetUid);
    const owner = me?.nickname || me?.username || '用户';
    const name = who?.nickname || `用户${targetUid}`;
    await this.systemMessage(gid, next === 1 ? `${owner} 将 ${name} 设为管理员` : `${owner} 取消了 ${name} 的管理员身份`);
    await this.notifyGroup(gid);
    return { data: { role: next }, message: next === 1 ? '已设为管理员' : '已取消管理员' };
  }

  async muteMember(uid: number, gid: number, targetUid: number, minutesRaw: number) {
    const [, me] = await this.requireAdmin(gid, uid);
    const target = await this.findMember(gid, targetUid);
    if (!target || Number(target.status) !== 1) fail('该成员不在群里');
    const targetRole = Number(target.role || 0);
    if (targetRole === 2) fail('不能禁言群主');
    if (Number(me.role) !== 2 && targetRole === 1) fail('管理员不能禁言其他管理员');
    const minutes = toInt(minutesRaw, 0);
    const meBrief = await this.auth.userBrief(uid);
    const targetBrief = await this.auth.userBrief(targetUid);
    if (minutes <= 0) {
      await this.db.exec('UPDATE chat_group_members SET muted_until = NULL WHERE group_id = ? AND user_id = ?', [gid, targetUid]);
      await this.notifyGroup(gid);
      return { data: { muted: false }, message: '已解除禁言' };
    }
    const m = Math.min(minutes, 43200);
    await this.db.exec('UPDATE chat_group_members SET muted_until = DATE_ADD(NOW(), INTERVAL ? MINUTE) WHERE group_id = ? AND user_id = ?', [m, gid, targetUid]);
    const label = m >= 60 ? `${(m / 60).toFixed(1)} 小时` : `${m} 分钟`;
    await this.systemMessage(gid, `${meBrief?.nickname || meBrief?.username || '用户'} 将 ${targetBrief?.nickname || '用户' + targetUid} 禁言 ${label}`);
    await this.notifyGroup(gid);
    return { data: { muted: true, minutes: m }, message: `已禁言 ${label}` };
  }

  async muteAll(uid: number, gid: number, mutedAll: any) {
    await this.requireAdmin(gid, uid);
    const on = mutedAll ? 1 : 0;
    await this.db.exec('UPDATE chat_groups SET muted_all = ?, updated_at = NOW() WHERE id = ?', [on, gid]);
    const me = await this.auth.userBrief(uid);
    await this.systemMessage(gid, `${me?.nickname || me?.username || '用户'} ${on ? '开启了全员禁言' : '关闭了全员禁言'}`);
    await this.notifyGroup(gid);
    return { data: { muted_all: on, group: await this.publicView(await this.find(gid), uid) }, message: on ? '已开启全员禁言' : '已关闭全员禁言' };
  }

  async kick(uid: number, gid: number, targetUid: number) {
    const [, me] = await this.requireAdmin(gid, uid);
    if (targetUid === uid) fail('不能移出自己，请使用退出群聊');
    const target = await this.findMember(gid, targetUid);
    if (!target || Number(target.status) !== 1) fail('该成员不在群里');
    if (Number(target.role) === 2) fail('不能移出群主');
    if (Number(me.role) !== 2 && Number(target.role) === 1) fail('管理员不能移出其他管理员');
    await this.db.exec('UPDATE chat_group_members SET status = 0, role = 0, muted_until = NULL WHERE group_id = ? AND user_id = ?', [gid, targetUid]);
    const meBrief = await this.auth.userBrief(uid);
    const targetBrief = await this.auth.userBrief(targetUid);
    await this.systemMessage(gid, `${meBrief?.nickname || meBrief?.username || '用户'} 将 ${targetBrief?.nickname || '用户' + targetUid} 移出了群聊`);
    await this.notifyGroup(gid, [targetUid]);
    return { data: { removed: true }, message: '已移出群聊' };
  }

  async setNickname(uid: number, gid: number, targetUid: number, nicknameRaw: any) {
    const [, me] = await this.requireMember(gid, uid);
    if (targetUid !== uid && Number(me.role) < 1) fail('只有群主或管理员可以修改他人群昵称', 403);
    const target = await this.findMember(gid, targetUid);
    if (!target || Number(target.status) !== 1) fail('该成员不在群里');
    const nick = String(nicknameRaw ?? '').trim();
    if (nick.length > 20) fail('群昵称最多 20 个字');
    await this.db.exec('UPDATE chat_group_members SET nickname = ? WHERE group_id = ? AND user_id = ?', [nick, gid, targetUid]);
    await this.notifyGroup(gid);
    return { data: { nickname: nick }, message: '已保存群昵称' };
  }

  async approve(uid: number, gid: number, targetUid: number, actionRaw: string) {
    const [group] = await this.requireAdmin(gid, uid);
    const target = await this.findMember(gid, targetUid);
    if (!target || Number(target.status) !== 2) fail('没有待审核的申请');
    const action = String(actionRaw || 'approve').trim();
    if (action === 'reject') {
      await this.db.exec('UPDATE chat_group_members SET status = 0 WHERE group_id = ? AND user_id = ?', [gid, targetUid]);
      await this.notifyGroup(gid, [targetUid]);
      return { data: { approved: false }, message: '已拒绝' };
    }
    const maxMembers = Number(group.max_members) || 200;
    if ((await this.memberCount(gid)) >= maxMembers) fail('群成员已满');
    await this.db.exec('UPDATE chat_group_members SET status = 1 WHERE group_id = ? AND user_id = ?', [gid, targetUid]);
    const targetBrief = await this.auth.userBrief(targetUid);
    await this.systemMessage(gid, `${targetBrief?.nickname || '用户' + targetUid} 加入了群聊`);
    await this.notifyGroup(gid, [targetUid]);
    return { data: { approved: true }, message: '已同意入群' };
  }

  async leave(uid: number, gid: number) {
    const [, member] = await this.requireMember(gid, uid);
    if (Number(member.role) === 2) fail('群主不能直接退出，请先解散群聊');
    await this.db.exec('UPDATE chat_group_members SET status = 0, role = 0, muted_until = NULL WHERE group_id = ? AND user_id = ?', [gid, uid]);
    const me = await this.auth.userBrief(uid);
    await this.systemMessage(gid, `${me?.nickname || me?.username || '用户'} 退出了群聊`);
    await this.notifyGroup(gid, [uid]);
    return { data: { left: true }, message: '已退出群聊' };
  }

  async dissolve(uid: number, gid: number) {
    await this.requireOwner(gid, uid);
    await this.db.exec('UPDATE chat_groups SET status = 0, updated_at = NOW() WHERE id = ?', [gid]);
    await this.systemMessage(gid, '群主已解散群聊');
    await this.notifyGroup(gid);
    return { data: { dissolved: true }, message: '群聊已解散' };
  }

  /** 校验发消息/发文件权限（被禁言 / 全员禁言抛错） */
  async requireSendable(gid: number, uid: number): Promise<[any, any]> {
    const [group, member] = await this.requireMember(gid, uid);
    const [muted, , reason] = this.isMuted(group, member);
    if (muted) fail(reason, 403);
    return [group, member];
  }

  async quotaForGroup(group: any): Promise<number> {
    const globalMb = await this.quotaGlobalMb();
    return this.quotaEffective(group, globalMb);
  }
}
