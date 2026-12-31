import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';

type Handler = (payload: any) => Promise<void>;

/**
 * 任务调度（BullMQ + Redis）。
 * 设计：配置了 REDIS_URL 且可连通 → BullMQ 延迟任务 + 周期 sweep；
 *      否则自动降级为进程内定时扫描（本地无 Redis 也能跑文件过期/转账退回）。
 * 业务模块通过 register(name, handler) 注入处理器。
 */
@Injectable()
export class TaskService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('TaskService');
  private handlers = new Map<string, Handler>();
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private conn: IORedis | null = null;
  private timer: NodeJS.Timeout | null = null;
  mode: 'bullmq' | 'interval' = 'interval';
  private sweeping = false;

  register(name: string, handler: Handler): void {
    this.handlers.set(name, handler);
  }

  async onModuleInit(): Promise<void> {
    const url = String(process.env.REDIS_URL || '').trim();
    if (url) {
      try {
        const conn = new IORedis(url, {
          maxRetriesPerRequest: null,
          lazyConnect: true,
          connectTimeout: 1500,
          retryStrategy: () => null,
          enableOfflineQueue: false,
        });
        conn.on('error', () => undefined);
        await conn.connect();
        await conn.ping();
        this.conn = conn;
        this.queue = new Queue('zxchat', { connection: conn });
        this.worker = new Worker(
          'zxchat',
          async (job) => {
            if (job.name === 'sweep') {
              await this.runSweep();
              return;
            }
            const h = this.handlers.get(job.name);
            if (h) await h(job.data || {});
          },
          { connection: conn, concurrency: 5 },
        );
        this.worker.on('failed', (job, err) => this.logger.warn(`job ${job?.name} failed: ${err?.message || err}`));
        const every = Math.max(5_000, Number(process.env.SWEEP_INTERVAL_MS || 60_000));
        await this.queue.add('sweep', {}, { repeat: { every }, jobId: 'zxchat-sweep', removeOnComplete: true, removeOnFail: true });
        this.mode = 'bullmq';
        this.logger.log(`BullMQ 已启用（Redis=${url.replace(/\/\/.*@/, '//***@')}）`);
        return;
      } catch (e: any) {
        this.logger.warn(`Redis 不可用（${e?.message || e}），任务调度降级为进程内定时扫描`);
        try {
          await this.conn?.quit();
        } catch {
          /* ignore */
        }
        this.conn = null;
        this.queue = null;
        this.worker = null;
      }
    }
    this.mode = 'interval';
    const every = Math.max(2_000, Number(process.env.SWEEP_INTERVAL_MS || 60_000));
    this.timer = setInterval(() => void this.runSweep(), every);
    if (this.timer.unref) this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    try {
      await this.worker?.close();
    } catch {
      /* ignore */
    }
    try {
      await this.queue?.close();
    } catch {
      /* ignore */
    }
    try {
      await this.conn?.quit();
    } catch {
      /* ignore */
    }
  }

  /** 延迟任务：BullMQ 可用走队列；否则交给周期扫描兜底（handler 需实现 sweep 分支） */
  async schedule(name: string, payload: Record<string, any>, delayMs: number): Promise<void> {
    if (!this.queue) return;
    const delay = Math.max(0, Math.min(2_147_000_000, Math.trunc(delayMs)));
    try {
      await this.queue.add(name, payload, {
        delay,
        removeOnComplete: true,
        removeOnFail: 50,
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
      });
    } catch (e: any) {
      this.logger.warn(`schedule ${name} failed: ${e?.message || e}`);
    }
  }

  async runSweep(): Promise<void> {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      for (const [name, handler] of this.handlers) {
        try {
          await handler({ sweep: true });
          void name;
        } catch (e: any) {
          this.logger.warn(`sweep ${name} failed: ${e?.message || e}`);
        }
      }
    } finally {
      this.sweeping = false;
    }
  }
}
