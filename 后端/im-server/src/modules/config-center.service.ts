import { Injectable } from '@nestjs/common';
import { DbService } from '../db.service';

/** 配置默认值（对应 01 计划文档 §6「后台可编辑项」；后台 im_config 表覆盖，10s 缓存） */
const DEFAULTS: Record<string, string> = {
  // 功能开关
  'im.feature.chat': '1',
  'im.feature.dm': '1',
  'im.feature.group': '1',
  'im.feature.public_room': '1',
  'im.feature.call': '1',
  'im.feature.redpacket': '1',
  'im.feature.gift': '1',
  'im.feature.transfer': '1',
  'im.feature.moments': '1',
  'im.feature.file_assistant': '1',
  // 文件
  'im.file.ttl_days': '3',
  'im.file.ttl_days_assistant': '', // 空 = 跟随全局
  'im.file.ttl_days_group': '',
  'im.file.ttl_days_dm': '',
  'im.file.ttl_days_moment': '',
  'im.file.max_mb': '20',
  'im.file.allowed_ext': '',
  'im.file.expire_grace_hours': '24',
  // 消息
  'im.message.recall_seconds': '120',
  'im.message.read_receipt': '1',
  'im.message.max_length': '1000',
  // 群
  'im.group.max_members': '200',
  'im.group.file_quota_mb': '20',
  'im.group.default_join_mode': '0',
  // 公共群
  'im.public_room.name': '公共群聊',
  'im.public_room.notice': '',
  // 转账
  'im.transfer.expire_hours': '24',
  'im.transfer.min': '0.01',
  'im.transfer.max': '20000',
  'im.transfer.fee_rate': '0',
  'im.transfer.note_max': '60',
  // 朋友圈
  'im.moment.default_visibility': 'friends',
  'im.moment.max_images': '9',
  'im.moment.review': '0',
  // 通话（复用 LiveKit，后台可配）
  'im.call.timeout_seconds': '60',
  'im.call.max_minutes': '60',
  'im.call.group_enabled': '1',
  'im.call.livekit_url': '',
  'im.call.livekit_key': '',
  'im.call.livekit_secret': '',
};

@Injectable()
export class ConfigCenterService {
  private cache: Record<string, string> = {};
  private loadedAt = 0;

  constructor(private readonly db: DbService) {}

  private async load(force = false): Promise<void> {
    if (!force && Date.now() - this.loadedAt < 10_000 && Object.keys(this.cache).length > 0) return;
    const map: Record<string, string> = { ...DEFAULTS };
    try {
      const rows = await this.db.query<{ k: string; v: string }>('SELECT k, v FROM im_config');
      for (const r of rows) map[r.k] = r.v == null ? '' : String(r.v);
    } catch {
      // im_config 未建表时用默认值
    }
    this.cache = map;
    this.loadedAt = Date.now();
  }

  async get(key: string): Promise<string> {
    await this.load();
    if (this.cache[key] !== undefined && this.cache[key] !== '') return this.cache[key];
    return DEFAULTS[key] ?? '';
  }

  async getRaw(key: string): Promise<string> {
    await this.load();
    return this.cache[key] ?? '';
  }

  async getInt(key: string, fallback = 0): Promise<number> {
    const raw = await this.get(key);
    if (raw === '') return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  }

  async getBool(key: string, fallback = true): Promise<boolean> {
    const raw = await this.get(key);
    if (raw === '') return fallback;
    return raw === '1' || raw.toLowerCase() === 'true';
  }

  /** scene 级 TTL 覆盖：im.file.ttl_days_<scene> 非空优先，否则全局 im.file.ttl_days；0 = 永久 */
  async fileTtlDays(scene: string): Promise<number> {
    const sceneVal = await this.getRaw(`im.file.ttl_days_${scene}`);
    const raw = sceneVal !== '' ? sceneVal : await this.get('im.file.ttl_days');
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(365, Math.max(1, Math.trunc(n)));
  }

  async getAll(): Promise<Record<string, string>> {
    await this.load();
    return { ...this.cache };
  }

  /** 下发给客户端的配置（过滤密钥） */
  async getClientConfig(): Promise<Record<string, any>> {
    const all = await this.getAll();
    const out: Record<string, any> = { config_version: `local-${this.loadedAt}` };
    for (const [k, v] of Object.entries(all)) {
      if (/secret|_key$/i.test(k)) continue;
      if (!k.startsWith('im.')) continue;
      out[k] = v === '' ? '' : /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
    }
    return out;
  }

  invalidate(): void {
    this.loadedAt = 0;
  }
}
