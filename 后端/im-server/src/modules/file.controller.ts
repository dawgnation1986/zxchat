import {
  Body, Controller, Get, Param, Post, Query, Res, UploadedFiles, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { FileService } from './file.service';
import { ConfigCenterService } from './config-center.service';
import { AuthGuard, CurrentUid } from '../common/auth.guard';
import { fail, ok } from '../common/http';

const uploadFields = FileFieldsInterceptor(
  [
    { name: 'file', maxCount: 1 },
    { name: 'image', maxCount: 1 },
  ],
  { storage: memoryStorage(), limits: { fileSize: 60 * 1024 * 1024 } },
);

function pickFile(files: Record<string, any[]> | undefined): any {
  if (!files) return null;
  for (const k of ['file', 'image']) if (files[k] && files[k][0]) return files[k][0];
  return null;
}

/** 文件（`/api/im/files`）：文件传输助手 / 群 / 私聊 / 朋友圈统一入口，带 TTL 与过期校验 */
@Controller('api/im/files')
export class FileController {
  constructor(private readonly files: FileService, private readonly config: ConfigCenterService) {}

  @Post()
  @UseGuards(AuthGuard)
  @UseInterceptors(uploadFields)
  async upload(@CurrentUid() uid: number, @UploadedFiles() files: Record<string, any[]>, @Body() body: any, @Query() query: any) {
    const file = pickFile(files);
    if (!file) fail('请选择要上传的文件');
    const scene = String(body?.scene || query?.scene || 'assistant');
    const res = await this.files.upload(uid, file, {
      scene,
      group_id: Number(body?.group_id || query?.group_id || 0),
      to_id: Number(body?.to_id || query?.to_id || 0),
    });
    return ok(res, '已上传');
  }

  /** 文件传输助手的文件列表（含 expires_at / expired 标记） */
  @Get('assistant')
  @UseGuards(AuthGuard)
  async assistant(@CurrentUid() uid: number) {
    return ok(await this.files.listAssistant(uid));
  }

  /** 过期策略（调试）：当前各场景 TTL + 指定文件过期时间 */
  @Get('expire')
  @UseGuards(AuthGuard)
  async expirePolicy() {
    const all = await this.config.getAll();
    return ok({
      ttl_days: Number(all['im.file.ttl_days'] || 3),
      scene_ttl_days: {
        assistant: await this.config.fileTtlDays('assistant'),
        group: await this.config.fileTtlDays('group'),
        dm: await this.config.fileTtlDays('dm'),
        moment: await this.config.fileTtlDays('moment'),
      },
      grace_hours: Number(all['im.file.expire_grace_hours'] || 24),
      max_mb: Number(all['im.file.max_mb'] || 20),
    });
  }

  /** 下载（默认流式；?meta=1 返回元信息）。过期返回 410 */
  @Get(':id')
  @UseGuards(AuthGuard)
  async download(@CurrentUid() uid: number, @Param('id') id: string, @Query('meta') meta: string | undefined, @Res() res: Response) {
    const fileId = Number(id);
    if (meta === '1') {
      const info = await this.files.meta(uid, fileId);
      res.json(ok(info));
      return;
    }
    const d = await this.files.resolveDownload(uid, fileId);
    res.setHeader('Content-Type', d.mime || 'application/octet-stream');
    res.setHeader('Content-Length', String(d.size));
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(d.name)}`);
    res.sendFile(d.abs);
  }

  @Get(':id/expire')
  @UseGuards(AuthGuard)
  async fileExpire(@CurrentUid() uid: number, @Param('id') id: string) {
    const info = await this.files.meta(uid, Number(id));
    const ttl = await this.config.fileTtlDays(String((info.file as any).scene || 'assistant'));
    return ok({ file: info.file, ttl_days: ttl, grace_hours: await this.config.getInt('im.file.expire_grace_hours', 24) });
  }
}
