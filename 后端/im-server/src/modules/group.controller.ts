import {
  Body, Controller, Get, Param, Post, Put, Query, UploadedFiles, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { GroupService } from './group.service';
import { MessageService } from './message.service';
import { FileService } from './file.service';
import { AuthGuard, CurrentUid, OptionalAuthGuard } from '../common/auth.guard';
import { DbService } from '../db.service';
import { ConfigCenterService } from './config-center.service';
import { fail, ok } from '../common/http';

const uploadOpts = {
  storage: memoryStorage(),
  limits: { fileSize: 60 * 1024 * 1024 },
  fields: [
    { name: 'file', maxCount: 1 },
    { name: 'image', maxCount: 1 },
    { name: 'avatar', maxCount: 1 },
  ],
};
const uploadFields = FileFieldsInterceptor(
  [
    { name: 'file', maxCount: 1 },
    { name: 'image', maxCount: 1 },
    { name: 'avatar', maxCount: 1 },
  ],
  uploadOpts,
);

function pickFile(files: Record<string, any[]> | undefined): any {
  if (!files) return null;
  for (const k of ['file', 'image', 'avatar']) {
    if (files[k] && files[k][0]) return files[k][0];
  }
  return null;
}

/** 群管理 REST（语义对齐原 PHP /api/groups/* 20 接口，路径统一为 /api/im/groups/*） */
@Controller('api/im/groups')
export class GroupController {
  constructor(
    private readonly groups: GroupService,
    private readonly messages: MessageService,
    private readonly files: FileService,
    private readonly db: DbService,
    private readonly config: ConfigCenterService,
  ) {}

  @Get()
  @UseGuards(AuthGuard)
  async list(@CurrentUid() uid: number) {
    return ok(await this.groups.list(uid));
  }

  @Post()
  @UseGuards(AuthGuard)
  async create(@CurrentUid() uid: number, @Body() body: any) {
    return ok(await this.groups.create(uid, body || {}), '群聊已创建');
  }

  @Get('preview')
  @UseGuards(OptionalAuthGuard)
  async preview(@CurrentUid() uid: number, @Query('id') id?: string, @Query('code') code?: string) {
    return ok(await this.groups.preview(uid, Number(id || 0), String(code || '')));
  }

  @Get(':id')
  @UseGuards(AuthGuard)
  async detail(@CurrentUid() uid: number, @Param('id') id: string) {
    return ok(await this.groups.detail(uid, Number(id)));
  }

  @Put(':id')
  @UseGuards(AuthGuard)
  async updatePut(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    return ok(await this.groups.update(uid, Number(id), body || {}), '已保存');
  }

  @Post(':id')
  @UseGuards(AuthGuard)
  async update(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    return ok(await this.groups.update(uid, Number(id), body || {}), '已保存');
  }

  @Get(':id/members')
  @UseGuards(AuthGuard)
  async members(@CurrentUid() uid: number, @Param('id') id: string) {
    return ok(await this.groups.members(uid, Number(id)));
  }

  @Post(':id/members')
  @UseGuards(AuthGuard)
  async addMembers(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const res = await this.groups.addMembers(uid, Number(id), body?.member_ids);
    return ok(res.data, res.message);
  }

  @Post(':id/invite-reset')
  @UseGuards(AuthGuard)
  async inviteReset(@CurrentUid() uid: number, @Param('id') id: string) {
    return ok(await this.groups.inviteReset(uid, Number(id)), '群二维码已更新');
  }

  @Post(':id/avatar')
  @UseGuards(AuthGuard)
  @UseInterceptors(uploadFields)
  async avatar(@CurrentUid() uid: number, @Param('id') id: string, @UploadedFiles() files: Record<string, any[]>) {
    const file = pickFile(files);
    if (!file) fail('请选择要上传的群头像');
    await this.groups.requireAdmin(Number(id), uid);
    const rel = await this.files.saveAvatar(uid, file);
    return ok(await this.groups.setAvatar(uid, Number(id), rel), '群头像已更新');
  }

  @Post(':id/join')
  @UseGuards(AuthGuard)
  async join(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const res = await this.groups.join(uid, Number(id), String(body?.code || ''));
    return ok(res.data, res.message);
  }

  @Get(':id/messages')
  @UseGuards(AuthGuard)
  async listMessages(@CurrentUid() uid: number, @Param('id') id: string, @Query('after_id') afterId?: string, @Query('after_seq') afterSeq?: string) {
    const gid = Number(id);
    const res = await this.messages.getMessages(uid, `group:${gid}`, Number(afterSeq ?? afterId ?? 0), 100);
    const detail = await this.groups.detail(uid, gid);
    return ok({ list: res.list, group: detail.group, mine: { role: detail.group.my_role, nickname: detail.group.my_nickname }, max_seq: res.max_seq });
  }

  @Post(':id/messages')
  @UseGuards(AuthGuard)
  async sendMessage(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const res = await this.messages.send(uid, { ...(body || {}), scope: 'group', group_id: Number(id) });
    return ok(res, '已发送');
  }

  @Get(':id/files')
  @UseGuards(AuthGuard)
  async listFiles(@CurrentUid() uid: number, @Param('id') id: string) {
    await this.groups.requireMember(Number(id), uid);
    const rows = await this.db.query<any>("SELECT * FROM im_files WHERE scene = 'group' AND group_id = ? ORDER BY id DESC LIMIT 100", [Number(id)]);
    return ok({ list: rows.map((r) => this.files.filePublic(r)) });
  }

  @Post(':id/files')
  @UseGuards(AuthGuard)
  @UseInterceptors(uploadFields)
  async uploadFile(@CurrentUid() uid: number, @Param('id') id: string, @UploadedFiles() files: Record<string, any[]>) {
    const file = pickFile(files);
    if (!file) fail('请选择要上传的文件');
    const res = await this.files.upload(uid, file, { scene: 'group', group_id: Number(id) });
    return ok({ id: (res.message && res.message.msg_id) || 0, file: res.file, message: res.message }, '已上传');
  }

  @Post(':id/role')
  @UseGuards(AuthGuard)
  async setRole(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const target = Number(body?.user_id ?? body?.member_user_id ?? 0);
    const res = await this.groups.setRole(uid, Number(id), target, Number(body?.role || 0));
    return ok(res.data, res.message);
  }

  @Post(':id/mute')
  @UseGuards(AuthGuard)
  async mute(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const target = Number(body?.user_id ?? body?.member_user_id ?? 0);
    const res = await this.groups.muteMember(uid, Number(id), target, Number(body?.minutes || 0));
    return ok(res.data, res.message);
  }

  @Post(':id/mute-all')
  @UseGuards(AuthGuard)
  async muteAll(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const res = await this.groups.muteAll(uid, Number(id), body?.muted_all);
    return ok(res.data, res.message);
  }

  @Post(':id/kick')
  @UseGuards(AuthGuard)
  async kick(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const target = Number(body?.user_id ?? body?.member_user_id ?? 0);
    const res = await this.groups.kick(uid, Number(id), target);
    return ok(res.data, res.message);
  }

  @Post(':id/nickname')
  @UseGuards(AuthGuard)
  async nickname(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const target = Number(body?.user_id ?? body?.member_user_id ?? uid);
    const res = await this.groups.setNickname(uid, Number(id), target, body?.nickname);
    return ok(res.data, res.message);
  }

  @Post(':id/approve')
  @UseGuards(AuthGuard)
  async approve(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    const target = Number(body?.user_id ?? body?.member_user_id ?? 0);
    const res = await this.groups.approve(uid, Number(id), target, String(body?.action || 'approve'));
    return ok(res.data, res.message);
  }

  @Post(':id/leave')
  @UseGuards(AuthGuard)
  async leave(@CurrentUid() uid: number, @Param('id') id: string) {
    const res = await this.groups.leave(uid, Number(id));
    return ok(res.data, res.message);
  }

  @Post(':id/dissolve')
  @UseGuards(AuthGuard)
  async dissolve(@CurrentUid() uid: number, @Param('id') id: string) {
    const res = await this.groups.dissolve(uid, Number(id));
    return ok(res.data, res.message);
  }
}
