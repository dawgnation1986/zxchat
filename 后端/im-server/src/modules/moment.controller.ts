import { Body, Controller, Delete, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUid } from '../common/auth.guard';
import { ok } from '../common/http';
import { MomentService } from './moment.service';

@Controller('api/im/moments')
@UseGuards(AuthGuard)
export class MomentController {
  constructor(private readonly moments: MomentService) {}

  @Post()
  async create(@CurrentUid() uid: number, @Body() body: any) {
    return ok(await this.moments.create(uid, body || {}), '已发布');
  }

  @Get()
  async feed(@CurrentUid() uid: number, @Query('scope') scope?: string, @Query('before_id') beforeId?: string, @Query('limit') limit?: string) {
    return ok(await this.moments.feed(uid, String(scope || 'friends'), Number(beforeId || 0), Number(limit || 20)));
  }

  @Get('user/:uid')
  async userFeed(@CurrentUid() uid: number, @Param('uid') target: string, @Query('before_id') beforeId?: string, @Query('limit') limit?: string) {
    return ok(await this.moments.userMoments(uid, Number(target), Number(beforeId || 0), Number(limit || 20)));
  }

  @Get(':id')
  async detail(@CurrentUid() uid: number, @Param('id') id: string) {
    return ok(await this.moments.detail(uid, Number(id)));
  }

  @Delete(':id')
  async remove(@CurrentUid() uid: number, @Param('id') id: string) {
    return ok(await this.moments.remove(uid, Number(id)), '已删除');
  }

  @Post(':id/like')
  async like(@CurrentUid() uid: number, @Param('id') id: string) {
    return ok(await this.moments.toggleLike(uid, Number(id)));
  }

  @Post(':id/comments')
  async comment(@CurrentUid() uid: number, @Param('id') id: string, @Body() body: any) {
    return ok(await this.moments.comment(uid, Number(id), body || {}), '已评论');
  }
}
