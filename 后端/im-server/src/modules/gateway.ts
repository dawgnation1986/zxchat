import { Logger } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';
import { AuthService } from './auth.service';
import { MessageService, SendInput } from './message.service';
import { RealtimeService } from './realtime.service';

function errMsg(e: any): string {
  try {
    const r = e?.getResponse?.();
    if (r && typeof r === 'object') {
      const msg = (r as any).error || (r as any).message;
      if (Array.isArray(msg)) return msg.join('；');
      if (msg) return String(msg);
    }
  } catch {
    /* ignore */
  }
  return String(e?.message || '操作失败');
}

/**
 * Socket.IO 网关（命名空间 `/im`，见 02 技术栈文档 §5.3）。
 * 握手：auth.token 或 query.token → tokens 表校验 → 加入 user:{uid} 与所在群 group:{gid} 房间。
 * 事件：im:send（ACK）、im:read、im:recall、im:join_group、im:leave_group、im:ping。
 */
@WebSocketGateway({ namespace: '/im', cors: { origin: true, credentials: true }, maxHttpBufferSize: 2e6 })
export class ImGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server!: Namespace;

  private readonly logger = new Logger('ImGateway');

  constructor(
    private readonly auth: AuthService,
    private readonly messages: MessageService,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(): void {
    this.realtime.attach(this.server);
    this.logger.log('Socket.IO namespace /im ready');
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const auth: any = client.handshake.auth || {};
      const query: any = client.handshake.query || {};
      const token = String(auth.token || query.token || '');
      const uid = await this.auth.verifyToken(token);
      if (!uid) {
        client.emit('im:error', { error: 'unauthorized' });
        setTimeout(() => client.disconnect(true), 60);
        return;
      }
      client.data.uid = uid;
      await client.join(`user:${uid}`);
      const gids = await this.messages.activeGroupIds(uid);
      for (const gid of gids) await client.join(`group:${gid}`);
      client.emit('im:ready', { uid, ts: Date.now() });
    } catch (e: any) {
      this.logger.warn('connection auth failed: ' + (e?.message || e));
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    // 房间由 Socket.IO 自动清理
    void client.id;
  }

  @SubscribeMessage('im:ping')
  onPing() {
    return { type: 'pong', ts: Date.now() };
  }

  @SubscribeMessage('im:send')
  async onSend(@ConnectedSocket() client: Socket, @MessageBody() body: SendInput) {
    const uid = Number(client.data?.uid || 0);
    if (!uid) return { ok: false, error: 'unauthorized' };
    try {
      const res = await this.messages.send(uid, body || {});
      return { ...res, ok: true };
    } catch (e: any) {
      return { ok: false, error: errMsg(e) };
    }
  }

  @SubscribeMessage('im:read')
  async onRead(@ConnectedSocket() client: Socket, @MessageBody() body: any) {
    const uid = Number(client.data?.uid || 0);
    if (!uid) return { ok: false, error: 'unauthorized' };
    try {
      const res = await this.messages.markRead(uid, body || {});
      return { ...res, ok: true };
    } catch (e: any) {
      return { ok: false, error: errMsg(e) };
    }
  }

  @SubscribeMessage('im:recall')
  async onRecall(@ConnectedSocket() client: Socket, @MessageBody() body: { msg_id?: number; conversation_id?: string }) {
    const uid = Number(client.data?.uid || 0);
    if (!uid) return { ok: false, error: 'unauthorized' };
    try {
      const res = await this.messages.recall(uid, Number(body?.msg_id || 0), String(body?.conversation_id || ''));
      return { ...res, ok: true };
    } catch (e: any) {
      return { ok: false, error: errMsg(e) };
    }
  }

  @SubscribeMessage('im:join_group')
  async onJoinGroup(@ConnectedSocket() client: Socket, @MessageBody() body: { group_id?: number }) {
    const uid = Number(client.data?.uid || 0);
    const gid = Number(body?.group_id || 0);
    if (!uid || !gid) return { ok: false, error: 'bad request' };
    const ok = await this.messages.isGroupMember(gid, uid);
    if (!ok) return { ok: false, error: 'not_member' };
    await client.join(`group:${gid}`);
    return { ok: true };
  }

  @SubscribeMessage('im:leave_group')
  async onLeaveGroup(@ConnectedSocket() client: Socket, @MessageBody() body: { group_id?: number }) {
    const gid = Number(body?.group_id || 0);
    if (gid) await client.leave(`group:${gid}`);
    return { ok: true };
  }
}
