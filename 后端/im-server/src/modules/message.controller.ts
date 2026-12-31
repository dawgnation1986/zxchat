import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { MessageService, SendInput } from './message.service';
import { AuthGuard, CurrentUid } from '../common/auth.guard';
import { AuthService } from './auth.service';
import { ConfigCenterService } from './config-center.service';
import { DbService } from '../db.service';
import { fail, ok } from '../common/http';

/** 消息 / 会话 REST（`/api/im/*`，对应 02 技术栈文档 §5.2） */
@Controller('api/im')
export class MessageController {
  constructor(
    private readonly messages: MessageService,
    private readonly auth: AuthService,
    private readonly config: ConfigCenterService,
    private readonly db: DbService,
  ) {}

  /** 客户端启动拉取生效配置（公开） */
  @Get('config')
  async clientConfig() {
    return ok({ config: await this.config.getClientConfig() });
  }

  /** 账号密码登录（公开）：返回 token，客户端用 token 连 Socket.IO / REST */
  @Post('auth/login')
  async login(@Body() body: any) {
    const res = await this.auth.loginPassword(String(body?.username ?? body?.account ?? ''), String(body?.password ?? ''));
    return ok(res, '登录成功');
  }

  /** 注册并自动登录（公开） */
  @Post('auth/register')
  async register(@Body() body: any) {
    const res = await this.auth.register(String(body?.username ?? body?.account ?? ''), String(body?.password ?? ''), body?.nickname);
    return ok(res, '注册成功');
  }

  @Get('me')
  @UseGuards(AuthGuard)
  async me(@CurrentUid() uid: number) {
    const user = await this.auth.userBrief(uid);
    if (!user) fail('用户不存在', 404);
    const row = await this.db.first<any>('SELECT balance, coin, pay_password FROM users WHERE id = ?', [uid]);
    return ok({
      user: {
        ...user,
        balance: Number(row?.balance || 0),
        coin: Number(row?.coin || 0),
        pay_password_set: !!row?.pay_password,
      },
    });
  }

  /** 好友列表（互关即好友），通讯录用 */
  @Get('friends')
  @UseGuards(AuthGuard)
  async friends(@CurrentUid() uid: number) {
    const rows = await this.db.query<any>(
      `SELECT a.target_id AS id FROM follows a
       INNER JOIN follows b ON b.user_id = a.target_id AND b.target_id = a.user_id
       WHERE a.user_id = ? ORDER BY a.id DESC LIMIT 300`,
      [uid],
    );
    const ids = rows.map((r) => Number(r.id));
    const briefs = await this.auth.usersBrief(ids);
    return ok({ list: ids.map((id) => briefs[id]).filter(Boolean) });
  }

  /** 用户搜索（添加朋友/拉人用）：互关即好友 */
  @Get('users/search')
  @UseGuards(AuthGuard)
  async searchUsers(@CurrentUid() uid: number, @Query('q') q?: string) {
    const kw = String(q || '').trim();
    if (!kw) return ok({ list: [] });
    const like = `%${kw.replace(/[%_]/g, '')}%`;
    const rows = await this.db.query<any>(
      'SELECT id, username, nickname, avatar FROM users WHERE status = 1 AND id <> ? AND (username LIKE ? OR nickname LIKE ?) ORDER BY id ASC LIMIT 20',
      [uid, like, like],
    );
    const list = [];
    for (const r of rows) {
      const f1 = await this.db.first<any>('SELECT 1 AS x FROM follows WHERE user_id = ? AND target_id = ? LIMIT 1', [uid, r.id]);
      const f2 = await this.db.first<any>('SELECT 1 AS x FROM follows WHERE user_id = ? AND target_id = ? LIMIT 1', [r.id, uid]);
      list.push({ id: Number(r.id), username: r.username, nickname: r.nickname || r.username, avatar: r.avatar || '', is_friend: !!(f1 && f2), followed: !!f1 });
    }
    return ok({ list });
  }

  @Get('conversations')
  @UseGuards(AuthGuard)
  async conversations(@CurrentUid() uid: number) {
    const res = await this.messages.listConversations(uid);
    return ok(res);
  }

  @Post('conversations/prefs')
  @UseGuards(AuthGuard)
  async prefs(@CurrentUid() uid: number, @Body() body: any) {
    const pref = await this.messages.setPrefs(uid, body || {});
    return ok({ pref });
  }

  @Get('conversations/:id/messages')
  @UseGuards(AuthGuard)
  async messagesOf(@CurrentUid() uid: number, @Param('id') id: string, @Query('after_seq') afterSeq?: string, @Query('limit') limit?: string) {
    const res = await this.messages.getMessages(uid, decodeURIComponent(id), Number(afterSeq || 0), Number(limit || 50));
    return ok(res);
  }

  @Post('conversations/:id/read')
  @UseGuards(AuthGuard)
  async readConv(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const res = await this.messages.markRead(uid, { ...(body || {}), conversation_id: decodeURIComponent(id) });
    return ok(res);
  }

  @Post('messages')
  @UseGuards(AuthGuard)
  async send(@CurrentUid() uid: number, @Body() body: SendInput) {
    const res = await this.messages.send(uid, body || {});
    return ok(res);
  }

  @Post('messages/read')
  @UseGuards(AuthGuard)
  async read(@CurrentUid() uid: number, @Body() body: any) {
    const res = await this.messages.markRead(uid, body || {});
    return ok(res);
  }

  @Post('messages/:id/recall')
  @UseGuards(AuthGuard)
  async recall(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const convId = String(body?.conversation_id || '');
    if (!convId) fail('缺少 conversation_id');
    const res = await this.messages.recall(uid, Number(id), convId);
    return ok(res, '已撤回');
  }
}
