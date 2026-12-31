#!/usr/bin/env node
/**
 * ZXChat IM Kit · M1 本地冒烟联调
 * 覆盖：Socket.IO /im 握手、im:send↔im:message 双端、幂等、已读、撤回、会话列表、
 *       群管理（建群/消息/禁言/公告/角色/踢人/拉回/退群/解散/群文件）、
 *       文件助手 TTL 3 天 + 过期 410 + 后台改 TTL 生效、
 *       转账（收款/退还/超时自动退回）、朋友圈（好友可见/点赞/评论/@通知/非好友 403/删除）。
 * 用法：先启动服务（SWEEP_INTERVAL_MS=2000 node dist/main.js），再 node scripts/smoke-m1.js
 */
const WebSocket = require('ws');
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}
loadEnv();
const PORT = Number(process.env.PORT || 3001);
const BASE = `http://127.0.0.1:${PORT}`;
const WS_URL = `ws://127.0.0.1:${PORT}/socket.io/?EIO=4&transport=websocket`;
const SECRET = process.env.IM_INTERNAL_SECRET || 'zxchat-local-internal-secret';

const results = [];
function pass(name, extra = '') {
  results.push({ name, ok: true });
  console.log(`  PASS  ${name}${extra ? '  — ' + extra : ''}`);
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/* ------------------------------------------------------------ 最小 Socket.IO v4 客户端（仅依赖 ws） */
class MiniSocket {
  constructor(url, token, uid) {
    this.url = url;
    this.token = token;
    this.uid = uid;
    this.handlers = new Map();
    this.acks = new Map();
    this.ackId = 0;
    this.ws = null;
  }
  on(ev, fn) {
    if (!this.handlers.has(ev)) this.handlers.set(ev, []);
    this.handlers.get(ev).push(fn);
  }
  off(ev, fn) {
    const arr = this.handlers.get(ev) || [];
    const i = arr.indexOf(fn);
    if (i >= 0) arr.splice(i, 1);
  }
  connect(timeout = 5000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url);
      this.ws = ws;
      const timer = setTimeout(() => reject(new Error('socket connect timeout')), timeout);
      ws.on('message', (buf) => {
        const s = buf.toString();
        if (s[0] === '0') {
          ws.send('40/im,' + JSON.stringify({ token: this.token }));
        } else if (s === '2') {
          ws.send('3');
        } else if (s.startsWith('40/im,')) {
          clearTimeout(timer);
          resolve();
        } else if (s.startsWith('44/im,')) {
          clearTimeout(timer);
          reject(new Error('connect_error: ' + s));
        } else if (s.startsWith('42/im,')) {
          try {
            const arr = JSON.parse(s.slice('42/im,'.length));
            const ev = arr[0];
            const data = arr[1];
            for (const fn of [...(this.handlers.get(ev) || [])]) fn(data);
          } catch {
            /* ignore */
          }
        } else if (s.startsWith('43/im,')) {
          const rest = s.slice('43/im,'.length);
          const m = rest.match(/^(\d+)(.*)$/s);
          if (!m) return;
          const id = Number(m[1]);
          let data = null;
          try {
            data = JSON.parse(m[2]);
          } catch {
            data = null;
          }
          const arr = Array.isArray(data) ? data : [data];
          const resolveAck = this.acks.get(id);
          this.acks.delete(id);
          if (resolveAck) resolveAck(arr[0]);
        }
      });
      ws.on('error', (e) => {
        clearTimeout(timer);
        reject(e);
      });
    });
  }
  emitAck(event, payload, timeout = 5000) {
    return new Promise((resolve, reject) => {
      const id = ++this.ackId;
      const timer = setTimeout(() => {
        if (this.acks.has(id)) {
          this.acks.delete(id);
          reject(new Error(`ack timeout: ${event}`));
        }
      }, timeout);
      this.acks.set(id, (data) => {
        clearTimeout(timer);
        resolve(data);
      });
      this.ws.send('42/im,' + id + JSON.stringify([event, payload]));
    });
  }
  waitFor(event, predicate, timeout = 4000) {
    return new Promise((resolve, reject) => {
      const h = (data) => {
        let ok = false;
        try {
          ok = !predicate || !!predicate(data);
        } catch {
          ok = false;
        }
        if (ok) {
          clearTimeout(timer);
          this.off(event, h);
          resolve(data);
        }
      };
      const timer = setTimeout(() => {
        this.off(event, h);
        reject(new Error(`timeout waiting event ${event}`));
      }, timeout);
      this.on(event, h);
    });
  }
  close() {
    try {
      this.ws && this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

/* ------------------------------------------------------------ HTTP helpers */
async function api(method, urlPath, token, body, extraHeaders = {}) {
  const headers = { ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + urlPath, { method, headers, body: payload });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-json */
  }
  return { status: res.status, json, text };
}
async function apiOk(method, urlPath, token, body, extraHeaders) {
  const r = await api(method, urlPath, token, body, extraHeaders);
  if (!r.json || r.json.ok !== true) throw new Error(`${method} ${urlPath} -> ${r.status} ${r.text.slice(0, 200)}`);
  return r.json;
}
async function internal(method, urlPath, body) {
  return apiOk(method, urlPath, null, body, { 'X-IM-Internal-Secret': SECRET });
}

/* ------------------------------------------------------------ main */
(async () => {
  const urlCfg = (() => {
    const url = process.env.DATABASE_URL || '';
    const m = url.match(/^mysql:\/\/([^:@/]+)(?::([^@]*))?@([^:/]+)(?::(\d+))?\/([^?]+)/);
    if (m) return { host: m[3], port: Number(m[4] || 3306), user: decodeURIComponent(m[1]), password: m[2] ? decodeURIComponent(m[2]) : '', database: m[5] };
    return { host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'root', password: process.env.DB_PASS || '', database: process.env.DB_NAME || 'echox' };
  })();
  const db = await mysql.createConnection({ ...urlCfg, timezone: 'local' });

  async function ensureToken(uid) {
    const [rows] = await db.query('SELECT token FROM tokens WHERE user_id = ? AND expires_at > NOW() AND token NOT LIKE "smoke_%" ORDER BY id DESC LIMIT 1', [uid]);
    if (rows.length) return rows[0].token;
    const token = 'smoke_' + require('crypto').randomBytes(16).toString('hex');
    await db.query('INSERT INTO tokens (user_id, token, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))', [uid, token]);
    return token;
  }

  const users = { A: 1, B: 8, C: 16 };
  const tokA = await ensureToken(users.A);
  const tokB = await ensureToken(users.B);
  const tokC = await ensureToken(users.C);

  const [balA0] = await db.query('SELECT balance FROM users WHERE id = ?', [users.A]);
  const [balB0] = await db.query('SELECT balance FROM users WHERE id = ?', [users.B]);
  const origA = balA0[0].balance;
  const origB = balB0[0].balance;

  let a = null;
  let b = null;
  let c = null;
  let failed = 0;
  const ts = Date.now();
  const tempFiles = [];

  try {
    // ---------- T1 健康检查 + Socket 握手
    console.log('\n[T1] 健康检查 / Socket.IO /im 握手');
    const health = await api('GET', '/healthz');
    assert(health.json && health.json.ok === true, 'healthz failed');
    pass('GET /healthz');

    a = new MiniSocket(WS_URL, tokA, users.A);
    b = new MiniSocket(WS_URL, tokB, users.B);
    c = new MiniSocket(WS_URL, tokC, users.C);
    const readyA = a.waitFor('im:ready');
    const readyB = b.waitFor('im:ready');
    await a.connect();
    await b.connect();
    const [ra, rb] = await Promise.all([readyA, readyB]);
    assert(ra.uid === users.A && rb.uid === users.B, 'im:ready uid mismatch');
    await c.connect();
    pass('Socket.IO /im 握手鉴权 + im:ready', `A=${ra.uid} B=${rb.uid}`);

    // 错误 token 应被拒绝
    const bad = new MiniSocket(WS_URL, 'invalid-token', 0);
    const badRejected = await new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), 2500);
      bad.waitFor('im:error', null, 2500).then(() => {
        clearTimeout(t);
        resolve(true);
      }).catch(() => {});
      bad.connect().catch(() => {});
    });
    bad.close();
    assert(badRejected, 'invalid token should get im:error');
    pass('非法 token 被拒绝（im:error）');

    // ---------- T2 DM 实时收发 + 延迟
    console.log('\n[T2] 单聊 DM：im:send ↔ im:message + 幂等 + 已读 + 撤回 + 历史');
    const dmText = `冒烟单聊 ${ts}`;
    const cid = `smoke-dm-${ts}`;
    const recvDm = b.waitFor('im:message', (m) => m.scope === 'dm' && m.content === dmText);
    const t0 = Date.now();
    const ack = await a.emitAck('im:send', { scope: 'dm', to_id: users.B, content: dmText, client_msg_id: cid });
    const got = await recvDm;
    const latency = Date.now() - t0;
    assert(ack.ok === true && ack.msg_id > 0, 'send ack failed: ' + JSON.stringify(ack));
    assert(got.msg_id === ack.msg_id && got.seq === ack.seq, 'msg_id/seq mismatch');
    assert(got.from_id === users.A && got.sender && got.sender.nickname, 'sender missing');
    assert(latency < 1000, 'latency ' + latency + 'ms >= 1000ms');
    pass('im:send ↔ im:message 双端实时收发', `latency=${latency}ms msg_id=${ack.msg_id} seq=${ack.seq}`);
    const convId = ack.conversation_id;

    const dup = await a.emitAck('im:send', { scope: 'dm', to_id: users.B, content: dmText, client_msg_id: cid });
    assert(dup.ok === true && dup.duplicate === true && dup.msg_id === ack.msg_id, 'idempotent failed: ' + JSON.stringify(dup));
    pass('client_msg_id 幂等（重复发送返回同一 msg_id）');

    const convs = await apiOk('GET', '/api/im/conversations', tokB);
    const dmItem = (convs.list || []).find((x) => x.conversation_id === convId);
    assert(dmItem && dmItem.unread >= 1, 'conversation unread not found: ' + JSON.stringify(dmItem));
    assert(dmItem.name === '云栖小鹿', 'peer name mismatch: ' + dmItem.name);
    pass('GET /api/im/conversations（未读/最后消息）', `unread=${dmItem.unread}`);

    const readWait = a.waitFor('im:read', (d) => d.reader_id === users.B && d.conversation_id === convId);
    await apiOk('POST', `/api/im/conversations/${encodeURIComponent(convId)}/read`, tokB, {});
    await readWait;
    const convs2 = await apiOk('GET', '/api/im/conversations', tokB);
    assert((convs2.list || []).find((x) => x.conversation_id === convId).unread === 0, 'unread not cleared');
    pass('已读回执（REST 已读 → 对方收到 im:read）');

    const msg2 = await apiOk('POST', '/api/im/messages', tokA, { scope: 'dm', to_id: users.B, content: `冒烟撤回 ${ts}` });
    const recallWait = b.waitFor('im:recalled', (d) => d.msg_id === msg2.msg_id && d.conversation_id === convId);
    await apiOk('POST', `/api/im/messages/${msg2.msg_id}/recall`, tokA, { conversation_id: convId });
    await recallWait;
    pass('撤回 im:recalled（REST POST /messages/:id/recall）');

    const hist = await apiOk('GET', `/api/im/conversations/${encodeURIComponent(convId)}/messages?after_seq=0&limit=20`, tokB);
    assert((hist.list || []).some((m) => m.msg_id === ack.msg_id), 'history missing dm');
    const hist2 = await apiOk('GET', `/api/im/conversations/${encodeURIComponent(convId)}/messages?after_seq=${ack.seq - 1}&limit=20`, tokB);
    assert(hist2.list.every((m) => m.seq >= ack.seq), 'after_seq filter failed');
    pass('增量拉取 after_seq', `count=${hist.list.length}`);

    const pref = await apiOk('POST', '/api/im/conversations/prefs', tokA, { conversation_id: convId, pinned: 1, muted: 1 });
    assert(pref.pref.pinned === 1 && pref.pref.muted === 1, 'prefs failed');
    const convsA = await apiOk('GET', '/api/im/conversations', tokA);
    const top = convsA.list[0];
    assert(top.conversation_id === convId && top.pinned === 1, 'pinned sort failed');
    await apiOk('POST', '/api/im/conversations/prefs', tokA, { conversation_id: convId, pinned: 0, muted: 0 });
    pass('会话偏好（置顶/免打扰）');

    // ---------- T3 群管理
    console.log('\n[T3] 群管理：建群/群消息/禁言/公告/角色/踢人/拉回/退群/解散');
    const gName = `冒烟群${String(ts).slice(-5)}`;
    const gCreateWait = b.waitFor('im:group_update', null);
    const gCreated = await apiOk('POST', '/api/im/groups', tokA, { name: gName, member_ids: [users.B] });
    const gid = gCreated.group.id;
    await gCreateWait;
    assert(gCreated.group.member_count === 2 && gCreated.group.my_role === 2, 'group create failed');
    pass('建群 + group_update 广播', `gid=${gid}`);

    const gRecvB = b.waitFor('im:message', (m) => m.scope === 'group' && m.group_id === gid);
    const gAck = await a.emitAck('im:send', { scope: 'group', group_id: gid, content: `群消息 ${ts}`, client_msg_id: `smoke-g-${ts}` });
    const gGot = await gRecvB;
    assert(gAck.ok === true && gGot.msg_id === gAck.msg_id && gGot.sender.id === users.A, 'group message failed');
    pass('群消息 im:send ↔ im:message（群成员收到）');

    // B 发群消息
    const gRecvA = a.waitFor('im:message', (m) => m.scope === 'group' && m.group_id === gid && m.from_id === users.B);
    const bAck = await b.emitAck('im:send', { scope: 'group', group_id: gid, content: `B 的群消息 ${ts}` });
    await gRecvA;
    assert(bAck.ok === true, 'B group send failed');
    pass('群成员可发言');

    // 禁言 B 5 分钟
    const muteWait = b.waitFor('im:group_update', (d) => d.group_id === gid);
    await apiOk('POST', `/api/im/groups/${gid}/mute`, tokA, { user_id: users.B, minutes: 5 });
    await muteWait;
    const mutedAck = await b.emitAck('im:send', { scope: 'group', group_id: gid, content: '被禁言后发言' });
    assert(mutedAck.ok === false && /禁言/.test(mutedAck.error), 'muted send should fail: ' + JSON.stringify(mutedAck));
    await apiOk('POST', `/api/im/groups/${gid}/mute`, tokA, { user_id: users.B, minutes: 0 });
    const unmutedAck = await b.emitAck('im:send', { scope: 'group', group_id: gid, content: '解禁后发言' });
    assert(unmutedAck.ok === true, 'unmute failed');
    pass('单人禁言/解除（被禁言发送被拒）');

    // 全员禁言
    await apiOk('POST', `/api/im/groups/${gid}/mute-all`, tokA, { muted_all: 1 });
    const maAck = await b.emitAck('im:send', { scope: 'group', group_id: gid, content: '全员禁言下发言' });
    assert(maAck.ok === false && /全员禁言/.test(maAck.error), 'muted_all should block member');
    const maOwner = await a.emitAck('im:send', { scope: 'group', group_id: gid, content: '群主在全员禁言下发言' });
    assert(maOwner.ok === true, 'owner should still send during muted_all');
    await apiOk('POST', `/api/im/groups/${gid}/mute-all`, tokA, { muted_all: 0 });
    pass('全员禁言（管理员可发言）');

    // 公告
    const noticeWait = b.waitFor('im:group_update', (d) => d.group_id === gid);
    await apiOk('POST', `/api/im/groups/${gid}`, tokA, { notice: '冒烟公告' });
    await noticeWait;
    const gDetail = await apiOk('GET', `/api/im/groups/${gid}`, tokB);
    assert(gDetail.group.notice === '冒烟公告', 'notice not saved');
    pass('群公告修改 + im:group_update');

    // 角色
    await apiOk('POST', `/api/im/groups/${gid}/role`, tokA, { user_id: users.B, role: 1 });
    const gDetail2 = await apiOk('GET', `/api/im/groups/${gid}`, tokB);
    assert(gDetail2.members.find((m) => m.id === users.B).role === 1, 'set role failed');
    await apiOk('POST', `/api/im/groups/${gid}/role`, tokA, { user_id: users.B, role: 0 });
    pass('设置/取消管理员');

    // 踢人 + 拉回
    await apiOk('POST', `/api/im/groups/${gid}/kick`, tokA, { user_id: users.B });
    const kicked = await api('GET', `/api/im/groups/${gid}`, tokB);
    assert(kicked.status === 403, 'kicked member should get 403');
    await apiOk('POST', `/api/im/groups/${gid}/members`, tokA, { member_ids: [users.B] });
    const rejoin = await apiOk('GET', `/api/im/groups/${gid}`, tokB);
    assert(rejoin.group.member_count === 2, 're-add member failed');
    pass('移出成员 / 重新拉人');

    // 群文件
    const fd = new FormData();
    fd.append('file', new Blob([Buffer.from(`group file ${ts}`)], { type: 'text/plain' }), `smoke-${ts}.txt`);
    const gFileWait = b.waitFor('im:message', (m) => m.scope === 'group' && m.type === 'file' && m.extra && m.extra.file_id);
    const gUp = await apiOk('POST', `/api/im/groups/${gid}/files`, tokA, fd);
    const gFileMsg = await gFileWait;
    assert(gUp.file && gUp.file.id > 0 && gUp.file.expires_at, 'group file upload failed');
    const gDl = await fetch(`${BASE}/api/im/files/${gUp.file.id}`, { headers: { Authorization: `Bearer ${tokB}` } });
    const gDlText = await gDl.text();
    assert(gDl.status === 200 && gDlText === `group file ${ts}`, 'group file download failed: ' + gDl.status);
    assert(gFileMsg.extra.file_id === gUp.file.id, 'group file message missing');
    pass('群文件上传 + 消息卡片 + 成员下载', `file_id=${gUp.file.id}`);

    // 退群/解散
    await apiOk('POST', `/api/im/groups/${gid}/leave`, tokB, {});
    assert((await api('GET', `/api/im/groups/${gid}`, tokB)).status === 403, 'left member should get 403');
    await apiOk('POST', `/api/im/groups/${gid}/members`, tokA, { member_ids: [users.B] });
    await apiOk('POST', `/api/im/groups/${gid}/dissolve`, tokA, {});
    const dissolved = await api('GET', `/api/im/groups/${gid}`, tokA);
    assert(dissolved.status === 404, 'dissolved group should 404');
    pass('退群 / 解散');

    // ---------- T4 文件传输助手 + TTL
    console.log('\n[T4] 文件传输助手：TTL 3 天 / 过期 410 / 后台改 TTL 生效');
    const asstFd = new FormData();
    asstFd.append('scene', 'assistant');
    asstFd.append('file', new Blob([Buffer.from(`assistant file ${ts}`)], { type: 'text/plain' }), `note-${ts}.txt`);
    const asstRecv = a.waitFor('im:message', (m) => m.scope === 'assistant' && m.type === 'file');
    const asst = await apiOk('POST', '/api/im/files', tokA, asstFd);
    const asstMsg = await asstRecv;
    assert(asst.file && asst.file.id > 0 && asstMsg.extra.file_id === asst.file.id, 'assistant upload failed');
    const expMs = new Date(asst.file.expires_at).getTime() - Date.now();
    assert(Math.abs(expMs - 3 * 86400 * 1000) < 120 * 1000, 'assistant ttl not 3 days: ' + expMs);
    pass('上传到文件传输助手 + 3 天有效期 + im:message 卡片', `expires_at=${asst.file.expires_at}`);

    const asstList = await apiOk('GET', '/api/im/files/assistant', tokA);
    assert((asstList.list || []).some((f) => f.id === asst.file.id), 'assistant file list missing');
    const convsAsst = await apiOk('GET', '/api/im/conversations', tokA);
    const asstConv = (convsAsst.list || []).find((x) => x.conversation_id === 'assistant');
    assert(asstConv && asstConv.pinned_default === 1, 'assistant conversation missing');
    pass('文件传输助手会话（默认置顶）+ 文件列表');

    // 过期演示：直接把 expires_at 改到过去 → 清理任务标记 → 下载 410
    await db.query('UPDATE im_files SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [asst.file.id]);
    const clean = await internal('POST', '/api/im/internal/files/cleanup', {});
    assert(clean.marked >= 1, 'cleanup marked=0');
    const expiredDl = await api('GET', `/api/im/files/${asst.file.id}?meta=1`, tokA);
    assert(expiredDl.status === 410 && expiredDl.json && /过期/.test(expiredDl.json.error), 'expired file should 410: ' + expiredDl.status);
    const [[expRow]] = await db.query('SELECT expired_at, path FROM im_files WHERE id = ?', [asst.file.id]);
    assert(expRow.expired_at && expRow.path, 'expired_at/path should remain during grace');
    pass('过期：标记 expired_at + 接口 410「文件已过期」', `cleanup marked=${clean.marked}`);

    // 后台改 TTL=7 → 新文件 7 天；改回 3
    await internal('POST', '/api/im/internal/config/set', { k: 'im.file.ttl_days', v: '7', group: 'file', type: 'int' });
    const fd7 = new FormData();
    fd7.append('scene', 'assistant');
    fd7.append('file', new Blob([Buffer.from('ttl7')], { type: 'text/plain' }), 'ttl7.txt');
    const up7 = await apiOk('POST', '/api/im/files', tokA, fd7);
    const exp7 = new Date(up7.file.expires_at).getTime() - Date.now();
    assert(Math.abs(exp7 - 7 * 86400 * 1000) < 120 * 1000, 'ttl 7 not applied: ' + exp7);
    await internal('POST', '/api/im/internal/config/set', { k: 'im.file.ttl_days', v: '3', group: 'file', type: 'int' });
    const fd3 = new FormData();
    fd3.append('scene', 'assistant');
    fd3.append('file', new Blob([Buffer.from('ttl3')], { type: 'text/plain' }), 'ttl3.txt');
    const up3 = await apiOk('POST', '/api/im/files', tokA, fd3);
    const exp3 = new Date(up3.file.expires_at).getTime() - Date.now();
    assert(Math.abs(exp3 - 3 * 86400 * 1000) < 120 * 1000, 'ttl 3 not restored: ' + exp3);
    const cfg = await apiOk('GET', '/api/im/config', null);
    assert(Number(cfg.config['im.file.ttl_days']) === 3, 'config endpoint ttl mismatch');
    pass('后台改 TTL(im.file.ttl_days=7) 即时生效 → 改回 3');

    // ---------- T5 转账
    console.log('\n[T5] 转账：创建/收款/退还/超时自动退回');
    await db.query('UPDATE users SET balance = ? WHERE id = ?', ['100.00', users.A]);
    await db.query('UPDATE users SET balance = ? WHERE id = ?', ['20.00', users.B]);
    const getBal = async (uid) => Number((await db.query('SELECT balance FROM users WHERE id = ?', [uid]))[0][0].balance);

    const tMsgWait = b.waitFor('im:message', (m) => m.scope === 'dm' && m.type === 'transfer');
    const tr1 = await apiOk('POST', '/api/im/transfers', tokA, { to_id: users.B, amount: 12.34, note: `冒烟转账 ${ts}` });
    const tMsg = await tMsgWait;
    assert(tr1.transfer.status === 'pending' && tMsg.extra.transfer_id === tr1.transfer.id, 'transfer create failed');
    assert((await getBal(users.A)) === 87.66, 'A balance after transfer: ' + (await getBal(users.A)));
    pass('发起转账（扣款 + 转账卡片消息）', `id=${tr1.transfer.id}`);

    const accWait = a.waitFor('im:transfer', (d) => d.id === tr1.transfer.id && d.status === 'accepted');
    await apiOk('POST', `/api/im/transfers/${tr1.transfer.id}/accept`, tokB, {});
    await accWait;
    assert((await getBal(users.B)) === 32.34 && (await getBal(users.A)) === 87.66, 'accept balance mismatch');
    pass('收款确认（入账收款方 + im:transfer 推送）');

    const tr2 = await apiOk('POST', '/api/im/transfers', tokA, { to_id: users.B, amount: 5, note: '冒烟退还' });
    const refWait = a.waitFor('im:transfer', (d) => d.id === tr2.transfer.id && d.status === 'refunded');
    await apiOk('POST', `/api/im/transfers/${tr2.transfer.id}/refund`, tokB, {});
    await refWait;
    assert((await getBal(users.A)) === 87.66 && (await getBal(users.B)) === 32.34, 'refund balance mismatch');
    pass('收款方主动退还（退回付款方）');

    const expWait = a.waitFor('im:transfer', (d) => d.id && d.status === 'expired', 12000);
    const tr3 = await apiOk('POST', '/api/im/transfers', tokA, { to_id: users.B, amount: 1, note: '冒烟超时' });
    assert((await getBal(users.A)) === 86.66, 'balance after tr3');
    await db.query('UPDATE transfers SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [tr3.transfer.id]);
    const expEv = await expWait;
    assert(expEv.id === tr3.transfer.id, 'expired event transfer id mismatch');
    assert((await getBal(users.A)) === 87.66, 'expire refund balance mismatch: ' + (await getBal(users.A)));
    const trList = await apiOk('GET', '/api/im/transfers?scope=out', tokA);
    assert((trList.list || []).find((t) => t.id === tr3.transfer.id).status === 'expired', 'transfer status not expired');
    pass('24h 超时自动退回（Worker 扫描 → 退款 + im:transfer expired）');

    // ---------- T6 朋友圈
    console.log('\n[T6] 朋友圈：发布/好友可见/非好友 403/点赞/评论通知/删除');
    const mText = `冒烟朋友圈 ${ts}`;
    const mNew = await apiOk('POST', '/api/im/moments', tokA, { content: mText, visibility: 'friends' });
    const momentId = mNew.moment.id;
    const feedB = await apiOk('GET', '/api/im/moments?scope=friends', tokB);
    assert((feedB.list || []).some((m) => m.id === momentId), 'friend B should see moment');
    const feedC = await api('GET', `/api/im/moments/${momentId}`, tokC);
    assert(feedC.status === 403, 'non-friend C should get 403, got ' + feedC.status);
    pass('发布动态 + 好友可见 / 非好友 403');

    const like = await apiOk('POST', `/api/im/moments/${momentId}/like`, tokB, {});
    assert(like.liked === true && like.likes_count === 1, 'like failed');
    const cmtWait = a.waitFor('im:moment', (d) => d.type === 'moment_comment' && d.moment_id === momentId);
    const cmt = await apiOk('POST', `/api/im/moments/${momentId}/comments`, tokB, { content: '冒烟评论' });
    await cmtWait;
    assert(cmt.comment.content === '冒烟评论', 'comment failed');
    const detail = await apiOk('GET', `/api/im/moments/${momentId}`, tokA);
    assert(detail.moment.likes.length === 1 && detail.moment.comments.length === 1, 'detail enrich failed');
    pass('点赞 + 评论 + 作者收到 im:moment 通知');

    await apiOk('DELETE', `/api/im/moments/${momentId}`, tokA, {});
    const feedAfter = await apiOk('GET', '/api/im/moments?scope=friends', tokB);
    assert(!(feedAfter.list || []).some((m) => m.id === momentId), 'deleted moment still in feed');
    pass('删除动态（软删，动态流不再出现）');

    // ---------- T7 内部接口统计
    console.log('\n[T7] 内部接口 / 统计');
    const stats = await internal('GET', '/api/im/internal/stats', undefined);
    assert(stats.stats && stats.stats.users > 0 && stats.stats.files_expired >= 1, 'stats failed');
    pass('GET /api/im/internal/stats', `users=${stats.stats.users} files=${stats.stats.active || stats.stats.files_active}`);
  } catch (e) {
    failed++;
    console.error('\n  FAIL  ' + (e && e.stack ? e.stack.split('\n').slice(0, 3).join('\n        ') : e));
  } finally {
    try {
      await db.query('UPDATE users SET balance = ? WHERE id = ?', [origA, users.A]);
      await db.query('UPDATE users SET balance = ? WHERE id = ?', [origB, users.B]);
    } catch {
      /* ignore */
    }
    try {
      await db.query("UPDATE im_config SET v = '3' WHERE k = 'im.file.ttl_days'");
    } catch {
      /* ignore */
    }
    a && a.close();
    b && b.close();
    c && c.close();
    await db.end();
  }

  console.log(`\n===== 冒烟结果：${results.length} passed, ${failed} failed =====`);
  process.exit(failed ? 1 : 0);
})();
