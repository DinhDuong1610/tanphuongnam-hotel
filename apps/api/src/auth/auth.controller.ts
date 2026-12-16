import { Inject } from "@nestjs/common";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import {
  LoginRequest,
  ChangePasswordRequest,
  SessionResponse,
} from "@tpn/contracts";
import type { CurrentUser as User } from "@tpn/contracts";
import type { Response } from "express";
import { ZodValidationPipe } from "../common/validation";
import { AuthService, SESSION_COOKIE } from "./auth.service";
import {
  AllowPendingPasswordChange,
  AuthRequest,
  CurrentUser,
  Public,
} from "./auth.guard";
import { loginSchema, passwordSchema, sessionSchema } from "./openapi";

@ApiTags("auth")
@ApiCookieAuth()
@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiBody({ schema: loginSchema })
  @ApiOkResponse({ schema: sessionSchema })
  async login(
    @Body(new ZodValidationPipe(LoginRequest)) input: LoginRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.login(input);
    response.cookie(SESSION_COOKIE, result.token, this.auth.cookieOptions());
    return SessionResponse.parse({ user: result.user });
  }

  @Get("me")
  @AllowPendingPasswordChange()
  @ApiOkResponse({ schema: sessionSchema })
  me(@CurrentUser() user: User) {
    return SessionResponse.parse({ user });
  }

  @Post("logout")
  @AllowPendingPasswordChange()
  @HttpCode(204)
  @ApiNoContentResponse()
  async logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.auth.logout(request.sessionToken);
    const { maxAge: _maxAge, ...options } = this.auth.cookieOptions();
    void _maxAge;
    response.clearCookie(SESSION_COOKIE, options);
  }

  @Post("change-password")
  @AllowPendingPasswordChange()
  @HttpCode(204)
  @ApiBody({ schema: passwordSchema })
  @ApiNoContentResponse()
  async changePassword(
    @Req() request: AuthRequest,
    @Body(new ZodValidationPipe(ChangePasswordRequest))
    input: ChangePasswordRequest,
  ) {
    await this.auth.changePassword(
      request.user.id,
      input,
      request.sessionToken,
    );
  }
}
