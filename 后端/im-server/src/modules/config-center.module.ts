import { Global, Module } from '@nestjs/common';
import { ConfigCenterService } from './config-center.service';

@Global()
@Module({ providers: [ConfigCenterService], exports: [ConfigCenterService] })
export class ConfigCenterModule {}
