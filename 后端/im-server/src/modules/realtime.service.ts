import { Injectable } from '@nestjs/common';
import type { Namespace } from 'socket.io';

/** 统一发事件：按 uid 房间 / 群房间 / 全员广播（Socket.IO 命名空间 `/im`） */
@Injectable()
export class RealtimeService {
  private namespace: Namespace | null = null;

  attach(ns: Namespace): void {
    this.namespace = ns;
  }

  emitToUsers(uids: number[], event: string, payload: unknown): void {
    if (!this.namespace) return;
    const uniq = Array.from(new Set(uids.map((n) => Number(n)).filter((n) => n > 0)));
    for (const uid of uniq) this.namespace.to(`user:${uid}`).emit(event, payload);
  }

  emitToGroup(groupId: number, event: string, payload: unknown): void {
    this.namespace?.to(`group:${groupId}`).emit(event, payload);
  }

  broadcast(event: string, payload: unknown): void {
    this.namespace?.emit(event, payload);
  }
}
