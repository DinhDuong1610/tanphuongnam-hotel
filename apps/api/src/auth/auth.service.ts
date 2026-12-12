import { Inject } from "@nestjs/common";
import {
  HttpException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "argon2";
import type { CookieOptions } from "express";
import {
  CurrentUser,
  LoginRequest,
  ChangePasswordRequest,
} from "@tpn/contracts";
import { PrismaService } from "../prisma.module";

export const SESSION_COOKIE = "tpn_session";
export const SESSION_TTL = 12 * 60 * 60 * 1000;
export const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const locked = () => new HttpException("Tài khoản bị khóa.", 423);
// Equalize password verification work for unknown/inactive accounts.
const dummyPasswordHash = hash(randomBytes(32));

@Injectable()
export class AuthService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      sameSite: "lax",
      secure: this.config.get("NODE_ENV") === "production",
      path: "/",
      maxAge: SESSION_TTL,
    };
  }

  async login(input: LoginRequest) {
    // Verify outside the transaction; recheck the hash after locking to handle password changes.
    const candidate = await this.db.user.findUnique({
      where: { username: input.username },
    });
    if (!candidate || !candidate.active) {
      await verify(await dummyPasswordHash, input.password);
      throw new UnauthorizedException();
    }
    if (candidate.lockedUntil && candidate.lockedUntil.getTime() > Date.now())
      throw locked();
    const valid = await verify(candidate.passwordHash, input.password);
    const token = randomBytes(32).toString("hex");
    const result = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${candidate.id}::uuid FOR UPDATE`;
      const user = await tx.user.findUniqueOrThrow({
        where: { id: candidate.id },
      });
      const now = new Date();
      if (!user.active || user.passwordHash !== candidate.passwordHash)
        return { status: 401 } as const;
      if (user.lockedUntil && user.lockedUntil > now)
        return { status: 423 } as const;
      if (!valid) {
        const failures = (user.lockedUntil ? 0 : user.failedAttempts) + 1;
        await tx.user.update({
          where: { id: user.id },
          data: {
            failedAttempts: failures,
            lockedUntil:
              failures >= 5 ? new Date(now.getTime() + 15 * 60 * 1000) : null,
          },
        });
        return { status: failures >= 5 ? 423 : 401 } as const;
      }
      await tx.user.update({
        where: { id: user.id },
        data: { failedAttempts: 0, lockedUntil: null },
      });
      await tx.session.create({
        data: {
          userId: user.id,
          tokenHash: tokenHash(token),
          expiresAt: new Date(now.getTime() + SESSION_TTL),
        },
      });
      return { status: 200, user: CurrentUser.parse(user) } as const;
    });
    // Throw after commit so failed-attempt counters survive the error response.
    if (result.status === 423) throw locked();
    if (result.status !== 200) throw new UnauthorizedException();
    return { token, user: result.user };
  }

  async authenticate(token: string): Promise<CurrentUser> {
    if (!/^[a-f0-9]{64}$/.test(token)) throw new UnauthorizedException();
    const now = new Date();
    const session = await this.db.session.findUnique({
      where: { tokenHash: tokenHash(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt <= now || !session.user.active)
      throw new UnauthorizedException();
    if (session.user.lockedUntil && session.user.lockedUntil > now)
      throw locked();
    const updated = await this.db.session.updateMany({
      where: { id: session.id, expiresAt: { gt: now } },
      data: {
        lastActivityAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL),
      },
    });
    if (!updated.count) throw new UnauthorizedException();
    return CurrentUser.parse(session.user);
  }

  async logout(token: string) {
    await this.db.session.deleteMany({
      where: { tokenHash: tokenHash(token) },
    });
  }

  async changePassword(
    userId: string,
    input: ChangePasswordRequest,
    currentToken: string,
  ) {
    const user = await this.db.user.findUniqueOrThrow({
      where: { id: userId },
    });
    if (!(await verify(user.passwordHash, input.currentPassword)))
      throw new UnauthorizedException();
    const passwordHash = await hash(input.newPassword);
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${userId}::uuid FOR UPDATE`;
      const updated = await tx.user.updateMany({
        where: { id: userId, passwordHash: user.passwordHash, active: true },
        data: {
          passwordHash,
          mustChangePassword: false,
          failedAttempts: 0,
          lockedUntil: null,
        },
      });
      if (!updated.count) throw new UnauthorizedException();
      await tx.session.deleteMany({
        where: { userId, tokenHash: { not: tokenHash(currentToken) } },
      });
    });
  }
}
