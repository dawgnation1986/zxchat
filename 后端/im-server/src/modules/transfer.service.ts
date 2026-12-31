import { Injectable, OnModuleInit } from '@nestjs/common';
import type { PoolConnection } from 'mysql2/promise';
import { DbService } from '../db.service';
import { AuthService } from './auth.service';
import { RealtimeService } from './realtime.service';
import { ConfigCenterService } from './config-center.service';
import { TaskService } from './task.service';
import { MessageService } from './message.service';
import { cents, fail, money, nowText, toDate, toInt } from '../common/http';

async function q<T = any>(conn: PoolConnection, sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await conn.query(sql, params);
  return rows as T[];
}

/**
 * 转账（新模块，P0）：
 * - 仅站内余额（users.balance）+ 流水（balance_logs）
 * - 创建冻结式扣款（直接扣付款方，待收款/超时退回）
 * - 收款确认（入账收款方）/ 收款方主动退还 / 超时自动退回（im.transfer.expire_hours 可配）
 * - 转账卡片消息走 direct_messages(type=transfer, extra=JSON) + Socket.IO 推送
 */
@Injectable()
export class TransferService implements OnModuleInit {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly realtime: RealtimeService,
    private readonly config: ConfigCenterService,
    private readonly tasks: TaskService,
    private readonly messages: MessageService,
  ) {}

  onModuleInit(): void {
    this.tasks.register('transfer-expire', async (payload) => {
      if (payload?.sweep) await this.sweepExpired();
      else if (payload?.id) await this.expireOne(Number(payload.id));
      else await this.sweepExpired();
    });
  }

  private publicTransfer(row: any) {
    return {
      id: Number(row.id),
      from_id: Number(row.from_id),
      to_id: Number(row.to_id),
      amount: Number(row.amount || 0),
      note: String(row.note || ''),
      status: String(row.status || 'pending'),
      msg_id: Number(row.msg_id || 0),
      expires_at: String(row.expires_at || ''),
      accepted_at: row.accepted_at ? String(row.accepted_at) : null,
      refunded_at: row.refunded_at ? String(row.refunded_at) : null,
      created_at: String(row.created_at || ''),
    };
  }

  private async emitTransfer(transfer: any, event = 'im:transfer'): Promise<void> {
    const uids = [transfer.from_id, transfer.to_id];
    this.realtime.emitToUsers(uids, event, transfer);
    if (transfer.msg_id) {
      this.realtime.emitToUsers(uids, 'im:message_update', {
        msg_id: transfer.msg_id,
        conversation_id: this.messages.dmConversation(transfer.from_id, transfer.to_id),
        extra: { transfer_id: transfer.id, amount: transfer.amount, status: transfer.status, note: transfer.note },
      });
    }
  }

  /* ------------------------------------------------------------ 创建 */

  async create(uid: number, body: any) {
    if (!(await this.config.getBool('im.feature.transfer', true))) fail('转账功能已关闭', 403);
    const toId = toInt(body?.to_id ?? body?.to_user_id ?? 0);
    if (!toId || toId === uid) fail('不能给自己转账');
    const amountCents = cents(body?.amount);
    const minCents = cents(await this.config.get('im.transfer.min') || '0.01');
    const maxCents = cents(await this.config.get('im.transfer.max') || '20000');
    if (!Number.isFinite(amountCents) || amountCents <= 0) fail('请输入正确的转账金额');
    if (amountCents < minCents) fail(`单笔转账不能少于 ${money(minCents)} 元`);
    if (amountCents > maxCents) fail(`单笔转账不能超过 ${money(maxCents)} 元`);
    const noteMax = await this.config.getInt('im.transfer.note_max', 60);
    const note = String(body?.note ?? '').trim().slice(0, noteMax);
    const feeRate = Math.max(0, Math.min(0.5, Number(await this.config.get('im.transfer.fee_rate') || '0') || 0));
    const feeCents = Math.round(amountCents * feeRate);
    const totalCents = amountCents + feeCents;
    const expireHours = Math.max(1, await this.config.getInt('im.transfer.expire_hours', 24));
    const expiresAt = new Date(Date.now() + expireHours * 3600 * 1000);

    const targetUser = await this.auth.userBrief(toId);
    if (!targetUser) fail('收款人不存在');
    const me = await this.auth.userBrief(uid);

    const out = await this.db.tx(async (conn) => {
      const [sender] = await q<any>(conn, 'SELECT id, balance FROM users WHERE id = ? FOR UPDATE', [uid]);
      if (!sender) fail('付款账户不存在');
      const balCents = Math.round(Number(sender.balance || 0) * 100);
      if (balCents < totalCents) fail('余额不足');
      const newBal = money(balCents - totalCents);
      await q(conn, 'UPDATE users SET balance = ? WHERE id = ?', [newBal, uid]);
      await q(conn, 'INSERT INTO balance_logs (user_id, type, title, amount, balance) VALUES (?, ?, ?, ?, ?)', [
        uid, 'transfer_out', `转账给 ${targetUser.nickname}`, money(-totalCents), newBal,
      ]);
      const [tres]: any = await conn.query(
        'INSERT INTO transfers (from_id, to_id, amount, note, status, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())',
        [uid, toId, money(amountCents), note, 'pending', nowText(expiresAt)],
      );
      const transferId = Number(tres.insertId);
      const extra = { transfer_id: transferId, amount: money(amountCents), fee: money(feeCents), note, status: 'pending' };
      const [mres]: any = await conn.query(
        "INSERT INTO direct_messages (from_id, to_id, content, type, extra, created_at) VALUES (?, ?, ?, 'transfer', ?, NOW())",
        [uid, toId, note || `转账 ${money(amountCents)} 元`, JSON.stringify(extra)],
      );
      const msgId = Number(mres.insertId);
      await q(conn, 'UPDATE direct_messages SET seq = id WHERE id = ?', [msgId]);
      await q(conn, 'UPDATE transfers SET msg_id = ? WHERE id = ?', [msgId, transferId]);
      return { transferId, msgId, extra };
    });

    const row = await this.db.first<any>('SELECT * FROM transfers WHERE id = ?', [out.transferId]);
    const msgRow = await this.db.first<any>('SELECT * FROM direct_messages WHERE id = ?', [out.msgId]);
    const message = this.messages.dmPayload(msgRow, me, out.extra);
    this.realtime.emitToUsers([toId, uid], 'im:message', message);
    this.realtime.emitToUsers([toId, uid], 'im:conversation', {
      conversation_id: message.conversation_id,
      scope: 'dm',
      last_message: { content: '[转账]', type: 'transfer', time: message.created_at, from_id: uid },
    });
    const delay = expiresAt.getTime() - Date.now();
    if (delay <= 2_147_000_000) await this.tasks.schedule('transfer-expire', { id: out.transferId }, delay);
    return { transfer: this.publicTransfer(row), message };
  }

  /* ------------------------------------------------------------ 收款 / 退还 */

  async accept(uid: number, id: number) {
    const result = await this.db.tx(async (conn) => {
      const [t] = await q<any>(conn, 'SELECT * FROM transfers WHERE id = ? FOR UPDATE', [id]);
      if (!t) fail('转账不存在', 404);
      if (Number(t.to_id) !== uid) fail('只有收款人可以收款', 403);
      if (String(t.status) !== 'pending') fail(String(t.status) === 'accepted' ? '该转账已收款' : '该转账已退回', 409);
      const exp = toDate(t.expires_at)?.getTime() || 0;
      const amountCents = cents(t.amount);
      if (exp <= Date.now()) {
        // 已过期：退款给付款方并标记 expired
        const [fromUser] = await q<any>(conn, 'SELECT balance FROM users WHERE id = ? FOR UPDATE', [t.from_id]);
        const newBal = money(Math.round(Number(fromUser.balance || 0) * 100) + amountCents);
        await q(conn, 'UPDATE users SET balance = ? WHERE id = ?', [newBal, t.from_id]);
        await q(conn, 'INSERT INTO balance_logs (user_id, type, title, amount, balance) VALUES (?, ?, ?, ?, ?)', [
          t.from_id, 'transfer_refund', '转账超时退回', money(amountCents), newBal,
        ]);
        await q(conn, "UPDATE transfers SET status = 'expired', refunded_at = NOW() WHERE id = ?", [id]);
        return { expired: true, row: await q<any>(conn, 'SELECT * FROM transfers WHERE id = ?', [id]) };
      }
      const [toUser] = await q<any>(conn, 'SELECT balance FROM users WHERE id = ? FOR UPDATE', [uid]);
      const newBal = money(Math.round(Number(toUser.balance || 0) * 100) + amountCents);
      await q(conn, 'UPDATE users SET balance = ? WHERE id = ?', [newBal, uid]);
      const fromBrief = await this.auth.userBrief(Number(t.from_id));
      await q(conn, 'INSERT INTO balance_logs (user_id, type, title, amount, balance) VALUES (?, ?, ?, ?, ?)', [
        uid, 'transfer_in', `收款来自 ${fromBrief?.nickname || '用户' + t.from_id}`, money(amountCents), newBal,
      ]);
      await q(conn, "UPDATE transfers SET status = 'accepted', accepted_at = NOW() WHERE id = ?", [id]);
      return { expired: false, row: (await q<any>(conn, 'SELECT * FROM transfers WHERE id = ?', [id]))[0] };
    });
    const transfer = this.publicTransfer(result.row);
    await this.emitTransfer(transfer);
    if (result.expired) fail('转账已过期，已退回付款方', 409);
    return { transfer };
  }

  async refund(uid: number, id: number) {
    const result = await this.db.tx(async (conn) => {
      const [t] = await q<any>(conn, 'SELECT * FROM transfers WHERE id = ? FOR UPDATE', [id]);
      if (!t) fail('转账不存在', 404);
      if (Number(t.to_id) !== uid) fail('只有收款人可以退还', 403);
      if (String(t.status) !== 'pending') fail('该转账已处理，无法退还', 409);
      const exp = toDate(t.expires_at)?.getTime() || 0;
      const expired = exp <= Date.now();
      const amountCents = cents(t.amount);
      const [fromUser] = await q<any>(conn, 'SELECT balance FROM users WHERE id = ? FOR UPDATE', [t.from_id]);
      const newBal = money(Math.round(Number(fromUser.balance || 0) * 100) + amountCents);
      await q(conn, 'UPDATE users SET balance = ? WHERE id = ?', [newBal, t.from_id]);
      const toBrief = await this.auth.userBrief(uid);
      await q(conn, 'INSERT INTO balance_logs (user_id, type, title, amount, balance) VALUES (?, ?, ?, ?, ?)', [
        t.from_id, expired ? 'transfer_refund' : 'transfer_refund', expired ? '转账超时退回' : `${toBrief?.nickname || '对方'} 退还的转账`, money(amountCents), newBal,
      ]);
      await q(conn, expired ? "UPDATE transfers SET status = 'expired', refunded_at = NOW() WHERE id = ?" : "UPDATE transfers SET status = 'refunded', refunded_at = NOW() WHERE id = ?", [id]);
      return (await q<any>(conn, 'SELECT * FROM transfers WHERE id = ?', [id]))[0];
    });
    const transfer = this.publicTransfer(result);
    await this.emitTransfer(transfer);
    return { transfer };
  }

  /* ------------------------------------------------------------ 查询 */

  async list(uid: number, scope = 'all') {
    let where = '(from_id = ? OR to_id = ?)';
    const args: any[] = [uid, uid];
    if (scope === 'in') {
      where = 'to_id = ?';
      args.length = 0;
      args.push(uid);
    } else if (scope === 'out') {
      where = 'from_id = ?';
      args.length = 0;
      args.push(uid);
    }
    const rows = await this.db.query<any>(`SELECT * FROM transfers WHERE ${where} ORDER BY id DESC LIMIT 100`, args);
    const briefs = await this.auth.usersBrief(rows.flatMap((r) => [Number(r.from_id), Number(r.to_id)]));
    const list = rows.map((r) => ({
      ...this.publicTransfer(r),
      from: briefs[Number(r.from_id)] || null,
      to: briefs[Number(r.to_id)] || null,
      direction: Number(r.from_id) === uid ? 'out' : 'in',
    }));
    return { list };
  }

  /* ------------------------------------------------------------ 超时退回 */

  async expireOne(id: number): Promise<void> {
    const changed = await this.db.tx(async (conn) => {
      const [t] = await q<any>(conn, 'SELECT * FROM transfers WHERE id = ? FOR UPDATE', [id]);
      if (!t || String(t.status) !== 'pending') return null;
      const exp = toDate(t.expires_at)?.getTime() || 0;
      if (exp > Date.now()) return null;
      const amountCents = cents(t.amount);
      const [fromUser] = await q<any>(conn, 'SELECT balance FROM users WHERE id = ? FOR UPDATE', [t.from_id]);
      const newBal = money(Math.round(Number(fromUser.balance || 0) * 100) + amountCents);
      await q(conn, 'UPDATE users SET balance = ? WHERE id = ?', [newBal, t.from_id]);
      await q(conn, 'INSERT INTO balance_logs (user_id, type, title, amount, balance) VALUES (?, ?, ?, ?, ?)', [
        t.from_id, 'transfer_refund', '转账超时退回', money(amountCents), newBal,
      ]);
      await q(conn, "UPDATE transfers SET status = 'expired', refunded_at = NOW() WHERE id = ?", [id]);
      return (await q<any>(conn, 'SELECT * FROM transfers WHERE id = ?', [id]))[0];
    });
    if (changed) await this.emitTransfer(this.publicTransfer(changed));
  }

  async sweepExpired(): Promise<number> {
    const rows = await this.db.query<any>("SELECT id FROM transfers WHERE status = 'pending' AND expires_at <= NOW() ORDER BY id ASC LIMIT 100");
    for (const r of rows) {
      try {
        await this.expireOne(Number(r.id));
      } catch {
        /* 单条失败不影响其他 */
      }
    }
    return rows.length;
  }
}
