import { Injectable } from '@nestjs/common';
import * as crypto from 'crypto';
import * as bcrypt from 'bcryptjs';
import { DbService } from '../db.service';
import { fail } from '../common/http';

export type AuthUser = { id: number; username: string; nickname: string; avatar: string };

/** 鉴权适配：兼容现有 Echox `tokens` 表；配置 JWT_SECRET 后可换 JWT（TODO M2） */
@Injectable()
export class AuthService {
  constructor(private readonly db: DbService) {}

  async verifyToken(token: string): Promise<number> {
    const t = String(token || '').trim();
    if (!t) return 0;
    const row = await this.db.first<{ id: number }>(
      `SELECT u.id FROM tokens t INNER JOIN users u ON u.id = t.user_id
       WHERE t.token = ? AND t.expires_at > NOW() AND u.status = 1 LIMIT 1`,
      [t],
    );
    return row ? Number(row.id) : 0;
  }

  async userBrief(uid: number): Promise<AuthUser | null> {
    const row = await this.db.first<any>('SELECT id, username, nickname, avatar FROM users WHERE id = ? LIMIT 1', [uid]);
    if (!row) return null;
    return {
      id: Number(row.id),
      username: String(row.username || ''),
      nickname: String(row.nickname || row.username || '用户'),
      avatar: String(row.avatar || ''),
    };
  }

  async usersBrief(ids: number[]): Promise<Record<number, AuthUser>> {
    const uniq = Array.from(new Set(ids.map(Number).filter((n) => n > 0)));
    const map: Record<number, AuthUser> = {};
    if (!uniq.length) return map;
    const ph = uniq.map(() => '?').join(',');
    const rows = await this.db.query<any>(`SELECT id, username, nickname, avatar FROM users WHERE id IN (${ph})`, uniq);
    for (const r of rows) {
      map[Number(r.id)] = {
        id: Number(r.id),
        username: String(r.username || ''),
        nickname: String(r.nickname || r.username || '用户'),
        avatar: String(r.avatar || ''),
      };
    }
    return map;
  }

  /** 账号 + 密码登录（校验 echox.users.password，PHP password_hash bcrypt 兼容），签发 30 天 token */
  async loginPassword(account: string, password: string) {
    const u = String(account || '').trim();
    const p = String(password || '');
    if (!u || !p) fail('请输入账号和密码');
    const row = await this.db.first<any>('SELECT id, username, password, nickname, avatar, status FROM users WHERE username = ? OR email = ? LIMIT 1', [u, u]);
    if (!row) fail('账号或密码不正确', 401);
    if (Number(row.status) !== 1) fail('账号已被停用，请联系管理员', 403);
    const hash = String(row.password || '');
    let ok = false;
    if (hash.startsWith('$2')) ok = bcrypt.compareSync(p, hash);
    else if (hash) ok = hash === p;
    if (!ok) fail('账号或密码不正确', 401);
    return this.issueToken(Number(row.id));
  }

  /** 注册新用户（用于客户端直接注册体验；用户名 3-20 位字母数字下划线，密码至少 6 位） */
  async register(account: string, password: string, nicknameRaw?: string) {
    const u = String(account || '').trim().toLowerCase();
    const p = String(password || '');
    if (!/^[a-z0-9_]{3,20}$/.test(u)) fail('账号需为 3-20 位字母、数字或下划线');
    if (p.length < 6 || p.length > 64) fail('密码长度需 6-64 位');
    const exist = await this.db.first<any>('SELECT id FROM users WHERE username = ? LIMIT 1', [u]);
    if (exist) fail('该账号已被注册，换一个试试', 409);
    const nick = String(nicknameRaw || '').trim().slice(0, 20) || `用户${u.slice(0, 12)}`;
    const hash = bcrypt.hashSync(p, 10);
    const res = await this.db.exec(
      'INSERT INTO users (username, email, password, nickname, avatar, bio, balance, coin, status, created_at) VALUES (?, ?, ?, ?, ?, ?, 100, 0, 1, NOW())',
      [u, '', hash, nick, '', ''],
    );
    return this.issueToken(Number(res.insertId));
  }

  async issueToken(uid: number) {
    const token = crypto.randomBytes(32).toString('hex');
    await this.db.exec('INSERT INTO tokens (user_id, token, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))', [uid, token]);
    const user = await this.userBrief(uid);
    return { token, user };
  }
}
