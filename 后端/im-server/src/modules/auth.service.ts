import { Injectable } from '@nestjs/common';
import { DbService } from '../db.service';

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
}
