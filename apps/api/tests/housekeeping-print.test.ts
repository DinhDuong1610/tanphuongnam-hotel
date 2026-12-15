import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HousekeepingBoardResponse } from "@tpn/contracts";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { createDatabase } from "../src/database";
import { seedPassword } from "../prisma/seed";
import { serializeHotelDate } from "../src/common/serialize";
import { hotelWindow } from "../src/board/board.helpers";

const db = createDatabase(process.env.TEST_DATABASE_URL!);
const prefix = `BE08-${randomUUID().slice(0, 8)}`;
const xss = '<script>alert("x")</script>&';
let app: INestApplication,
  cookie: string,
  user: string,
  classId: string,
  price: string,
  method: string;
const rooms: string[] = [];
let reservation: string,
  rid: string,
  bill: string,
  deposit: string,
  voucher: string;
const http = () => request(app.getHttpServer());
const get = (path: string) =>
  http().get(`/api/v1/${path}`).set("Cookie", cookie);
const post = (path: string, body: object = {}) =>
  http().post(`/api/v1/${path}`).set("Cookie", cookie).send(body);
async function sample(name: string, html: string) {
  if (!process.env.BE08_SAMPLE_DIR) return;
  await mkdir(process.env.BE08_SAMPLE_DIR, { recursive: true });
  await writeFile(
    join(process.env.BE08_SAMPLE_DIR, `${name}.html`),
    html,
    "utf8",
  );
}
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  cookie = `tpn_session=${(await app.get(AuthService).login({ username: "admin", password: seedPassword() })).token}`;
  user = (await db.user.findUniqueOrThrow({ where: { username: "admin" } })).id;
  app.get(ConfigService).set("HOTEL_NAME", `KHÁCH SẠN ${xss}`);
  classId = (
    await db.roomClass.create({
      data: { code: prefix, name: "Hạng thử", rackRateVnd: 1150000n },
    })
  ).id;
  price = (await db.priceType.findUniqueOrThrow({ where: { code: "CB" } })).id;
  method = (
    await db.paymentMethod.findFirstOrThrow({ where: { isDebt: false } })
  ).id;
  for (let i = 0; i < 6; i++)
    rooms.push(
      (
        await db.room.create({
          data: {
            number: `${prefix}-${i}`,
            floor: 988,
            roomClassId: classId,
            hkStatus: [
              "DIRTY",
              "CLEANING",
              "LOCKED",
              "REPAIR",
              "OUT_OF_ORDER",
              "CLEAN",
            ][i] as "DIRTY",
          },
        })
      ).id,
    );
  reservation = (
    await db.reservation.create({
      data: {
        code: prefix,
        kind: "GROUP",
        groupName: xss,
        bookerName: xss,
        paymentMethodId: method,
        currencyCode: "USD",
        exchangeRate: 25000n,
      },
    })
  ).id;
  const today = hotelWindow(serializeHotelDate(new Date()), 1);
  rid = (
    await db.reservationRoom.create({
      data: {
        reservationId: reservation,
        roomClassId: classId,
        priceTypeId: price,
        roomId: rooms[0],
        arrivalAt: today.start,
        departureAt: new Date(today.end.getTime() + 86400000),
        status: "IN_HOUSE",
      },
    })
  ).id;
  const guest = await db.guest.create({
    data: {
      fullName: xss,
      dob: new Date("1990-05-15"),
      gender: "FEMALE",
      idNumber: "DEMO-ONLY",
      idType: "PASSPORT",
      nationalityIso3: "VNM",
      addressLine: xss,
      ward: "Phường mẫu",
      province: "Tỉnh mẫu",
      visaType: "DL",
      visaNumber: "VISA-DEMO",
      entryDate: new Date("2026-12-01"),
      entryPort: "Tân Sơn Nhất",
      entryPurpose: xss,
      note: prefix,
    },
  });
  await db.reservationGuest.create({
    data: { reservationRoomId: rid, guestId: guest.id, isRepresentative: true },
  });
  bill = (
    await db.invoice.create({
      data: {
        code: prefix,
        reservationId: reservation,
        cashierId: user,
        customerName: xss,
        paidAt: new Date("2026-12-13T17:01:00Z"),
        invoiceLineInvoiceIdRecords: {
          create: [
            { reservationRoomId: rid, description: xss, amountVnd: 600000n },
            {
              reservationRoomId: rid,
              description: "Đêm 2",
              amountVnd: 600000n,
            },
          ],
        },
        invoicePaymentInvoiceIdRecords: {
          create: {
            amount: 1200000n,
            amountVnd: 1200000n,
            currencyCode: "VND",
            paymentMethodId: method,
          },
        },
      },
    })
  ).id;
  deposit = (
    await db.deposit.create({
      data: {
        code: prefix,
        reservationId: reservation,
        cashierId: user,
        paymentMethodId: method,
        currencyCode: "USD",
        amountUsd: "48.00",
        exchangeRate: 25000n,
        note: xss,
      },
    })
  ).id;
  voucher = (
    await db.paymentVoucher.create({
      data: {
        code: prefix,
        receiver: xss,
        address: xss,
        accountingDate: new Date("2026-12-14"),
        amount: 1150000n,
        note: xss,
        createdBy: user,
        paymentMethodId: method,
        reasonId: (await db.voucherReason.findFirstOrThrow()).id,
      },
    })
  ).id;
});
afterAll(async () => {
  try {
    if (!reservation) return;
    expect(new URL(process.env.TEST_DATABASE_URL!).pathname).toBe("/tpn_test");
    expect(
      new URL(process.env.TEST_DATABASE_URL!).searchParams.get("schema"),
    ).toMatch(/^t_\d+_[a-f0-9]+$/);
    // Financial delete guards are intentional; TRUNCATE is confined to the isolated test schema.
    await db.$executeRaw`TRUNCATE invoice, deposit, payment_voucher CASCADE`;
    await db.reservationGuest.deleteMany({
      where: { reservationRoom: { reservationId: reservation } },
    });
    await db.guest.deleteMany({ where: { note: prefix } });
    await db.reservationRoom.deleteMany({
      where: { reservationId: reservation },
    });
    await db.reservation.deleteMany({ where: { code: prefix } });
    await db.room.deleteMany({ where: { roomClassId: classId } });
    await db.roomClass.deleteMany({ where: { code: prefix } });
  } finally {
    await app?.close();
    await db.$disconnect();
  }
});

describe("housekeeping and print HTTP + PostgreSQL", () => {
  it("protects routes and documents HTML plus housekeeping schemas", async () => {
    for (const path of [
      "housekeeping/board",
      `invoices/${bill}/print`,
      `deposits/${deposit}/print`,
      `payment-vouchers/${voucher}/print`,
      `reservation-rooms/${rid}/registration-card`,
    ])
      await http().get(`/api/v1/${path}`).expect(401);
    const { body } = await http().get("/api/docs-json").expect(200);
    expect(
      body.paths["/api/v1/invoices/{id}/print"].get.responses["200"].content[
        "text/html"
      ].schema.type,
    ).toBe("string");
    for (const path of [
      "/housekeeping/board",
      "/rooms/{id}/hk-status",
      "/rooms/hk-status",
      "/floors/{floor}/clean",
    ])
      expect(body.paths[`/api/v1${path}`]).toBeDefined();
  });
  it("derives occupancy and guest from hotel-day segments, filters by floor/status", async () => {
    const result = HousekeepingBoardResponse.parse(
      (await get("housekeeping/board?floor=988").expect(200)).body,
    );
    expect(result.rooms).toHaveLength(6);
    expect(result.rooms.find((r) => r.roomId === rooms[0])).toMatchObject({
      occupancy: "IN_HOUSE",
      guestName: xss,
      hkUpdatedAt: null,
      hkUpdatedBy: null,
    });
    expect(result.rooms.find((r) => r.roomId === rooms[1])?.occupancy).toBe(
      "VACANT",
    );
    expect(
      (await get("housekeeping/board?floor=988&status=LOCKED").expect(200)).body
        .rooms,
    ).toHaveLength(1);
  });
  it("derives departure and arrival; current guest wins over a later arrival", async () => {
    const window = hotelWindow(serializeHotelDate(new Date()), 1);
    const departure = new Date(window.start.getTime() + 12 * 3600000);
    await db.reservationRoom.update({
      where: { id: rid },
      data: {
        arrivalAt: new Date(window.start.getTime() - 86400000),
        departureAt: departure,
      },
    });
    const later = await db.reservationRoom.create({
      data: {
        reservationId: reservation,
        roomClassId: classId,
        priceTypeId: price,
        roomId: rooms[0],
        arrivalAt: new Date(departure.getTime() + 7200000),
        departureAt: new Date(window.end.getTime() + 86400000),
        status: "CONFIRMED",
      },
    });
    expect(
      (await get("housekeeping/board?floor=988")).body.rooms[0].occupancy,
    ).toBe("DEPARTURE");
    await db.reservationRoom.update({
      where: { id: rid },
      data: { status: "CHECKED_OUT" },
    });
    expect(
      (await get("housekeeping/board?floor=988")).body.rooms[0].occupancy,
    ).toBe("ARRIVAL");
    await db.reservationRoom.delete({ where: { id: later.id } });
    await db.reservationRoom.update({
      where: { id: rid },
      data: {
        status: "IN_HOUSE",
        departureAt: new Date(window.end.getTime() + 86400000),
      },
    });
  });
  it("records actor/time and note on single and bulk updates", async () => {
    await post(`rooms/${rooms[0]}/hk-status`, {
      status: "CLEANING",
      note: "Dọn hàng ngày",
    }).expect(200);
    const room = (await get("housekeeping/board?floor=988")).body.rooms[0];
    expect(room).toMatchObject({ hkStatus: "CLEANING", note: "Dọn hàng ngày" });
    expect(room.hkUpdatedBy).toBeTruthy();
    expect(room.hkUpdatedAt).toMatch(/\+07:00$/);
    await post("rooms/hk-status", {
      roomIds: [rooms[0], rooms[1]],
      status: "DIRTY",
    }).expect(200);
  });
  it.each(["LOCKED", "OUT_OF_ORDER", "REPAIR"])(
    "rejects %s atomically and lists conflicting bookings",
    async (status) => {
      const response = await post("rooms/hk-status", {
        roomIds: [rooms[0], rooms[1]],
        status,
      }).expect(409);
      expect(response.body.details.reservations[0].reservation.code).toBe(
        prefix,
      );
      expect(
        (await db.room.findUniqueOrThrow({ where: { id: rooms[1] } })).hkStatus,
      ).toBe("DIRTY");
    },
  );
  it("blocks future reservations, allows cancelled/no-show/past bookings", async () => {
    await db.reservationRoom.update({
      where: { id: rid },
      data: {
        status: "CONFIRMED",
        arrivalAt: new Date("2090-01-01"),
        departureAt: new Date("2090-01-02"),
      },
    });
    await post(`rooms/${rooms[0]}/hk-status`, { status: "LOCKED" }).expect(409);
    for (const status of ["CANCELLED", "NO_SHOW", "CHECKED_OUT"] as const) {
      await db.reservationRoom.update({ where: { id: rid }, data: { status } });
      await post(`rooms/${rooms[0]}/hk-status`, { status: "LOCKED" }).expect(
        200,
      );
    }
    await db.reservationRoom.update({
      where: { id: rid },
      data: {
        status: "CONFIRMED",
        arrivalAt: new Date("2000-01-01"),
        departureAt: new Date("2000-01-02"),
      },
    });
    await post(`rooms/${rooms[0]}/hk-status`, { status: "REPAIR" }).expect(200);
    await post(`rooms/${rooms[0]}/hk-status`, { status: "DIRTY" }).expect(200);
  });
  it("rolls back unknown rooms and rejects malformed payloads", async () => {
    await post("rooms/hk-status", {
      roomIds: [rooms[1], randomUUID()],
      status: "CLEAN",
    }).expect(404);
    expect(
      (await db.room.findUniqueOrThrow({ where: { id: rooms[1] } })).hkStatus,
    ).toBe("DIRTY");
    for (const body of [
      { roomIds: [], status: "CLEAN" },
      { roomIds: [rooms[1], rooms[1]], status: "CLEAN" },
      { roomIds: [rooms[1]], status: "OCCUPIED" },
    ])
      await post("rooms/hk-status", body).expect(400);
    await post(`rooms/${rooms[1]}/hk-status`, {
      status: "CLEAN",
      note: "x".repeat(2001),
    }).expect(400);
    await get("housekeeping/board?floor=abc").expect(400);
  });
  it("cleans only DIRTY/CLEANING rooms on floor, retains locked/repair/out of order", async () => {
    await post(`rooms/${rooms[1]}/hk-status`, { status: "CLEANING" }).expect(
      200,
    );
    const response = await post("floors/988/clean").expect(200);
    expect(response.body.count).toBe(2);
    expect(response.body.roomIds.sort()).toEqual(rooms.slice(0, 2).sort());
    expect((await post("floors/988/clean").expect(200)).body.count).toBe(0);
    expect(
      (
        await db.room.findMany({ where: { id: { in: rooms.slice(2, 5) } } })
      ).every((r) => ["LOCKED", "REPAIR", "OUT_OF_ORDER"].includes(r.hkStatus)),
    ).toBe(true);
    await post("floors/987/clean").expect(404);
  });
  it("returns all four A4 HTML documents, escapes all text and preserves F12 fields", async () => {
    for (const [name, path] of [
      ["invoice", `invoices/${bill}/print`],
      ["deposit", `deposits/${deposit}/print`],
      ["payment-voucher", `payment-vouchers/${voucher}/print`],
      ["registration-card", `reservation-rooms/${rid}/registration-card`],
    ]) {
      const response = await get(path!).expect(200);
      expect(response.headers["content-security-policy"]).toContain(
        "script-src 'none'",
      );
      expect(response.headers["content-security-policy"]).toContain(
        "frame-ancestors 'self' http://localhost:3000",
      );
      expect(response.headers["x-frame-options"]).toBeUndefined();
      expect(response.headers["content-type"]).toContain(
        "text/html; charset=utf-8",
      );
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.text).toContain("@page{size:A4");
      expect(response.text).toContain("@media print");
      expect(response.text).not.toContain("<script>");
      expect(response.text).toContain("&lt;script&gt;");
      expect(response.text).not.toMatch(/(?:src|href)=["']https?:/);
      await sample(name!, response.text);
    }
    const registration = (
      await get(`reservation-rooms/${rid}/registration-card`)
    ).text;
    for (const text of [
      "15/05/1990",
      "DEMO-ONLY",
      "VISA-DEMO",
      "Tân Sơn Nhất",
      "Phường mẫu",
      "Tỉnh mẫu",
      "Ngày đi thực tế",
    ])
      expect(registration).toContain(text);
    expect((await get(`payment-vouchers/${voucher}/print`)).text).toContain(
      "1.150.000 ₫",
    );
    expect((await get(`deposits/${deposit}/print`)).text).toContain("$48.00");
    expect((await get(`invoices/${bill}/print`)).text).toContain(
      "14/12/2026 00:01",
    );
  });
  it("honors hidePrice, groups equal prices, converts USD and permits explicit false", async () => {
    const grouped = (
      await get(`invoices/${bill}/print?groupByPrice&currency=BOTH`).expect(200)
    ).text;
    expect(grouped).toContain("600.000 ₫ / $24.00");
    expect(grouped).toContain("<td>Tiền phòng</td><td>2</td>");
    const hidden = (
      await get(`invoices/${bill}/print?hidePrice=true`).expect(200)
    ).text;
    expect(hidden).not.toContain("₫");
    expect(hidden).not.toContain("Thành tiền");
    expect(
      (
        await get(`invoices/${bill}/print?hidePrice=false&currency=USD`).expect(
          200,
        )
      ).text,
    ).toContain("$48.00");
    await get(`invoices/${bill}/print?hidePrice=yes`).expect(400);
    await get(`invoices/${bill}/print?currency=EUR`).expect(400);
  });
  it("combines active invoices within one group and excludes cancelled bills", async () => {
    for (const [code, status, amount] of [
      [`${prefix}-2`, "PAID", 50000n],
      [`${prefix}-cancel`, "CANCELLED", 999999n],
    ] as const)
      await db.invoice.create({
        data: {
          code,
          status,
          reservationId: reservation,
          cashierId: user,
          invoiceLineInvoiceIdRecords: {
            create: {
              reservationRoomId: rid,
              description: code,
              amountVnd: amount,
            },
          },
        },
      });
    const combined = (
      await get(`invoices/${bill}/print?combined&groupByPrice`).expect(200)
    ).text;
    expect(combined).toContain("HÓA ĐƠN TỔNG HỢP ĐOÀN");
    expect(combined).toContain(`${prefix}-2`);
    expect(combined).not.toContain(`${prefix}-cancel`);
    expect(combined).toContain("1.250.000 ₫");
    expect(
      (await get(`invoices/${bill}/print?combined=false`)).text,
    ).not.toContain(`${prefix}-2`);
    await db.reservation.update({
      where: { id: reservation },
      data: { kind: "INDIVIDUAL" },
    });
    await get(`invoices/${bill}/print?combined=true`).expect(422);
    await db.reservation.update({
      where: { id: reservation },
      data: { kind: "GROUP" },
    });
  });
  it("returns 400 for bad IDs and 404 for absent documents", async () => {
    for (const path of ["invoices", "deposits", "payment-vouchers"]) {
      await get(`${path}/bad/print`).expect(400);
      await get(`${path}/${randomUUID()}/print`).expect(404);
    }
    await get(`reservation-rooms/${randomUUID()}/registration-card`).expect(
      404,
    );
  });
});
