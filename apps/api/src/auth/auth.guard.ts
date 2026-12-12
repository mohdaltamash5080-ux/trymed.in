import { CanActivate, createParamDecorator, ExecutionContext, Injectable, SetMetadata, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';

/** Marks the MFA enrolment/verification endpoints, which an admin must reach before their session is MFA-verified. */
export const MfaExempt = () => SetMetadata('mfaExempt', true);
export type AdminRoleName = 'super_admin' | 'verifier' | 'finance' | 'support';
/** Which admin roles may use an endpoint (super_admin always may). Admin endpoints without this are super_admin only. */
export const AdminRoles = (...r: AdminRoleName[]) => SetMetadata('adminRoles', r);
export const Roles = (...roles: string[]) => SetMetadata('roles', roles);
export const CurrentUser = createParamDecorator((_d: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user as { id: string; role: string });

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = req.cookies?.access_token ?? (req.headers.authorization ?? '').replace(/^Bearer /, '');
    if (!token) throw new UnauthorizedException();
    try {
      const payload = await this.jwt.verifyAsync(token);
      req.user = { id: payload.sub, role: payload.role, mfa: payload.mfa === true, mr: payload.mr === true, adminRole: payload.ar ?? null };
    } catch {
      throw new UnauthorizedException();
    }
    const roles = this.reflector.getAllAndOverride<string[]>('roles', [ctx.getHandler(), ctx.getClass()]);
    if (roles?.length && !roles.includes(req.user.role)) throw new ForbiddenException();
    // Other accounts that turned MFA on must pass it in each session too.
    if (req.user.mr && !req.user.mfa && !this.reflector.get<boolean>('mfaExempt', ctx.getHandler())) throw new ForbiddenException({ statusCode: 403, message: 'Multi-factor authentication required', code: 'mfa_required' });
    // Administrators must have passed multi-factor authentication in this session.
    if (req.user.role === 'admin' && roles?.includes('admin') && !req.user.mfa && !this.reflector.get<boolean>('mfaExempt', ctx.getHandler())) throw new ForbiddenException({ statusCode: 403, message: 'Multi-factor authentication required', code: 'mfa_required' });
    if (req.user.role === 'admin' && roles?.includes('admin') && !this.reflector.get<boolean>('mfaExempt', ctx.getHandler())) {
      const allowed = this.reflector.getAllAndOverride<string[]>('adminRoles', [ctx.getHandler(), ctx.getClass()]) ?? [];
      if (req.user.adminRole !== 'super_admin' && !allowed.includes(req.user.adminRole)) throw new ForbiddenException({ statusCode: 403, message: 'Your admin role cannot do this', code: 'insufficient_admin_role' });
    }
    return true;
  }
}
