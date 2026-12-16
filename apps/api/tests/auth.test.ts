import "reflect-metadata";
import "dotenv/config";
import {
  Controller,
  Get,
  Inject,
  INestApplication,
  Param,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { hash } from "argon2";
import { ConfigService } from "@nestjs/config";
import { AuthService } from "../src/auth/auth.service";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ApiError, SessionResponse } from "@tpn/contracts";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { PrismaService } from "../src/prisma.module";
import { Public } from "../src/auth/auth.guard";
import { SESSION_TTL, tokenHash } from "../src/auth/auth.service";
import { BusinessRuleException } from "../src/common/errors";
import { createDatabase } from "../src/database";
import { seedPassword } from "../prisma/seed";

@Controller("test-errors")
class ErrorProbeController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  @Public()
  @Get(":kind")
  async error(@Param("kind") kind: string) {
    if (kind === "business") throw new BusinessRuleException();
    if (kind === "unique")
      return this.db.user.create({
        data: {
          username: "minh",
          fullName: "duplicate",
          passwordHash: "unused",
        },
      });
    if (kind === "overlap")
      return this.db.$transaction(async (tx) => {
        const room = await tx.room.findFirstOrThrow();
        const payment = await tx.paymentMethod.findFirstOrThrow();
        const price = await tx.priceType.findFirstOrThrow();
        const reservation = await tx.reservation.create({
          data: {
            code: "BE02_OVERLAP",
            paymentMethodId: payment.id,
            currencyCode: "VND",
          },
        });
        const data = {
          reservationId: reservation.id,
          roomClassId: room.roomClassId,
          roomId: room.id,
          priceTypeId: price.id,
          arrivalAt: new Date("2099-01-01T07:00:00Z"),
          departureAt: new Date("2099-01-03T05:00:00Z"),
        };
        await tx.reservationRoom.create({ data });
        // Real ORM exclusion violation; the failed transaction rolls fixtures back.
        return tx.reservationRoom.create({ data });
      });
    throw new Error("Sensitive internal error");
  }
}

const db = createDatabase(process.env.TEST_DATABASE_URL!);
let app: INestApplication;
let passwordHash: string;
let userId: string;
const credentials = () => ({ username: "minh", password: seedPassword() });
const cookies = (response: request.Response): string => {
  const value = response.headers["set-cookie"] as unknown as string[];
  return value.map((cookie) => cookie.split(";")[0]).join("; ");
};
async function login() {
  const result = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send(credentials())
    .expect(200);
  SessionResponse.parse(result.body);
  return result;
}
function error(response: request.Response, code: string) {
  expect(ApiError.parse(response.body).code).toBe(code);
  expect(response.body).toHaveProperty("details");
}
async function resetUser() {
  await db.session.deleteMany({ where: { userId } });
  await db.user.update({
    where: { id: userId },
    data: {
      passwordHash,
      active: true,
      failedAttempts: 0,
      lockedUntil: null,
      mustChangePassword: true,
    },
  });
}

beforeAll(async () => {
  passwordHash = await hash(seedPassword());
  userId = (await db.user.findUniqueOrThrow({ where: { username: "minh" } }))
    .id;
});
beforeEach(async () => {
  await resetUser();
  // Use only TEST_DATABASE_URL for the complete Nest HTTP stack.
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ErrorProbeController],
  }).compile();
  app = configureApp(module.createNestApplication({ logger: false }));
  await app.init();
  expect(
    await app.get(PrismaService).$queryRaw`SELECT current_database() AS name`,
  ).toEqual([{ name: "tpn_test" }]);
});
afterEach(async () => {
  await app?.close();
});
afterAll(async () => {
  await resetUser();
  await db.$disconnect();
});

describe("HTTP foundation and session authentication", () => {
  it("serves public health, Swagger UI and contract-derived OpenAPI", async () => {
    const health = await request(app.getHttpServer())
      .get("/api/v1/health")
      .expect(200);
    expect(health.body).toMatchObject({
      status: "ok",
      db: "ok",
      version: "0.1.0",
      commit: expect.any(String),
    });
    expect(health.headers["x-content-type-options"]).toBe("nosniff");
    await request(app.getHttpServer()).get("/api/docs/").expect(200);
    const spec = await request(app.getHttpServer())
      .get("/api/docs-json")
      .expect(200);
    expect(
      spec.body.paths["/api/v1/auth/login"].post.requestBody.content[
        "application/json"
      ].schema.required,
    ).toEqual(["username", "password"]);
  });
  it("sets a secure session boundary, returns the contract and stores only the hash", async () => {
    const result = await login();
    expect(SessionResponse.parse(result.body).user).toMatchObject({
      username: "minh",
      mustChangePassword: true,
    });
    expect(result.body.user).not.toHaveProperty("passwordHash");
    const cookie = String(result.headers["set-cookie"]);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=43200");
    expect(cookie).toContain("Path=/");
    const token = cookies(result).split("=")[1]!;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    const stored = await db.session.findFirstOrThrow({ where: { userId } });
    expect(stored.tokenHash).toBe(tokenHash(token));
    const me = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookies(result))
      .expect(200);
    expect(SessionResponse.parse(me.body)).toEqual(
      SessionResponse.parse(result.body),
    );
  });
  it("rejects missing, invalid and expired cookies with ApiError", async () => {
    for (const cookie of [
      "",
      "tpn_session=invalid",
      `tpn_session=${"a".repeat(64)}`,
    ]) {
      error(
        await request(app.getHttpServer())
          .get("/api/v1/auth/me")
          .set("Cookie", cookie)
          .expect(401),
        "UNAUTHENTICATED",
      );
    }
    const result = await login();
    await db.session.updateMany({
      where: { userId },
      data: { expiresAt: new Date(0) },
    });
    error(
      await request(app.getHttpServer())
        .get("/api/v1/auth/me")
        .set("Cookie", cookies(result))
        .expect(401),
      "UNAUTHENTICATED",
    );
  });
  it("slides both database expiry and cookie expiry by twelve hours", async () => {
    const result = await login();
    await db.session.updateMany({
      where: { userId },
      data: {
        expiresAt: new Date(Date.now() + 1000),
        lastActivityAt: new Date(0),
      },
    });
    const now = Date.now();
    const me = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookies(result))
      .expect(200);
    expect(String(me.headers["set-cookie"])).toContain("Max-Age=43200");
    const session = await db.session.findFirstOrThrow({ where: { userId } });
    expect(session.expiresAt.getTime()).toBeGreaterThanOrEqual(
      now + SESSION_TTL,
    );
    expect(session.lastActivityAt.getTime()).toBeGreaterThanOrEqual(now);
  });
  it("locks on the fifth failure, persists the counter and unlocks after fifteen minutes", async () => {
    for (let attempt = 1; attempt <= 5; attempt++) {
      error(
        await request(app.getHttpServer())
          .post("/api/v1/auth/login")
          .send({ ...credentials(), password: "wrong" })
          .expect(attempt === 5 ? 423 : 401),
        attempt === 5 ? "ACCOUNT_LOCKED" : "UNAUTHENTICATED",
      );
    }
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.failedAttempts).toBe(5);
    expect(user.lockedUntil!.getTime() - Date.now()).toBeGreaterThan(
      14 * 60_000,
    );
    error(
      await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send(credentials())
        .expect(423),
      "ACCOUNT_LOCKED",
    );
    await db.user.update({
      where: { id: userId },
      data: { lockedUntil: new Date(0) },
    });
    await login();
    expect(
      await db.user.findUniqueOrThrow({ where: { id: userId } }),
    ).toMatchObject({ failedAttempts: 0, lockedUntil: null });
  });
  it("serializes concurrent failures without losing increments", async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app.getHttpServer())
          .post("/api/v1/auth/login")
          .send({ ...credentials(), password: "wrong" }),
      ),
    );
    expect(responses.map((r) => r.status).sort()).toEqual([
      401, 401, 401, 401, 423,
    ]);
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: userId } }))
        .failedAttempts,
    ).toBe(5);
  });
  it("resets consecutive failures after a successful login", async () => {
    await db.user.update({
      where: { id: userId },
      data: { failedAttempts: 4 },
    });
    await login();
    expect(
      (await db.user.findUniqueOrThrow({ where: { id: userId } }))
        .failedAttempts,
    ).toBe(0);
  });
  it("changes the password, clears the flag and revokes other sessions", async () => {
    const other = await login();
    const current = await login();
    // A pending forced change blocks business routes until the password is changed.
    error(
      await request(app.getHttpServer())
        .get("/api/v1/reservations")
        .set("Cookie", cookies(current))
        .expect(403),
      "FORBIDDEN",
    );
    error(
      await request(app.getHttpServer())
        .post("/api/v1/auth/change-password")
        .set("Cookie", cookies(current))
        .send({ currentPassword: "wrong", newPassword: "Changed@123" })
        .expect(401),
      "UNAUTHENTICATED",
    );
    await request(app.getHttpServer())
      .post("/api/v1/auth/change-password")
      .set("Cookie", cookies(current))
      .send({ currentPassword: seedPassword(), newPassword: "Changed@123" })
      .expect(204);
    const me = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookies(current))
      .expect(200);
    expect(SessionResponse.parse(me.body).user.mustChangePassword).toBe(false);
    await request(app.getHttpServer())
      .get("/api/v1/reservations")
      .set("Cookie", cookies(current))
      .expect(200);
    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookies(other))
      .expect(401);
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send(credentials())
      .expect(401);
    const result = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ ...credentials(), password: "Changed@123" })
      .expect(200);
    expect(SessionResponse.parse(result.body).user.mustChangePassword).toBe(
      false,
    );
  });
  it("deletes the session and expires the cookie on logout", async () => {
    const result = await login();
    const logout = await request(app.getHttpServer())
      .post("/api/v1/auth/logout")
      .set("Cookie", cookies(result))
      .expect(204);
    expect(String(logout.headers["set-cookie"])).toContain(
      "Expires=Thu, 01 Jan 1970",
    );
    expect(await db.session.count({ where: { userId } })).toBe(0);
    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Cookie", cookies(result))
      .expect(401);
  });
  it("rejects disabled accounts and their existing sessions", async () => {
    const result = await login();
    await db.user.update({ where: { id: userId }, data: { active: false } });
    error(
      await request(app.getHttpServer())
        .get("/api/v1/auth/me")
        .set("Cookie", cookies(result))
        .expect(401),
      "UNAUTHENTICATED",
    );
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send(credentials())
      .expect(401);
  });
  it("validates inputs and maps malformed JSON and unknown routes to ApiError", async () => {
    const result = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ username: "", password: "" })
      .expect(400);
    error(result, "VALIDATION_ERROR");
    expect(Array.isArray(result.body.details)).toBe(true);
    error(
      await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .set("Content-Type", "application/json")
        .send("{")
        .expect(400),
      "VALIDATION_ERROR",
    );
    error(
      await request(app.getHttpServer()).get("/api/v1/missing").expect(404),
      "NOT_FOUND",
    );
    const session = await login();
    error(
      await request(app.getHttpServer())
        .post("/api/v1/auth/change-password")
        .set("Cookie", cookies(session))
        .send({ currentPassword: seedPassword(), newPassword: "short" })
        .expect(400),
      "VALIDATION_ERROR",
    );
  });
  it("disables Swagger and sets Secure cookies in production", async () => {
    const config = app.get(ConfigService);
    config.set("NODE_ENV", "production");
    let productionApp: INestApplication | undefined;
    try {
      expect(app.get(AuthService).cookieOptions()).toMatchObject({
        httpOnly: true,
        secure: true,
        sameSite: "lax",
      });
      // Reconfigure a fresh module: production must never mount the docs routes.
      const module = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      module.get(ConfigService).set("NODE_ENV", "production");
      productionApp = configureApp(module.createNestApplication());
      await productionApp.init();
      await request(productionApp.getHttpServer())
        .get("/api/docs-json")
        .expect(404);
      await request(productionApp.getHttpServer())
        .get("/api/docs/")
        .expect(404);
    } finally {
      config.set("NODE_ENV", "test");
      await productionApp?.close();
    }
  });
  it("returns a sanitized 503 when the readiness database probe fails", async () => {
    const probe = vi
      .spyOn(app.get(PrismaService), "$queryRaw")
      .mockRejectedValueOnce(new Error("postgres://secret:password@host/db"));
    try {
      const result = await request(app.getHttpServer())
        .get("/api/v1/health")
        .expect(503);
      error(result, "SERVICE_UNAVAILABLE");
      expect(JSON.stringify(result.body)).not.toMatch(
        /secret|password|stack|postgres/,
      );
    } finally {
      probe.mockRestore();
    }
  });
  it("sets security headers, rejects oversized bodies and untrusted Referer", async () => {
    const health = await request(app.getHttpServer())
      .get("/api/v1/health")
      .expect(200);
    expect(health.body).toMatchObject({
      status: "ok",
      db: "ok",
      version: "0.1.0",
    });
    expect(health.body.commit).toBeTypeOf("string");
    expect(health.headers["x-content-type-options"]).toBe("nosniff");
    expect(health.headers["content-security-policy"]).toContain(
      "script-src 'none'",
    );
    expect(health.headers["content-security-policy"]).toContain(
      "frame-ancestors 'self' http://localhost:3000",
    );
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("Referer", "https://evil.example/page")
      .send(credentials())
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("Origin", "null")
      .send(credentials())
      .expect(403);
    await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .set("Sec-Fetch-Site", "cross-site")
      .send(credentials())
      .expect(403);
    const large = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ username: "x".repeat(110_000), password: "x" })
      .expect(413);
    expect(JSON.stringify(large.body)).not.toContain("stack");
  });
  it("limits login to ten requests per minute per IP", async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send({ username: "missing", password: "wrong" })
        .expect(401);
    }
    error(
      await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .send(credentials())
        .expect(429),
      "RATE_LIMITED",
    );
    await request(app.getHttpServer()).get("/api/v1/health").expect(200);
  });
  it("allows credentialed CORS and rejects cross-origin state changes", async () => {
    const response = await request(app.getHttpServer())
      .options("/api/v1/auth/login")
      .set("Origin", "http://localhost:3000")
      .set("Access-Control-Request-Method", "POST")
      .expect(204);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://localhost:3000",
    );
    const denied = await request(app.getHttpServer())
      .options("/api/v1/auth/login")
      .set("Origin", "https://evil.example")
      .set("Access-Control-Request-Method", "POST")
      .expect(204);
    expect(denied.headers["access-control-allow-origin"]).not.toBe(
      "https://evil.example",
    );
    error(
      await request(app.getHttpServer())
        .post("/api/v1/auth/login")
        .set("Origin", "https://evil.example")
        .send(credentials())
        .expect(403),
      "FORBIDDEN",
    );
  });
  it.each([
    ["unique", 409, "CONFLICT"],
    ["overlap", 409, "ROOM_OVERLAP"],
    ["business", 422, "BUSINESS_RULE"],
    ["unexpected", 500, "INTERNAL_ERROR"],
  ] as const)(
    "maps %s errors without exposing internals",
    async (kind, status, code) => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/test-errors/${kind}`)
        .expect(status);
      error(response, code);
      expect(JSON.stringify(response.body)).not.toContain("Sensitive");
    },
  );
});
