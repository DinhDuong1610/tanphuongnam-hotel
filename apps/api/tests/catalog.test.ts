import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ApiError,
  CatalogResponse,
  Company,
  PriceQuoteResponse,
  RoomClass,
} from "@tpn/contracts";
import { z } from "zod";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { createDatabase } from "../src/database";
import { AuthService } from "../src/auth/auth.service";
import { seedPassword } from "../prisma/seed";

const db = createDatabase(process.env.TEST_DATABASE_URL!);
const missingId = randomUUID();
const companyCode = `BE03-${randomUUID().slice(0, 8)}`;
let app: INestApplication;
let cookie: string;
let classId: string;
let focId: string;
let companyId: string | undefined;
let original: Awaited<ReturnType<typeof db.roomClass.findUniqueOrThrow>>;

beforeAll(async () => {
  expect(
    (
      await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`
    )[0]!.name,
  ).toBe("tpn_test");
  const module = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  const session = await app
    .get(AuthService)
    .login({ username: "admin", password: seedPassword() });
  cookie = `tpn_session=${session.token}`;
  original = await db.roomClass.findUniqueOrThrow({ where: { code: "KINDB" } });
  classId = original.id;
  focId = (await db.priceType.findUniqueOrThrow({ where: { code: "FOC" } })).id;
});

afterAll(async () => {
  if (original)
    await db.roomClass.update({
      where: { id: classId },
      data: {
        rackRateVnd: original.rackRateVnd,
        rackRateUsd: original.rackRateUsd,
        stdPersons: original.stdPersons,
        priceUpdatedAt: original.priceUpdatedAt,
        priceUpdatedBy: original.priceUpdatedBy,
      },
    });
  if (companyId) {
    await db.contact.deleteMany({ where: { companyId } });
    await db.company.delete({ where: { id: companyId } });
  }
  if (app) await app.close();
  await db.$disconnect();
});

const get = (path: string) =>
  request(app.getHttpServer()).get(`/api/v1${path}`).set("Cookie", cookie);
function apiError(response: request.Response, code: string) {
  expect(ApiError.parse(response.body).code).toBe(code);
}

describe("catalog and pricing HTTP e2e", () => {
  it("serves the full contract, seed counts, sensible order, and private ETag", async () => {
    const result = await get("/catalog").expect(200);
    const catalog = CatalogResponse.parse(result.body);
    expect(catalog.roomClasses).toHaveLength(9);
    expect(catalog.rooms).toHaveLength(44);
    expect(catalog.nations[0]!.iso3).toBe("VNM");
    expect(catalog.nations.slice(1).map((nation) => nation.nameVi)).toEqual(
      catalog.nations
        .slice(1)
        .map((nation) => nation.nameVi)
        .sort(new Intl.Collator("vi").compare),
    );
    expect(catalog.roomClasses.map((item) => item.sort)).toEqual(
      [...catalog.roomClasses.map((item) => item.sort)].sort((a, b) => a - b),
    );
    expect(catalog.rooms.map((room) => room.number)).toEqual(
      catalog.rooms
        .map((room) => room.number)
        .sort((a, b) => Number(a) - Number(b)),
    );
    expect(catalog.companies.map((item) => item.name)).toEqual(
      catalog.companies
        .map((item) => item.name)
        .sort(new Intl.Collator("vi").compare),
    );
    expect(catalog.users.length).toBeGreaterThan(0);
    expect(Object.keys(result.body.users[0]).sort()).toEqual([
      "fullName",
      "id",
      "username",
    ]);
    expect(result.headers["cache-control"]).toBe("private, max-age=60");
    expect(result.headers.etag).toMatch(/^"[a-f0-9]{64}"$/);
    expect((await get("/catalog").expect(200)).headers.etag).toBe(
      result.headers.etag,
    );
    await get("/catalog")
      .set("If-None-Match", result.headers.etag!)
      .expect(304);
  });

  it("excludes inactive users", async () => {
    const user = await db.user.findUniqueOrThrow({
      where: { username: "hoa" },
    });
    try {
      await db.user.update({ where: { id: user.id }, data: { active: false } });
      const catalog = CatalogResponse.parse(
        (await get("/catalog").expect(200)).body,
      );
      expect(catalog.users.some((item) => item.id === user.id)).toBe(false);
    } finally {
      await db.user.update({
        where: { id: user.id },
        data: { active: user.active },
      });
    }
  });

  it("updates KINDB with actor/time, changes catalogs/ETag and subsequent quotes", async () => {
    const before = await get("/catalog").expect(200);
    const oldQuote = PriceQuoteResponse.parse(
      (
        await get(
          `/pricing/quote?roomClassId=${classId}&from=2026-12-13&to=2026-12-16`,
        ).expect(200)
      ).body,
    );
    const start = Date.now();
    const result = await request(app.getHttpServer())
      .patch(`/api/v1/room-classes/${classId}`)
      .set("Cookie", cookie)
      .send({ rackRateVnd: 1_200_000, rackRateUsd: "48.5", stdPersons: 3 })
      .expect(200);
    const updated = RoomClass.parse(result.body);
    expect(updated.rackRateVnd).toBe(1_200_000);
    expect(updated.rackRateUsd).toBe("48.50");
    expect(updated.stdPersons).toBe(3);
    expect(updated.priceUpdatedBy).toBe(
      (await db.user.findUniqueOrThrow({ where: { username: "admin" } }))
        .fullName,
    );
    expect(updated.priceUpdatedAt).toMatch(/\+07:00$/);
    expect(new Date(updated.priceUpdatedAt!).getTime()).toBeGreaterThanOrEqual(
      start,
    );
    const stored = await db.roomClass.findUniqueOrThrow({
      where: { id: classId },
    });
    expect(stored.priceUpdatedBy).toBe(
      (await db.user.findUniqueOrThrow({ where: { username: "admin" } })).id,
    );
    expect(stored.priceUpdatedAt!.toISOString()).toBe(
      new Date(updated.priceUpdatedAt!).toISOString(),
    );
    expect(
      z
        .array(RoomClass)
        .parse((await get("/room-classes").expect(200)).body)
        .find((item) => item.id === classId),
    ).toEqual(updated);
    const after = await get("/catalog")
      .set("If-None-Match", before.headers.etag!)
      .expect(200);
    expect(
      CatalogResponse.parse(after.body).roomClasses.find(
        (item) => item.id === classId,
      ),
    ).toEqual(updated);
    expect(after.headers.etag).not.toBe(before.headers.etag);
    const quote = PriceQuoteResponse.parse(
      (
        await get(
          `/pricing/quote?roomClassId=${classId}&from=2026-12-13&to=2026-12-16`,
        ).expect(200)
      ).body,
    );
    expect(quote.totalVnd).toBe(3_600_000);
    expect(
      quote.nights.every(
        (night) => night.priceVnd === 1_200_000 && night.priceUsd === "48.50",
      ),
    ).toBe(true);
    expect(oldQuote.totalVnd).toBe(Number(original.rackRateVnd) * 3);
  });

  it("allows DOOM at zero", async () => {
    const doom = await db.roomClass.findUniqueOrThrow({
      where: { code: "DOOM" },
    });
    try {
      const result = await request(app.getHttpServer())
        .patch(`/api/v1/room-classes/${doom.id}`)
        .set("Cookie", cookie)
        .send({ rackRateVnd: 0, rackRateUsd: "0" })
        .expect(200);
      expect(RoomClass.parse(result.body).rackRateVnd).toBe(0);
    } finally {
      await db.roomClass.update({
        where: { id: doom.id },
        data: {
          priceUpdatedAt: doom.priceUpdatedAt,
          priceUpdatedBy: doom.priceUpdatedBy,
        },
      });
    }
  });

  it.each([
    { rackRateVnd: -1, rackRateUsd: "0" },
    { rackRateVnd: 1.5, rackRateUsd: "0" },
    { rackRateVnd: 1, rackRateUsd: "-0.01" },
    { rackRateVnd: 1, rackRateUsd: "0.001" },
    { rackRateVnd: 1, rackRateUsd: "0", stdPersons: 0 },
  ])("rejects invalid price update %j", async (body) => {
    apiError(
      await request(app.getHttpServer())
        .patch(`/api/v1/room-classes/${classId}`)
        .set("Cookie", cookie)
        .send(body)
        .expect(400),
      "VALIDATION_ERROR",
    );
  });

  it("quotes fixed VND, day use and FOC precedence", async () => {
    const manual = PriceQuoteResponse.parse(
      (
        await get(
          `/pricing/quote?roomClassId=${classId}&from=2026-12-31&to=2027-01-02&priceVnd=500000`,
        ).expect(200)
      ).body,
    );
    expect(manual.totalVnd).toBe(1_000_000);
    expect(manual.nights.map((night) => night.stayDate)).toEqual([
      "2026-12-31",
      "2027-01-01",
    ]);
    const dayUse = PriceQuoteResponse.parse(
      (
        await get(
          `/pricing/quote?roomClassId=${classId}&from=2026-12-13&to=2026-12-13&priceVnd=0`,
        ).expect(200)
      ).body,
    );
    expect(dayUse.nights).toHaveLength(1);
    expect(dayUse.totalVnd).toBe(0);
    const foc = PriceQuoteResponse.parse(
      (
        await get(
          `/pricing/quote?roomClassId=${classId}&from=2026-12-13&to=2026-12-16&priceTypeId=${focId}&priceVnd=500000`,
        ).expect(200)
      ).body,
    );
    expect(foc.totalVnd).toBe(0);
    expect(
      foc.nights.every(
        (night) => night.priceVnd === 0 && night.priceUsd === "0.00",
      ),
    ).toBe(true);
  });

  it.each([
    "from=2026-02-30&to=2026-03-02",
    "from=2026-13-01&to=2027-01-01",
    "from=2026-12-14&to=2026-12-13",
    "from=2026-12-13",
    "from=2026-12-13&to=2026-12-14&priceVnd=-1",
    "from=2026-12-13&to=2026-12-14&priceVnd=1.5",
    "from=2026-12-13&to=2026-12-14&priceVnd=1000000000001",
    "from=2026-12-13&to=2026-12-14&priceTypeId=invalid",
  ])("rejects invalid quote query %s", async (query) => {
    apiError(
      await get(`/pricing/quote?roomClassId=${classId}&${query}`).expect(400),
      "VALIDATION_ERROR",
    );
  });

  it("returns 404 for missing resources and 400 for malformed UUIDs", async () => {
    apiError(
      await get(
        `/pricing/quote?roomClassId=${missingId}&from=2026-12-13&to=2026-12-14`,
      ).expect(404),
      "NOT_FOUND",
    );
    apiError(
      await get(
        `/pricing/quote?roomClassId=${classId}&from=2026-12-13&to=2026-12-14&priceTypeId=${missingId}`,
      ).expect(404),
      "NOT_FOUND",
    );
    for (const [id, status, code] of [
      [missingId, 404, "NOT_FOUND"],
      ["invalid", 400, "VALIDATION_ERROR"],
    ] as const) {
      apiError(
        await request(app.getHttpServer())
          .patch(`/api/v1/room-classes/${id}`)
          .set("Cookie", cookie)
          .send({ rackRateVnd: 1, rackRateUsd: "0" })
          .expect(status),
        code,
      );
      apiError(
        await request(app.getHttpServer())
          .post(`/api/v1/companies/${id}/contacts`)
          .set("Cookie", cookie)
          .send({ name: "Contact" })
          .expect(status),
        code,
      );
    }
  });

  it("creates a company and contacts, returns contracts and detects duplicate codes", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/companies")
      .set("Cookie", cookie)
      .send({
        code: companyCode,
        name: "BE03 Test Company",
        email: "company@example.com",
      })
      .expect(201);
    const created = Company.parse(response.body);
    companyId = created.id;
    expect(created.contacts).toEqual([]);
    expect(created.isOta).toBe(false);
    apiError(
      await request(app.getHttpServer())
        .post("/api/v1/companies")
        .set("Cookie", cookie)
        .send({ code: companyCode, name: "Duplicate" })
        .expect(409),
      "CONFLICT",
    );
    for (const name of ["Zoe", "Anna"]) {
      const result = await request(app.getHttpServer())
        .post(`/api/v1/companies/${companyId}/contacts`)
        .set("Cookie", cookie)
        .send({ name, phone: "0900000000", email: "contact@example.com" })
        .expect(201);
      const updated = Company.parse(result.body);
      expect(
        updated.contacts.some(
          (contact) => contact.name === name && contact.companyId === companyId,
        ),
      ).toBe(true);
    }
    const catalog = CatalogResponse.parse(
      (await get("/catalog").expect(200)).body,
    );
    expect(
      catalog.companies
        .find((company) => company.id === companyId)
        ?.contacts.map((contact) => contact.name),
    ).toEqual(["Anna", "Zoe"]);
  });

  it("validates company/contact payloads", async () => {
    apiError(
      await request(app.getHttpServer())
        .post("/api/v1/companies")
        .set("Cookie", cookie)
        .send({ code: "", name: "Test", email: "bad" })
        .expect(400),
      "VALIDATION_ERROR",
    );
    apiError(
      await request(app.getHttpServer())
        .post(`/api/v1/companies/${missingId}/contacts`)
        .set("Cookie", cookie)
        .send({ name: "" })
        .expect(400),
      "VALIDATION_ERROR",
    );
  });

  it.each([
    ["get", "/catalog"],
    ["get", "/room-classes"],
    ["patch", `/room-classes/${missingId}`],
    ["get", "/pricing/quote"],
    ["post", "/companies"],
    ["post", `/companies/${missingId}/contacts`],
  ] as const)("requires authentication for %s %s", async (method, path) => {
    apiError(
      await request(app.getHttpServer())[method](`/api/v1${path}`).expect(401),
      "UNAUTHENTICATED",
    );
  });

  it("documents all new operations and request/response schemas in Swagger", async () => {
    const result = await request(app.getHttpServer())
      .get("/api/docs-json")
      .expect(200);
    for (const [path, method] of [
      ["/catalog", "get"],
      ["/room-classes", "get"],
      ["/room-classes/{id}", "patch"],
      ["/pricing/quote", "get"],
      ["/companies", "post"],
      ["/companies/{id}/contacts", "post"],
    ] as const) {
      const operation = result.body.paths[`/api/v1${path}`][method];
      expect(operation.security).toBeDefined();
      expect(operation.responses["401"]).toBeDefined();
      expect(
        operation.responses[method === "post" ? "201" : "200"].content[
          "application/json"
        ].schema,
      ).toBeDefined();
    }
  });
});

describe("BE-18 room visibility", () => {
  it("seeds only the four unsold rooms hidden and still returns all rooms", async () => {
    const catalog = CatalogResponse.parse(
      (await get("/catalog").expect(200)).body,
    );
    expect(
      catalog.rooms.filter((room) => room.hidden).map((room) => room.number),
    ).toEqual(["801", "802", "9000", "9001"]);
    expect(catalog.rooms).toHaveLength(44);
  });
  it("allows admin and front desk, validates strictly, rejects unauthenticated and unknown rooms", async () => {
    const room = await db.room.findUniqueOrThrow({ where: { number: "801" } });
    const path = `/api/v1/rooms/${room.id}/visibility`;
    const staff = await app
      .get(AuthService)
      .login({ username: "hoa", password: seedPassword() });
    try {
      await request(app.getHttpServer())
        .patch(path)
        .send({ hidden: false })
        .expect(401);
      for (const body of [
        {},
        { hidden: "true" },
        { hidden: true, number: "bad" },
      ])
        await request(app.getHttpServer())
          .patch(path)
          .set("Cookie", cookie)
          .send(body)
          .expect(400);
      await request(app.getHttpServer())
        .patch(`/api/v1/rooms/${missingId}/visibility`)
        .set("Cookie", cookie)
        .send({ hidden: false })
        .expect(404);
      for (const auth of [cookie, `tpn_session=${staff.token}`]) {
        const result = await request(app.getHttpServer())
          .patch(path)
          .set("Cookie", auth)
          .send({ hidden: false })
          .expect(200);
        expect(result.body).toMatchObject({
          id: room.id,
          hidden: false,
          roomClassCode: expect.any(String),
        });
        expect(
          CatalogResponse.parse((await get("/catalog")).body).rooms.find(
            (r) => r.id === room.id,
          )!.hidden,
        ).toBe(false);
        await request(app.getHttpServer())
          .patch(path)
          .set("Cookie", auth)
          .send({ hidden: true })
          .expect(200);
      }
    } finally {
      await db.room.update({
        where: { id: room.id },
        data: { hidden: room.hidden },
      });
    }
  });
});
