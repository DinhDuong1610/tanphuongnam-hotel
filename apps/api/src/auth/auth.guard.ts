import { Inject } from "@nestjs/common";
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import type { CurrentUser as User } from "@tpn/contracts";
import { AuthService, SESSION_COOKIE } from "./auth.service";

export const Public = () => SetMetadata("public", true);
/** Routes a user with a pending forced password change may still call. */
export const AllowPendingPasswordChange = () =>
  SetMetadata("allowPendingPasswordChange", true);
export interface AuthRequest extends Request {
  user: User;
  sessionToken: string;
}
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): User =>
    ctx.switchToHttp().getRequest<AuthRequest>().user,
);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}
  async canActivate(context: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride<boolean>("public", [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token: unknown = (
      request.cookies as Record<string, unknown> | undefined
    )?.[SESSION_COOKIE];
    if (typeof token !== "string") throw new UnauthorizedException();
    request.user = await this.auth.authenticate(token);
    request.sessionToken = token;
    context
      .switchToHttp()
      .getResponse<Response>()
      .cookie(SESSION_COOKIE, token, this.auth.cookieOptions());
    if (
      request.user.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>("allowPendingPasswordChange", [
        context.getHandler(),
        context.getClass(),
      ])
    )
      throw new ForbiddenException();
    return true;
  }
}
