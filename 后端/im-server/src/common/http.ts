import { HttpException, HttpStatus } from '@nestjs/common';

/** 业务失败：统一抛出 `{ ok:false, error }`（由 main.ts 的异常过滤器统一形状） */
export function fail(error: string, status: number = HttpStatus.BAD_REQUEST): never {
  throw new HttpException({ ok: false, error }, status);
}

/** 业务成功：`{ ok:true, message, ...data }` */
export function ok(data: Record<string, any> = {}, message = 'ok') {
  return { ok: true, message, ...data };
}

export function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** MySQL DATETIME 文本（本地时区） */
export function nowText(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function toDate(v: any): Date | null {
  if (!v) return null;
  if (v instanceof Date) return v;
  const s = String(v);
  const d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parseJson<T = any>(v: any, fallback: T): T {
  if (v == null || v === '') return fallback;
  if (typeof v === 'object') return v as T;
  try {
    return JSON.parse(String(v)) as T;
  } catch {
    return fallback;
  }
}

export function toInt(v: any, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

export function toBool(v: any): boolean {
  return v === true || v === 1 || v === '1' || v === 'true' || v === 'on' || v === 'yes';
}

export function textPreview(s: string, limit = 40): string {
  const t = String(s || '').trim();
  return t.length > limit ? t.slice(0, limit) + '…' : t;
}

export function money(cents: number): string {
  return (Math.round(cents) / 100).toFixed(2);
}

export function cents(v: any): number {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return NaN;
  return Math.round(n * 100);
}
