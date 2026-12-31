import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createParamDecorator } from '@nestjs/common';
import { AuthService } from '../modules/auth.service';

/** 从 `Authorization: Bearer <token>` 解析 uid，挂到 req.uid */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req: any = ctx.switchToHttp().getRequest();
    if (req.uid) return true;
    const h = String(req.headers?.authorization || '');
    const token = h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : String(req.query?.token || '');
    const uid = await this.auth.verifyToken(token);
    if (!uid) throw new UnauthorizedException({ ok: false, error: '未登录或登录已过期' });
    req.uid = uid;
    return true;
  }
}

/** 可选登录：有 token 解析 uid，无 token 也放行（公开预览接口用） */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req: any = ctx.switchToHttp().getRequest();
    const h = String(req.headers?.authorization || '');
    const token = h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : String(req.query?.token || '');
    req.uid = token ? await this.auth.verifyToken(token) : 0;
    return true;
  }
}

/** 内部接口：`X-IM-Internal-Secret` 与 IM_INTERNAL_SECRET 一致（后台→Node） */
@Injectable()
export class InternalGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const req: any = ctx.switchToHttp().getRequest();
    const expect = String(process.env.IM_INTERNAL_SECRET || '');
    const got = String(req.headers?.['x-im-internal-secret'] || '');
    if (!expect || got !== expect) {
      throw new UnauthorizedException({ ok: false, error: 'internal secret invalid' });
    }
    return true;
  }
}

export const CurrentUid = createParamDecorator((_data: unknown, ctx: ExecutionContext): number => {
  const req: any = ctx.switchToHttp().getRequest();
  return Number(req.uid || 0);
});
