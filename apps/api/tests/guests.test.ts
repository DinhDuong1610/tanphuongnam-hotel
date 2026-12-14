import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { GuestSearchResponse } from "@tpn/contracts";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { createDatabase, databasePoolConfig } from "../src/database";
import { seedPassword } from "../prisma/seed";
import { guestSearchQuery } from "../src/guests/guest.service";

const db = createDatabase(process.env.TEST_DATABASE_URL!);
const marker = `BE05b-${randomUUID()}`;
let app: INestApplication, cookie: string, guestId: string;
let limitedIds: string[];
const http = () => request(app.getHttpServer());
async function search(q: string) {
  const response = await http().get("/api/v1/guests").query({ q }).set("Cookie", cookie);
  expect(response.status, JSON.stringify(response.body)).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  return GuestSearchResponse.parse(response.body).items;
}

beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  const session = await app.get(AuthService).login({ username: "admin", password: seedPassword() });
  cookie = `tpn_session=${session.token}`;
  const guest = await db.guest.create({ data: {
    fullName: "Nguyễn Văn An", phone: "0987654321", idNumber: "Ab123456789",
    note: marker, dob: new Date("1990-01-02T00:00:00Z"),
  } });
  guestId = guest.id;
  limitedIds = [];
  for (let i = 0; i < 25; i++) {
    const row = await db.guest.create({ data: {
      fullName: `${marker} ${i}`, note: marker,
      updatedAt: new Date(Date.UTC(2040, 0, i + 1)),
    } });
    limitedIds.unshift(row.id);
  }
  await db.guest.create({ data: { fullName: "Đặng Thị Bình", note: marker } });
});

afterAll(async () => {
  await app.get(AuthService).logout(cookie.split("=")[1]!);
  await db.guest.deleteMany({ where: { note: marker } });
  await app.close();
  await db.$disconnect();
});

describe("GET /guests", () => {
  it("requires authentication", async () => {
    expect((await http().get("/api/v1/guests?q=ng")).status).toBe(401);
  });

  it.each(["", " ", "x", " x "])("rejects fewer than two trimmed characters: %j", async (q) => {
    expect((await http().get("/api/v1/guests").query({ q }).set("Cookie", cookie)).status).toBe(400);
  });

  it("rejects missing q and repeated parameters", async () => {
    for (const url of ["/api/v1/guests", "/api/v1/guests?q=ab&q=cd"])
      expect((await http().get(url).set("Cookie", cookie)).status).toBe(400);
  });

  it.each(["nguyen van", "  NGUYỄN VĂN  ", "uyễn văn", "NGUYỄN VĂN", "an"])("finds Vietnamese name substring: %s", async (q) => {
    expect((await search(q)).map((row) => row.id)).toContain(guestId);
  });

  it("normalizes Vietnamese crossed d", async () => {
    expect((await search("dang thi")).some((row) => row.fullName === "Đặng Thị Bình")).toBe(true);
  });

  it.each(["0987654321", "0987", "Ab123456789", "ab123"])("finds phone/ID exact or prefix: %s", async (q) => {
    const rows = await search(q);
    expect(rows.map((row) => row.id)).toContain(guestId);
    expect(rows.find((row) => row.id === guestId)?.dob).toBe("1990-01-02");
  });

  it("does not match phone/ID suffixes or interpret wildcards", async () => {
    for (const q of ["654321", "3456789", "%_", "' OR 1=1 --"])
      expect((await search(q)).map((row) => row.id)).not.toContain(guestId);
  });

  it("returns at most 20 profiles in descending update order", async () => {
    expect((await search(marker)).map((row) => row.id)).toEqual(limitedIds.slice(0, 20));
  });

  it("updates expression indexes when a guest changes", async () => {
    await db.guest.update({ where: { id: guestId }, data: { fullName: "Nguyễn Văn An Renamed" } });
    expect((await search("an renamed")).map((row) => row.id)).toContain(guestId);
  });

  it("documents the query, authentication and response in Swagger", () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth().build());
    const operation = doc.paths["/api/v1/guests"]!.get!;
    expect(operation.parameters).toContainEqual(expect.objectContaining({ name: "q", required: true }));
    expect(operation.security).toBeDefined();
    expect(operation.responses).toHaveProperty("200");
    expect(operation.responses).toHaveProperty("400");
    expect(operation.responses).toHaveProperty("401");
  });

  it("uses indexes without scanning the guest table at 50k rows, including two characters", async () => {
    const pool = new Pool(databasePoolConfig(process.env.TEST_DATABASE_URL!));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`INSERT INTO guest (id, full_name, phone, id_number, updated_at)
        SELECT gen_random_uuid(), 'Load Guest ' || n, '07' || lpad(n::text, 8, '0'),
          'LOAD' || lpad(n::text, 8, '0'), now() FROM generate_series(1, 50000) n`);
      await client.query("ANALYZE guest");
      for (const q of ["nguyen van", "zx", "0987", "ab123"]) {
        const query = guestSearchQuery(q);
        const result = await client.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${query.text}`, query.values);
        const plan = JSON.stringify(result.rows[0]);
        expect(plan, q).toContain("Bitmap Index Scan");
        expect(plan, q).not.toContain('"Node Type":"Seq Scan"');
        expect(plan, q).toContain("guest_name_search_idx");
        expect(plan, q).toContain("guest_phone_prefix_idx");
        expect(plan, q).toContain("guest_id_prefix_idx");
      }
    } finally {
      await client.query("ROLLBACK");
      client.release();
      await pool.end();
    }
  });
});
