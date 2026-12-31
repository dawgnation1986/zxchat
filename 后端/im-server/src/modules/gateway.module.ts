import { Module } from '@nestjs/common';
import { AuthModule } from './auth.module';
import { MessageModule } from './message.module';
import { ImGateway } from './gateway';

@Module({ imports: [AuthModule, MessageModule], providers: [ImGateway] })
export class GatewayModule {}
