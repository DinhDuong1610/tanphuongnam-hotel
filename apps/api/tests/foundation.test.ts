import "reflect-metadata";
import { ConfigService } from "@nestjs/config";
import { describe, expect, it } from "vitest";
import pino from "pino";
import { PageQuery, Uuid } from "@tpn/contracts";
import { environmentSchema } from "../src/config";
import { AuthService } from "../src/auth/auth.service";
import { PrismaService } from "../src/prisma.module";
import { ZodValidationPipe } from "../src/common/validation";
import { httpLoggerOptions } from "../src/logging";

describe("production foundation", () => {
  it("validates configuration and applies port and origin defaults", () => {
    expect(
      environmentSchema.parse({ DATABASE_URL: "postgresql://localhost/tpn" }),
    ).toMatchObject({
      API_PORT: 4000,
      WEB_ORIGIN: "http://localhost:3000",
      TRUST_PROXY_HOPS: 0,
      RESIDENCE_REQUIRED_ON_CHECKIN: false,
    });
    expect(() =>
      environmentSchema.parse({
        DATABASE_URL: "http://localhost",
        API_PORT: -1,
      }),
    ).toThrow();
  });
  it("parses the residence check-in flag as a strict boolean", () => {
    const flag = environmentSchema.shape.RESIDENCE_REQUIRED_ON_CHECKIN;
    expect(flag.parse("true")).toBe(true);
    expect(flag.parse("false")).toBe(false);
    expect(() => flag.parse("invalid")).toThrow();
  });
  it("sets Secure cookies only in production", () => {
    // Cookie options do not access the database.
    const unusedDb = {} as PrismaService;
    expect(
      new AuthService(
        unusedDb,
        new ConfigService({ NODE_ENV: "production" }),
      ).cookieOptions().secure,
    ).toBe(true);
    expect(
      new AuthService(
        unusedDb,
        new ConfigService({ NODE_ENV: "test" }),
      ).cookieOptions().secure,
    ).toBe(false);
  });
  it("supports query coercion and parameter validation with shared schemas", () => {
    expect(new ZodValidationPipe(PageQuery).transform({ page: "2" })).toEqual({
      page: 2,
      pageSize: 50,
    });
    expect(() => new ZodValidationPipe(Uuid).transform("not-a-uuid")).toThrow();
  });
  it("redacts secrets and omits payloads, query strings and raw errors", () => {
    let output = "";
    const logger = pino(
      { ...httpLoggerOptions, level: "info" },
      {
        write: (chunk) => {
          output += chunk;
        },
      },
    );
    logger.info({
      password: "secret-password",
      currentPassword: "secret-current",
      newPassword: "secret-new",
      idNumber: "secret-id",
      req: {
        id: "1",
        method: "POST",
        url: "/api/v1/auth/login?idNumber=secret-query",
        headers: { cookie: "secret-cookie", authorization: "secret-auth" },
        body: { password: "secret-body" },
      },
      res: { statusCode: 200, headers: { "set-cookie": "secret-set-cookie" } },
      err: new Error("secret-error"),
    });
    expect(output).not.toContain("secret-");
    expect(JSON.parse(output)).toMatchObject({
      password: "[REDACTED]",
      idNumber: "[REDACTED]",
      req: { url: "/api/v1/auth/login" },
      err: { message: "Request failed" },
    });
  });
});
