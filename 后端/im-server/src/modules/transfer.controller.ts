import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUid } from '../common/auth.guard';
import { ok } from '../common/http';
import { TransferService } from './transfer.service';

@Controller('api/im/transfers')
@UseGuards(AuthGuard)
export class TransferController {
  constructor(private readonly transfers: TransferService) {}

  @Post()
  async create(@CurrentUid() uid: number, @Body() body: any) {
    return ok(await this.transfers.create(uid, body || {}), '转账已发起');
  }

  @Get()
  async list(@CurrentUid() uid: number, @Query('scope') scope?: string) {
    return ok(await this.transfers.list(uid, String(scope || 'all')));
  }

  @Post(':id/accept')
  async accept(@CurrentUid() uid: number, @Param('id') id: string) {
    return ok(await this.transfers.accept(uid, Number(id)), '已收款');
  }

  @Post(':id/refund')
  async refund(@CurrentUid() uid: number, @Param('id') id: string) {
    return ok(await this.transfers.refund(uid, Number(id)), '已退还');
  }
}
