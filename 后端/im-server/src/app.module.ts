import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DbModule } from './db.module';
import { HealthController } from './health.controller';
import { RealtimeModule } from './modules/realtime.module';
import { AuthModule } from './modules/auth.module';
import { ConfigCenterModule } from './modules/config-center.module';
import { TaskModule } from './modules/task.module';
import { GatewayModule } from './modules/gateway.module';
import { MessageModule } from './modules/message.module';
import { GroupModule } from './modules/group.module';
import { FileModule } from './modules/file.module';
import { TransferModule } from './modules/transfer.module';
import { MomentModule } from './modules/moment.module';
import { InternalController } from './modules/internal.controller';

/**
 * ZXChat IM 服务根模块（M1）：鉴权 + 配置中心 + Socket.IO 网关 + 消息/会话 +
 * 群管理 + 文件助手(TTL) + 转账 + 朋友圈 + 内部管理接口。
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    DbModule,
    RealtimeModule,
    AuthModule,
    ConfigCenterModule,
    TaskModule,
    MessageModule,
    GatewayModule,
    GroupModule,
    FileModule,
    TransferModule,
    MomentModule,
  ],
  controllers: [HealthController, InternalController],
})
export class AppModule {}
