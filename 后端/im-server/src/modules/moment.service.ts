import { Injectable } from '@nestjs/common';
import { DbService } from '../db.service';
import { AuthService } from './auth.service';
import { RealtimeService } from './realtime.service';
import { ConfigCenterService } from './config-center.service';
import { fail, parseJson, toInt } from '../common/http';

/**
 * 朋友圈（新模块，P0 接口层）：
 * - 发布（文字/图片九宫格/位置/可见范围）、删除（软删）
 * - 动态流：自己 + 好友（互关即好友，follows 双向）可见；visibility = public/friends/private
 * - 点赞、评论、@ 类通知（notifications + `im:moment` 事件）
 */
@Injectable()
export class MomentService {
  constructor(
    private readonly db: DbService,
    private readonly auth: AuthService,
    private readonly realtime: RealtimeService,
    private readonly config: ConfigCenterService,
  ) {}

  async areFriends(a: number, b: number): Promise<boolean> {
    if (a === b) return false;
    const r1 = await this.db.first<any>('SELECT 1 AS x FROM follows WHERE user_id = ? AND target_id = ? LIMIT 1', [a, b]);
    if (!r1) return false;
    const r2 = await this.db.first<any>('SELECT 1 AS x FROM follows WHERE user_id = ? AND target_id = ? LIMIT 1', [b, a]);
    return !!r2;
  }

  async friendIds(uid: number): Promise<number[]> {
    const rows = await this.db.query<any>(
      `SELECT a.target_id AS id FROM follows a
       INNER JOIN follows b ON b.user_id = a.target_id AND b.target_id = a.user_id
       WHERE a.user_id = ?`,
      [uid],
    );
    return rows.map((r) => Number(r.id));
  }

  private canView(viewer: number, m: any, friends: Set<number>): boolean {
    if (Number(m.user_id) === viewer) return true;
    if (String(m.visibility) === 'private') return false;
    if (String(m.visibility) === 'public') return true;
    return friends.has(Number(m.user_id));
  }

  private async enrich(rows: any[], viewer: number) {
    if (!rows.length) return [];
    const ids = rows.map((r) => Number(r.id));
    const ph = ids.map(() => '?').join(',');
    const uids = Array.from(new Set(rows.map((r) => Number(r.user_id))));
    const briefs = await this.auth.usersBrief(uids);
    const likes = await this.db.query<any>(`SELECT * FROM moment_likes WHERE moment_id IN (${ph}) ORDER BY id ASC`, ids);
    const comments = await this.db.query<any>(`SELECT * FROM moment_comments WHERE moment_id IN (${ph}) ORDER BY id ASC`, ids);
    const commenters = await this.auth.usersBrief([...likes.map((l) => Number(l.user_id)), ...comments.map((c) => Number(c.user_id))]);

    const likeMap = new Map<number, any[]>();
    for (const l of likes) {
      const arr = likeMap.get(Number(l.moment_id)) || [];
      arr.push({ user_id: Number(l.user_id), user: commenters[Number(l.user_id)] || null });
      likeMap.set(Number(l.moment_id), arr);
    }
    const commentMap = new Map<number, any[]>();
    for (const c of comments) {
      const arr = commentMap.get(Number(c.moment_id)) || [];
      arr.push({
        id: Number(c.id),
        user_id: Number(c.user_id),
        user: commenters[Number(c.user_id)] || null,
        reply_to: Number(c.reply_to || 0),
        reply_to_user: Number(c.reply_to || 0) ? commenters[Number(c.reply_to)] || null : null,
        content: String(c.content || ''),
        created_at: String(c.created_at || ''),
      });
      commentMap.set(Number(c.moment_id), arr);
    }
    return rows.map((r) => {
      const id = Number(r.id);
      const ls = likeMap.get(id) || [];
      return {
        id,
        user_id: Number(r.user_id),
        user: briefs[Number(r.user_id)] || null,
        content: String(r.content || ''),
        images: parseJson<string[]>(r.images, []),
        location: String(r.location || ''),
        visibility: String(r.visibility || 'friends'),
        created_at: String(r.created_at || ''),
        likes: ls,
        liked: ls.some((l) => l.user_id === viewer),
        comments: commentMap.get(id) || [],
      };
    });
  }

  /* ------------------------------------------------------------ 发布 / 删除 */

  async create(uid: number, body: any) {
    if (!(await this.config.getBool('im.feature.moments', true))) fail('朋友圈功能已关闭', 403);
    const content = String(body?.content ?? '').trim();
    const images = Array.isArray(body?.images) ? body.images.filter((x: any) => typeof x === 'string' && x).slice(0, 9) : [];
    const location = String(body?.location ?? '').trim().slice(0, 80);
    const maxImages = Math.max(1, await this.config.getInt('im.moment.max_images', 9));
    if (images.length > maxImages) fail(`最多上传 ${maxImages} 张图片`);
    if (content.length > 1000) fail('动态内容最多 1000 字');
    if (!content && !images.length) fail('写点什么吧');
    let visibility = String(body?.visibility || '').trim();
    if (!['public', 'friends', 'private'].includes(visibility)) {
      visibility = String(await this.config.get('im.moment.default_visibility')) || 'friends';
      if (!['public', 'friends', 'private'].includes(visibility)) visibility = 'friends';
    }
    const res = await this.db.exec(
      'INSERT INTO moments (user_id, content, images, location, visibility, created_at) VALUES (?, ?, ?, ?, ?, NOW())',
      [uid, content, images.length ? JSON.stringify(images) : null, location, visibility],
    );
    const id = Number(res.insertId);
    const row = await this.db.first<any>('SELECT * FROM moments WHERE id = ?', [id]);
    const [moment] = await this.enrich([row], uid);
    // 通知好友刷新（仅推给好友里可见的）
    if (visibility !== 'private') {
      const friends = await this.friendIds(uid);
      this.realtime.emitToUsers([uid, ...friends], 'im:moment', { type: 'new', moment_id: id, user_id: uid });
    }
    return { moment };
  }

  async remove(uid: number, id: number) {
    const row = await this.db.first<any>('SELECT * FROM moments WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    if (!row) fail('动态不存在', 404);
    if (Number(row.user_id) !== uid) fail('只能删除自己的动态', 403);
    await this.db.exec('UPDATE moments SET deleted_at = NOW() WHERE id = ?', [id]);
    return { deleted: true, id };
  }

  /* ------------------------------------------------------------ 动态流 / 详情 */

  async feed(uid: number, scope = 'friends', beforeId = 0, limit = 20) {
    if (!(await this.config.getBool('im.feature.moments', true))) fail('朋友圈功能已关闭', 403);
    const lim = Math.max(1, Math.min(50, toInt(limit) || 20));
    const before = Math.max(0, toInt(beforeId));
    const friends = await this.friendIds(uid);
    const friendSet = new Set(friends);

    let rows: any[];
    if (scope === 'mine') {
      rows = await this.db.query<any>(
        `SELECT * FROM moments WHERE user_id = ? AND deleted_at IS NULL ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT ?`,
        before ? [uid, before, lim] : [uid, lim],
      );
    } else if (scope === 'user') {
      rows = [];
    } else {
      // 自己 + 好友(friends/public) + 任意人的 public
      const inFriends = friends.length ? friends : [-1];
      const ph = inFriends.map(() => '?').join(',');
      const args: any[] = [uid, ...inFriends];
      let sql = `SELECT * FROM moments WHERE deleted_at IS NULL AND (user_id = ? OR (user_id IN (${ph}) AND visibility IN ('friends','public')) OR visibility = 'public')`;
      if (before) {
        sql += ' AND id < ?';
        args.push(before);
      }
      sql += ' ORDER BY id DESC LIMIT ?';
      args.push(lim);
      rows = await this.db.query<any>(sql, args);
    }
    const list = (await this.enrich(rows, uid)).filter((m) => this.canView(uid, { user_id: m.user_id, visibility: m.visibility }, friendSet));
    return { list, has_more: rows.length === lim };
  }

  async userMoments(viewer: number, targetUid: number, beforeId = 0, limit = 20) {
    if (!(await this.config.getBool('im.feature.moments', true))) fail('朋友圈功能已关闭', 403);
    const lim = Math.max(1, Math.min(50, toInt(limit) || 20));
    const before = Math.max(0, toInt(beforeId));
    const friends = await this.friendIds(viewer);
    const friendSet = new Set(friends);
    if (targetUid !== viewer && !friendSet.has(targetUid)) {
      // 非好友只能看到 public
      const rows = await this.db.query<any>(
        `SELECT * FROM moments WHERE user_id = ? AND deleted_at IS NULL AND visibility = 'public' ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT ?`,
        before ? [targetUid, before, lim] : [targetUid, lim],
      );
      return { list: await this.enrich(rows, viewer), has_more: rows.length === lim };
    }
    const rows = await this.db.query<any>(
      `SELECT * FROM moments WHERE user_id = ? AND deleted_at IS NULL ${before ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT ?`,
      before ? [targetUid, before, lim] : [targetUid, lim],
    );
    const visible = rows.filter((r) => this.canView(viewer, r, friendSet));
    return { list: await this.enrich(visible, viewer), has_more: rows.length === lim };
  }

  async detail(uid: number, id: number) {
    const row = await this.db.first<any>('SELECT * FROM moments WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    if (!row) fail('动态不存在或已删除', 404);
    const friends = new Set(await this.friendIds(uid));
    if (!this.canView(uid, row, friends)) fail('无权查看该动态', 403);
    const [moment] = await this.enrich([row], uid);
    return { moment };
  }

  /* ------------------------------------------------------------ 点赞 / 评论 */

  private async notify(uid: number, actorId: number, type: string, title: string, content: string, momentId: number) {
    if (uid === actorId) return;
    try {
      await this.db.exec('INSERT INTO notifications (user_id, actor_id, type, title, content, source_id, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW())', [uid, actorId, type, title, content.slice(0, 255), momentId]);
    } catch {
      /* 通知失败不影响主流程 */
    }
    this.realtime.emitToUsers([uid], 'im:moment', { type, moment_id: momentId, from_id: actorId });
  }

  async toggleLike(uid: number, id: number) {
    const row = await this.db.first<any>('SELECT * FROM moments WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    if (!row) fail('动态不存在', 404);
    const friends = new Set(await this.friendIds(uid));
    if (!this.canView(uid, row, friends)) fail('无权操作该动态', 403);
    const exist = await this.db.first<any>('SELECT id FROM moment_likes WHERE moment_id = ? AND user_id = ? LIMIT 1', [id, uid]);
    let liked: boolean;
    if (exist) {
      await this.db.exec('DELETE FROM moment_likes WHERE id = ?', [exist.id]);
      liked = false;
    } else {
      await this.db.exec('INSERT INTO moment_likes (moment_id, user_id, created_at) VALUES (?, ?, NOW())', [id, uid]);
      liked = true;
      const actor = await this.auth.userBrief(uid);
      await this.notify(Number(row.user_id), uid, 'moment_like', '朋友圈有新点赞', `${actor?.nickname || '有人'} 赞了你的动态`, id);
    }
    const cnt = await this.db.first<{ c: number }>('SELECT COUNT(*) AS c FROM moment_likes WHERE moment_id = ?', [id]);
    return { liked, likes_count: Number(cnt?.c || 0) };
  }

  async comment(uid: number, id: number, body: any) {
    const row = await this.db.first<any>('SELECT * FROM moments WHERE id = ? AND deleted_at IS NULL LIMIT 1', [id]);
    if (!row) fail('动态不存在', 404);
    const friends = new Set(await this.friendIds(uid));
    if (!this.canView(uid, row, friends)) fail('无权操作该动态', 403);
    const content = String(body?.content ?? '').trim();
    if (!content) fail('评论内容不能为空');
    if (content.length > 500) fail('评论最多 500 字');
    let replyTo = toInt(body?.reply_to ?? 0);
    if (replyTo > 0) {
      const target = await this.db.first<any>('SELECT user_id FROM moment_comments WHERE id = ? AND moment_id = ? LIMIT 1', [replyTo, id]);
      if (!target) fail('回复的评论不存在');
      replyTo = Number(target.user_id);
    } else {
      replyTo = 0;
    }
    const res = await this.db.exec('INSERT INTO moment_comments (moment_id, user_id, reply_to, content, created_at) VALUES (?, ?, ?, ?, NOW())', [id, uid, replyTo, content]);
    const actor = await this.auth.userBrief(uid);
    await this.notify(Number(row.user_id), uid, 'moment_comment', '朋友圈有新评论', `${actor?.nickname || '有人'}：${content}`, id);
    if (replyTo > 0 && replyTo !== Number(row.user_id)) {
      await this.notify(replyTo, uid, 'moment_reply', '朋友圈有新回复', `${actor?.nickname || '有人'} 回复了你：${content}`, id);
    }
    return { comment: { id: Number(res.insertId), moment_id: id, user_id: uid, user: actor, reply_to: replyTo, content, created_at: new Date().toISOString() } };
  }
}
