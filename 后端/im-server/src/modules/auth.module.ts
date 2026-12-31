import { Global, Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard, InternalGuard, OptionalAuthGuard } from '../common/auth.guard';

@Global()
@Module({
  providers: [AuthService, AuthGuard, OptionalAuthGuard, InternalGuard],
  exports: [AuthService, AuthGuard, OptionalAuthGuard, InternalGuard],
})
export class AuthModule {}
