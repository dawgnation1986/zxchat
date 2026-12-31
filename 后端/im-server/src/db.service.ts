import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import mysql from 'mysql2/promise';

/**
 * MySQL 连接池（mysql2/promise）。M1 直接读写现有 Echox 表（users/tokens/direct_messages/chat_group_* 等），
 * 与 Prisma 模型（prisma/schema.prisma 作设计参考）保持同一结构；后续可切 Prisma。
 */
@Injectable()
export class DbService implements OnModuleInit, OnModuleDestroy {
  private pool!: mysql.Pool;

  onModuleInit(): void {
    const url = process.env.DATABASE_URL || '';
    if (url) {
      this.pool = mysql.createPool(url);
      return;
    }
    this.pool = mysql.createPool({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASS || '',
      database: process.env.DB_NAME || 'echox',
      charset: 'utf8mb4',
      waitForConnections: true,
      connectionLimit: 10,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool?.end().catch(() => undefined);
  }

  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    const [rows] = await this.pool.query(sql, params);
    return rows as T[];
  }

  async first<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows.length ? rows[0] : null;
  }

  async exec(sql: string, params: any[] = []): Promise<mysql.ResultSetHeader> {
    const [res] = await this.pool.query(sql, params);
    return res as mysql.ResultSetHeader;
  }

  async tx<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
    const conn = await this.pool.getConnection();
    try {
      await conn.beginTransaction();
      const out = await fn(conn);
      await conn.commit();
      return out;
    } catch (e) {
      await conn.rollback().catch(() => undefined);
      throw e;
    } finally {
      conn.release();
    }
  }
}
