import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Test } from "@nestjs/testing";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  Reservation,
  ReservationRoom,
  ApiError,
  StayListResponse,
} from "@tpn/contracts";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { PrismaClient } from "@prisma/client";
import { databaseAdapter } from "../src/database";
import { seedPassword } from "../prisma/seed";
import { deriveBoardStatus } from "../src/board/board.helpers";
import { environmentSchema } from "../src/config";

const db = new PrismaClient({
  adapter: databaseAdapter(process.env.TEST_DATABASE_URL!),
  log: [{ emit: "event", level: "query" }],
});
let queryCount = 0;
db.$on("query", () => {
  queryCount++;
});
const prefix = `BE06-${randomUUID().slice(0, 8)}`;
let app: INestApplication,
  cookie: string,
  userId: string,
  paymentMethodId: string,
  debtMethodId: string,
  priceTypeId: string;
const classes: Awaited<ReturnType<typeof db.roomClass.findMany>> = [];
const rooms: Awaited<ReturnType<typeof db.room.findMany>> = [];
let sequences: Awaited<ReturnType<typeof db.codeSequence.findMany>>;
let nextDay = 1;
const guest = (extra: object = {}) => ({
  guest: {
    fullName: prefix,
    nationalityIso3: "VNM",
    gender: "MALE",
    dob: "1990-01-01",
    idType: "CCCD",
    idNumber: "test-only",
    addressLine: "Test",
    ward: "Test",
    province: "Test",
    ...extra,
  },
  isRepresentative: true,
});
const http = () => request(app.getHttpServer());
const post = (path: string, body: object = {}) =>
  http().post(`/api/v1/${path}`).set("Cookie", cookie).send(body);
const patch = (id: string, body: object) =>
  http()
    .patch(`/api/v1/reservation-rooms/${id}`)
    .set("Cookie", cookie)
    .send(body);
const action = (id: string, name: string) =>
  post(`reservation-rooms/${id}/${name}`);
async function create(extra: object = {}, header: object = {}) {
  const day = nextDay++;
  const start = new Date(Date.UTC(2041, 0, day));
  const end = new Date(Date.UTC(2041, 0, day + 3));
  const response = await post("reservations/individual", {
    bookerName: prefix,
    paymentMethodId,
    confirmed: true,
    room: {
      roomClassId: classes[0]!.id,
      roomId: rooms[0]!.id,
      priceTypeId,
      arrivalAt: `${start.toISOString().slice(0, 10)}T14:00:00+07:00`,
      departureAt: `${end.toISOString().slice(0, 10)}T12:00:00+07:00`,
      guests: [guest()],
      ...extra,
    },
    ...header,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return Reservation.parse(response.body);
}
async function cancel(id: string) {
  await post(`reservations/${id}/cancel`);
}
async function revert(id: string) {
  await action(id, "revert-check-in");
}
beforeAll(async () => {
  expect(
    (
      await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`
    )[0]?.name,
  ).toBe("tpn_test");
  sequences = await db.codeSequence.findMany();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  cookie = `tpn_session=${(await app.get(AuthService).login({ username: "admin", password: seedPassword() })).token}`;
  userId = (await db.user.findUniqueOrThrow({ where: { username: "admin" } }))
    .id;
  paymentMethodId = (
    await db.paymentMethod.findFirstOrThrow({ where: { isDebt: false } })
  ).id;
  debtMethodId = (
    await db.paymentMethod.findFirstOrThrow({ where: { isDebt: true } })
  ).id;
  priceTypeId = (
    await db.priceType.findUniqueOrThrow({ where: { code: "CB" } })
  ).id;
  app.get(ConfigService).set("ALLOW_CHECKOUT_WITH_DEBT", false);
  for (let i = 0; i < 2; i++) {
    const cls = await db.roomClass.create({
      data: {
        code: `${prefix}-${i}`,
        name: prefix,
        rackRateVnd: 100000n,
        rackRateUsd: "4.00",
      },
    });
    classes.push(cls);
    for (let j = 0; j < 3; j++)
      rooms.push(
        await db.room.create({
          data: {
            roomClassId: cls.id,
            number: `${prefix}-${i}-${j}`,
            floor: 1,
          },
        }),
      );
  }
});
afterAll(async () => {
  try {
    const reservations = await db.reservation.findMany({
      where: { bookerName: prefix },
      select: { id: true },
    });
    const ids = reservations.map((r) => r.id);
    // Test-only reset, matching database.test.ts. Financial DELETE triggers must
    // remain enabled; never use this cleanup against a dev/production database.
    expect(new URL(process.env.TEST_DATABASE_URL!).pathname).toBe("/tpn_test");
    expect(
      (
        await db.$queryRaw<
          { name: string }[]
        >`SELECT current_database() AS name`
      )[0]?.name,
    ).toBe("tpn_test");
    await db.$executeRaw`TRUNCATE invoice, deposit CASCADE`;
    const where = { reservationRoom: { reservationId: { in: ids } } };
    await db.roomMove.deleteMany({ where });
    await db.reservationGuest.deleteMany({ where });
    await db.roomNight.deleteMany({ where });
    await db.reservationRoom.deleteMany({
      where: { reservationId: { in: ids } },
    });
    await db.reservation.deleteMany({ where: { id: { in: ids } } });
    await db.guest.deleteMany({ where: { fullName: prefix } });
    await db.room.deleteMany({ where: { id: { in: rooms.map((r) => r.id) } } });
    await db.roomClass.deleteMany({
      where: { id: { in: classes.map((r) => r.id) } },
    });
    for (const seq of sequences)
      await db.codeSequence.update({
        where: { prefix: seq.prefix },
        data: { nextValue: seq.nextValue },
      });
  } finally {
    await app?.close();
    await db.$disconnect();
  }
});

beforeEach(() => {
  app.get(ConfigService).set("RESIDENCE_REQUIRED_ON_CHECKIN", false);
});

describe("stay mutations over HTTP and PostgreSQL", () => {
  it("documents routes, validates requests and requires authentication", async () => {
    await http()
      .post(`/api/v1/reservation-rooms/${randomUUID()}/check-in`)
      .expect(401);
    const { body } = await http().get("/api/docs-json").expect(200);
    for (const path of [
      "/check-ins",
      "/check-outs",
      "/restore-check-ins",
      "/reservation-rooms/{rid}/check-in",
      "/reservation-rooms/{rid}/check-out",
      "/reservation-rooms/{rid}/restore-check-in",
      "/reservation-rooms/{rid}/revert-check-in",
      "/reservation-rooms/{rid}/revert-check-out",
      "/reservation-rooms/{rid}/move",
    ])
      expect(
        body.paths[`/api/v1${path}`]?.post?.responses[200],
        path,
      ).toBeDefined();
    expect((await post("check-ins", {})).status).toBe(400);
    expect(
      (
        await post("check-ins", {
          reservationRoomIds: [],
          reservationId: randomUUID(),
        })
      ).status,
    ).toBe(400);
    expect((await action(randomUUID(), "check-in")).status).toBe(404);
    expect(
      environmentSchema.shape.ALLOW_CHECKOUT_WITH_DEBT.parse("false"),
    ).toBe(false);
    expect(environmentSchema.shape.ALLOW_CHECKOUT_WITH_DEBT.parse("true")).toBe(
      true,
    );
  });
  it("requires CONFIRMED, assignment and a representative with a non-empty full name", async () => {
    for (const [extra, header, field] of [
      [{}, { confirmed: false }, null],
      [{ roomId: null }, {}, "roomId"],
      [{ guests: [] }, {}, "guests"],
      [{ guests: [{ ...guest(), isRepresentative: false }] }, {}, "guests"],
      [{ guests: [guest({ fullName: "   " })] }, {}, "fullName"],
    ] as const) {
      const reservation = await create(extra, header);
      const response = await action(reservation.rooms[0]!.id, "check-in");
      expect(response.status).toBe(422);
      const error = ApiError.parse(response.body);
      expect(error.code).toBe("BUSINESS_RULE");
      if (field) expect(JSON.stringify(error.details)).toContain(field);
      expect(JSON.stringify(error.details)).not.toContain("test-only");
      expect(
        (
          await db.reservationRoom.findUniqueOrThrow({
            where: { id: reservation.rooms[0]!.id },
          })
        ).checkedInAt,
      ).toBeNull();
      await cancel(reservation.id);
    }
  });
  it("allows name-only guests for direct, batch and immediate check-in by default", async () => {
    for (const mode of ["direct", "batch", "immediate"]) {
      const reservation = await create(
        { guests: [{ guest: { fullName: prefix }, isRepresentative: true }] },
        mode === "immediate" ? { checkInNow: true } : {},
      );
      const rid = reservation.rooms[0]!.id;
      if (mode === "direct") await action(rid, "check-in").expect(200);
      if (mode === "batch")
        await post("check-ins", { reservationRoomIds: [rid] }).expect(200);
      expect(
        (await db.reservationRoom.findUniqueOrThrow({ where: { id: rid } }))
          .status,
      ).toBe("IN_HOUSE");
      await revert(rid);
      await cancel(reservation.id);
    }
  });
  it("restores F12 field errors without exposing ID values when enabled", async () => {
    app.get(ConfigService).set("RESIDENCE_REQUIRED_ON_CHECKIN", true);
    for (const [extra, header, field] of [
      [{ guests: [guest({ idNumber: null })] }, {}, "idNumber"],
      [{ guests: [guest({ dob: null, ward: null })] }, {}, "dob"],
      [
        { guests: [guest({ nationalityIso3: "USA", idType: "PASSPORT" })] },
        {},
        "visaNumber",
      ],
    ] as const) {
      const reservation = await create(extra, header);
      const response = await action(
        reservation.rooms[0]!.id,
        "check-in",
      ).expect(422);
      const error = ApiError.parse(response.body);
      expect(error.code).toBe("BUSINESS_RULE");
      expect(error.details).toMatchObject({
        fields: expect.arrayContaining([
          expect.objectContaining({ path: ["guests", 0, "guest", field] }),
        ]),
      });
      expect(JSON.stringify(error.details)).not.toContain("test-only");
      expect(
        (
          await db.reservationRoom.findUniqueOrThrow({
            where: { id: reservation.rooms[0]!.id },
          })
        ).checkedInAt,
      ).toBeNull();
      await cancel(reservation.id);
    }
  });
  it("check-in now uses the same document validation and transaction rollback", async () => {
    app.get(ConfigService).set("RESIDENCE_REQUIRED_ON_CHECKIN", true);
    const response = await post("reservations/individual", {
      bookerName: prefix,
      paymentMethodId,
      checkInNow: true,
      room: {
        roomClassId: classes[0]!.id,
        roomId: rooms[0]!.id,
        priceTypeId,
        arrivalAt: "2042-01-01T14:00:00+07:00",
        departureAt: "2042-01-03T12:00:00+07:00",
        guests: [guest({ idNumber: null })],
      },
    });
    expect(response.status).toBe(422);
    expect(
      await db.reservationRoom.count({
        where: {
          arrivalAt: new Date("2042-01-01T14:00:00+07:00"),
          roomId: rooms[0]!.id,
        },
      }),
    ).toBe(0);
  });
  it("checks in, blocks debt, checks out when configured, and restores only the same hotel day", async () => {
    const r = await create();
    const rid = r.rooms[0]!.id;
    const entered = ReservationRoom.parse(
      (await action(rid, "check-in").expect(200)).body,
    );
    expect(entered.status).toBe("IN_HOUSE");
    expect(entered.checkedInAt).toBeTruthy();
    expect(
      (await db.room.findUniqueOrThrow({ where: { id: rooms[0]!.id } }))
        .hkStatus,
    ).toBe("DIRTY");
    expect((await action(rid, "check-in")).status).toBe(422);
    const denied = await action(rid, "check-out");
    expect(denied.status).toBe(422);
    expect(denied.body.details.remainingVnd).toBe(300000);
    app.get(ConfigService).set("ALLOW_CHECKOUT_WITH_DEBT", true);
    const out = ReservationRoom.parse(
      (await action(rid, "check-out").expect(200)).body,
    );
    app.get(ConfigService).set("ALLOW_CHECKOUT_WITH_DEBT", false);
    expect(out.status).toBe("CHECKED_OUT");
    expect(out.checkedOutAt).toBeTruthy();
    expect(
      (await db.room.findUniqueOrThrow({ where: { id: rooms[0]!.id } }))
        .hkStatus,
    ).toBe("DIRTY");
    const restored = ReservationRoom.parse(
      (await action(rid, "restore-check-in").expect(200)).body,
    );
    expect(restored.checkedInAt).toBe(entered.checkedInAt);
    expect(restored.checkedOutAt).toBeNull();
    await db.reservationRoom.update({
      where: { id: rid },
      data: {
        status: "CHECKED_OUT",
        checkedOutAt: new Date(Date.now() - 86400000),
      },
    });
    expect((await action(rid, "restore-check-in")).status).toBe(422);
    await db.reservationRoom.update({
      where: { id: rid },
      data: { status: "IN_HOUSE" },
    });
    await revert(rid);
    await cancel(r.id);
  });
  it("permits configured debt payment methods and company-paid stays", async () => {
    for (const header of [
      { paymentMethodId: debtMethodId },
      { companyPaysRoom: true },
    ]) {
      const r = await create({}, header);
      const rid = r.rooms[0]!.id;
      await action(rid, "check-in").expect(200);
      await action(rid, "check-out").expect(200);
      await action(rid, "revert-check-out").expect(200);
      await revert(rid);
      await cancel(r.id);
    }
  });
  it("blocks occupied inventory even when planned stay dates do not overlap", async () => {
    const a = await create();
    const aid = a.rooms[0]!.id;
    await action(aid, "check-in").expect(200);
    const b = await create({
      arrivalAt: "2043-01-01T14:00:00+07:00",
      departureAt: "2043-01-03T12:00:00+07:00",
    });
    expect((await action(b.rooms[0]!.id, "check-in")).status).toBe(409);
    await revert(aid);
    await cancel(a.id);
    await cancel(b.id);
  });
  it("uses net refundable deposits and settled invoice lines without counting applied credit twice", async () => {
    const r = await create();
    const rid = r.rooms[0]!.id;
    const deposit = await db.deposit.create({
      data: {
        code: `${prefix}-D`,
        reservationId: r.id,
        reservationRoomId: rid,
        amount: 200000n,
        refundAmount: 100000n,
        currencyCode: "VND",
        paymentMethodId,
        cashierId: userId,
      },
    });
    const invoice = await db.invoice.create({
      data: { code: `${prefix}-I`, reservationId: r.id, cashierId: userId },
    });
    await db.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        reservationRoomId: rid,
        description: "Test settlement",
        amountVnd: 100000n,
      },
    });
    await db.invoiceDeposit.create({
      data: {
        invoiceId: invoice.id,
        depositId: deposit.id,
        appliedVnd: 50000n,
      },
    });
    const state = Reservation.parse(
      (
        await http()
          .get(`/api/v1/reservations/${r.id}`)
          .set("Cookie", cookie)
          .expect(200)
      ).body,
    ).rooms[0]!;
    expect(state).toMatchObject({
      totalVnd: 300000,
      depositVnd: 50000,
      paidVnd: 100000,
      remainingVnd: 150000,
    });
    const list = await http()
      .get("/api/v1/stays")
      .set("Cookie", cookie)
      .query({
        mode: "arrivals",
        date: state.arrivalAt.slice(0, 10),
        reservationId: r.id,
      })
      .expect(200);
    expect(StayListResponse.parse(list.body).items[0]).toMatchObject({
      totalVnd: 300000,
      depositVnd: 50000,
      paidVnd: 100000,
      remainingVnd: 150000,
    });
    await action(rid, "check-in").expect(200);
    expect((await action(rid, "check-out")).status).toBe(422);
    await db.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        reservationRoomId: rid,
        description: "Final settlement",
        amountVnd: 150000n,
      },
    });
    await action(rid, "check-out").expect(200);
    await action(rid, "restore-check-in").expect(200);
    await revert(rid);
    await cancel(r.id);
  });
  it("exempts virtual rooms from residence fields while keeping the representative requirement", async () => {
    await db.room.update({
      where: { id: rooms[2]!.id },
      data: { isVirtual: true },
    });
    const r = await create({
      roomId: rooms[2]!.id,
      guests: [{ guest: { fullName: prefix }, isRepresentative: true }],
    });
    const rid = r.rooms[0]!.id;
    await action(rid, "check-in").expect(200);
    await revert(rid);
    await cancel(r.id);
    await db.room.update({
      where: { id: rooms[2]!.id },
      data: { isVirtual: false },
    });
  });
  it("rejects planned target overlap through the DB exclusion constraint and rolls back move history", async () => {
    const r = await create();
    const rid = r.rooms[0]!.id;
    const other = await create({
      roomId: rooms[1]!.id,
      arrivalAt: r.rooms[0]!.arrivalAt,
      departureAt: r.rooms[0]!.departureAt,
    });
    const response = await post(`reservation-rooms/${rid}/move`, {
      roomId: rooms[1]!.id,
      reason: "Test overlap",
    });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe("ROOM_OVERLAP");
    expect(await db.roomMove.count({ where: { reservationRoomId: rid } })).toBe(
      0,
    );
    expect(
      (await db.reservationRoom.findUniqueOrThrow({ where: { id: rid } }))
        .roomId,
    ).toBe(rooms[0]!.id);
    await cancel(r.id);
    await cancel(other.id);
  });
  it("records room moves, keeps every nightly snapshot, checks target class/HK/occupancy", async () => {
    const a = await create();
    const rid = a.rooms[0]!.id;
    await action(rid, "check-in").expect(200);
    const b = await create({ roomId: rooms[1]!.id });
    await action(b.rooms[0]!.id, "check-in").expect(200);
    const move = (roomId: string, extra: object = {}) =>
      post(`reservation-rooms/${rid}/move`, {
        roomId,
        reason: "Guest request",
        ...extra,
      });
    expect((await move(rooms[1]!.id)).status).toBe(409);
    expect((await move(rooms[3]!.id)).status).toBe(422);
    await db.room.update({
      where: { id: rooms[2]!.id },
      data: { hkStatus: "LOCKED" },
    });
    expect((await move(rooms[2]!.id)).status).toBe(422);
    await db.room.update({
      where: { id: rooms[2]!.id },
      data: { hkStatus: "CLEAN" },
    });
    const moved = ReservationRoom.parse(
      (await move(rooms[3]!.id, { allowDifferentClass: true }).expect(200))
        .body,
    );
    expect(moved.roomId).toBe(rooms[3]!.id);
    expect(moved.roomClassId).toBe(classes[1]!.id);
    expect(moved.roomNights).toEqual(a.rooms[0]!.roomNights);
    expect(
      (await db.room.findUniqueOrThrow({ where: { id: rooms[0]!.id } }))
        .hkStatus,
    ).toBe("DIRTY");
    const record = await db.roomMove.findFirstOrThrow({
      where: { reservationRoomId: rid },
    });
    expect(record).toMatchObject({
      fromRoomId: rooms[0]!.id,
      toRoomId: rooms[3]!.id,
      reason: "Guest request",
      createdBy: userId,
      keepPrice: true,
    });
    expect(record.movedAt).toBeInstanceOf(Date);
    await revert(rid);
    await revert(b.rooms[0]!.id);
    await cancel(a.id);
    await cancel(b.id);
  });
  it("updates only nights from X for manual and rack rates while in house", async () => {
    const r = await create();
    const original = r.rooms[0]!;
    const rid = original.id;
    await action(rid, "check-in").expect(200);
    const x = original.roomNights[1]!.stayDate;
    const repriced = ReservationRoom.parse(
      (
        await patch(rid, {
          priceFromDate: x,
          fixedPrice: true,
          priceVnd: 250001,
          priceUsd: "9.99",
        }).expect(200)
      ).body,
    );
    expect(repriced.roomNights[0]).toEqual(original.roomNights[0]);
    expect(
      repriced.roomNights.slice(1).map((n) => [n.id, n.priceVnd, n.source]),
    ).toEqual(
      original.roomNights.slice(1).map((n) => [n.id, 250001, "MANUAL"]),
    );
    const rack = ReservationRoom.parse(
      (await patch(rid, { priceFromDate: x, fixedPrice: false }).expect(200))
        .body,
    );
    expect(rack.roomNights[0]).toEqual(original.roomNights[0]);
    expect(rack.roomNights[1]!.priceVnd).toBe(100000);
    expect(
      (await patch(rid, { priceFromDate: "2040-01-01", priceVnd: 1 })).status,
    ).toBe(422);
    expect((await patch(rid, { priceFromDate: "2041-02-30" })).status).toBe(
      400,
    );
    expect(
      (await patch(rid, { priceFromDate: x, discountPercent: 10 })).status,
    ).toBe(422);
    await revert(rid);
    await cancel(r.id);
  });
  it("bulk check-in and checkout roll back every room on one invalid member", async () => {
    const response = await post("reservations/group", {
      bookerName: prefix,
      groupName: prefix,
      paymentMethodId,
      confirmed: true,
      arrivalAt: "2044-01-01T14:00:00+07:00",
      departureAt: "2044-01-04T12:00:00+07:00",
      lines: [{ roomClassId: classes[0]!.id, priceTypeId, quantity: 2 }],
    });
    expect(response.status).toBe(201);
    const r = Reservation.parse(response.body);
    for (let i = 0; i < 2; i++) {
      await post(`reservations/${r.id}/rooms/${r.rooms[i]!.id}/assign`, {
        roomId: rooms[i]!.id,
      }).expect(200);
    }
    await patch(r.rooms[0]!.id, { guests: [guest()] }).expect(200);
    expect((await post("check-ins", { reservationId: r.id })).status).toBe(422);
    expect(
      await db.reservationRoom.count({
        where: { reservationId: r.id, status: "IN_HOUSE" },
      }),
    ).toBe(0);
    await patch(r.rooms[1]!.id, { guests: [guest()] }).expect(200);
    const inside = await post("check-ins", {
      reservationRoomIds: r.rooms.map((room) => room.id),
    }).expect(200);
    expect(
      inside.body.items.every(
        (room: ReservationRoom) => room.status === "IN_HOUSE",
      ),
    ).toBe(true);
    expect(
      new Set(
        inside.body.items.map((room: ReservationRoom) => room.checkedInAt),
      ).size,
    ).toBe(1);
    // First room can checkout; the second room's debt must roll back that first mutation.
    const firstRid = [...r.rooms.map((room) => room.id)].sort()[0]!;
    await db.deposit.create({
      data: {
        code: `${prefix}-bulk-D`,
        reservationId: r.id,
        reservationRoomId: firstRid,
        amount: 300000n,
        currencyCode: "VND",
        paymentMethodId,
        cashierId: userId,
      },
    });
    expect((await post("check-outs", { reservationId: r.id })).status).toBe(
      422,
    );
    expect(
      await db.reservationRoom.count({
        where: { reservationId: r.id, status: "IN_HOUSE" },
      }),
    ).toBe(2);
    app.get(ConfigService).set("ALLOW_CHECKOUT_WITH_DEBT", true);
    await post("check-outs", { reservationId: r.id }).expect(200);
    app.get(ConfigService).set("ALLOW_CHECKOUT_WITH_DEBT", false);
    await post("restore-check-ins", { reservationId: r.id }).expect(200);
    for (const room of r.rooms) await revert(room.id);
    await cancel(r.id);
  });
  it("protects billed nights while allowing a price change after a previously billed night", async () => {
    const r = await create();
    const room = r.rooms[0]!;
    const invoice = await db.invoice.create({
      data: {
        code: `${prefix}-price-I`,
        reservationId: r.id,
        cashierId: userId,
      },
    });
    await db.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        reservationRoomId: room.id,
        roomNightId: room.roomNights[0]!.id,
        description: "Billed first night",
        amountVnd: 100000n,
      },
    });
    const response = await patch(room.id, {
      priceFromDate: room.roomNights[1]!.stayDate,
      fixedPrice: true,
      priceVnd: 125000,
    }).expect(200);
    expect(response.body.roomNights[0]).toEqual(room.roomNights[0]);
    await db.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        reservationRoomId: room.id,
        roomNightId: room.roomNights[1]!.id,
        description: "Billed second night",
        amountVnd: 125000n,
      },
    });
    expect(
      (
        await patch(room.id, {
          priceFromDate: room.roomNights[1]!.stayDate,
          priceVnd: 150000,
        })
      ).status,
    ).toBe(422);
    const nights = await db.roomNight.findMany({
      where: { reservationRoomId: room.id },
      orderBy: { stayDate: "asc" },
    });
    expect(nights.map((n) => n.priceVnd)).toEqual([100000n, 125000n, 125000n]);
    await cancel(r.id);
  });
  it("serializes concurrent check-ins into the same physical room", async () => {
    const a = await create();
    const b = await create({
      arrivalAt: "2045-01-01T14:00:00+07:00",
      departureAt: "2045-01-03T12:00:00+07:00",
    });
    const results = await Promise.all([
      action(a.rooms[0]!.id, "check-in"),
      action(b.rooms[0]!.id, "check-in"),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await db.reservationRoom.count({
        where: { roomId: rooms[0]!.id, status: "IN_HOUSE" },
      }),
    ).toBe(1);
    for (const r of [a, b]) {
      await revert(r.rooms[0]!.id);
      await cancel(r.id);
    }
  });
  it("derives late checkout against hotel noon independently of the server timezone", () => {
    const base = {
      status: "CHECKED_OUT" as const,
      arrivalAt: new Date("2041-01-01T14:00:00+07:00"),
      departureAt: new Date("2041-01-03T12:00:00+07:00"),
      checkedInAt: new Date(),
      isFoc: false,
      confirmed: true,
      hasDeposit: false,
    };
    expect(
      deriveBoardStatus(
        { ...base, checkedOutAt: new Date("2041-01-03T12:00:01+07:00") },
        "2041-01-03",
      ),
    ).toBe("LATE_CHECKED_OUT");
    expect(
      deriveBoardStatus(
        { ...base, checkedOutAt: new Date("2041-01-03T12:00:00+07:00") },
        "2041-01-03",
      ),
    ).toBe("CHECKED_OUT");
  });
});

describe("stay list over HTTP and PostgreSQL", () => {
  const get = (query: object) =>
    http().get("/api/v1/stays").set("Cookie", cookie).query(query);

  it("documents list query, row fields and shared bulk responses in Swagger", () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const route = doc.paths["/api/v1/stays"]!.get!;
    expect(route.parameters).toHaveLength(5);
    expect(JSON.stringify(route.responses["200"])).toContain("remainingVnd");
    expect(JSON.stringify(route.responses["200"])).toContain("hkStatus");
    expect(
      JSON.stringify(doc.paths["/api/v1/check-ins"]!.post!.responses["200"]),
    ).toContain("items");
  });

  it("validates filters and protects the endpoint", async () => {
    await http().get("/api/v1/stays?mode=arrivals&date=2041-01-01").expect(401);
    for (const query of [
      {},
      { mode: "unknown", date: "2041-01-01" },
      { mode: "arrivals", date: "2041-02-29" },
      { mode: "arrivals", date: "2041-01-01", roomId: "bad" },
      { mode: "arrivals", date: "2041-01-01", extra: "bad" },
    ])
      await get(query).expect(400);
  });

  it("uses hotel midnight boundaries, lifecycle modes, filters and shared balances", async () => {
    const booking = await create(
      {
        roomId: null,
        arrivalAt: "2048-03-01T00:00:00+07:00",
        departureAt: "2048-03-03T00:00:00+07:00",
        discountPercent: 10,
      },
      { groupName: `${prefix}-group`, note: "Stay note" },
    );
    const room = booking.rooms[0]!;
    await post("deposits", {
      reservationId: booking.id,
      amount: 50000,
      paymentMethodId,
    }).expect(201);
    const base = {
      mode: "arrivals",
      date: "2048-03-01",
      reservationId: booking.id,
    };
    const response = await get(base).expect(200);
    const row = StayListResponse.parse(response.body).items[0]!;
    expect(row).toMatchObject({
      reservationId: booking.id,
      code: booking.code,
      kind: "INDIVIDUAL",
      groupName: `${prefix}-group`,
      reservationRoomId: room.id,
      roomNumber: null,
      hkStatus: null,
      guestName: prefix,
      companyName: null,
      currency: "VND",
      nights: 2,
      note: "Stay note",
      totalVnd: 180000,
      depositVnd: 50000,
      paidVnd: 0,
      remainingVnd: 130000,
    });
    const detail = Reservation.parse(
      (
        await http()
          .get(`/api/v1/reservations/${booking.id}`)
          .set("Cookie", cookie)
          .expect(200)
      ).body,
    ).rooms[0]!;
    for (const key of [
      "totalVnd",
      "depositVnd",
      "paidVnd",
      "remainingVnd",
    ] as const)
      expect(row[key]).toBe(detail[key]);
    for (const q of [booking.code.toLowerCase(), `${prefix}-group`, prefix])
      expect((await get({ ...base, q }).expect(200)).body.items).toHaveLength(
        1,
      );
    for (const extra of [
      { date: "2048-02-29" },
      { date: "2048-03-02" },
      { q: "nonexistent" },
      { roomId: rooms[0]!.id },
    ])
      expect(
        (await get({ ...base, ...extra }).expect(200)).body.items,
      ).toHaveLength(0);
    await db.reservationRoom.update({
      where: { id: room.id },
      data: { status: "IN_HOUSE", roomId: rooms[0]!.id },
    });
    expect((await get(base).expect(200)).body.items).toHaveLength(0);
    const inHouse = (
      await get({
        ...base,
        mode: "in-house",
        date: "2000-01-01",
        roomId: rooms[0]!.id,
      }).expect(200)
    ).body.items;
    expect(inHouse).toHaveLength(1);
    expect(inHouse[0]).toMatchObject({
      roomNumber: rooms[0]!.number,
      hkStatus: (
        await db.room.findUniqueOrThrow({ where: { id: rooms[0]!.id } })
      ).hkStatus,
      roomClassCode: classes[0]!.code,
    });
    expect(
      (
        await get({ ...base, mode: "departures", date: "2048-03-03" }).expect(
          200,
        )
      ).body.items,
    ).toHaveLength(1);
    expect(
      (
        await get({ ...base, mode: "departures", date: "2048-03-02" }).expect(
          200,
        )
      ).body.items,
    ).toHaveLength(0);
    await db.reservationRoom.update({
      where: { id: room.id },
      data: { status: "CHECKED_OUT" },
    });
    for (const mode of ["arrivals", "departures", "in-house"])
      expect(
        (await get({ ...base, mode, date: "2048-03-03" }).expect(200)).body
          .items,
      ).toHaveLength(0);
  });

  it("allocates group deposits before filtering out sibling rooms", async () => {
    const response = await post("reservations/group", {
      bookerName: prefix,
      groupName: prefix,
      paymentMethodId,
      arrivalAt: "2048-05-01T14:00:00+07:00",
      departureAt: "2048-05-02T12:00:00+07:00",
      lines: [
        {
          roomClassId: classes[0]!.id,
          quantity: 2,
          personsPerRoom: 2,
          priceTypeId,
        },
      ],
    }).expect(201);
    const booking = Reservation.parse(response.body);
    await post("deposits", {
      reservationId: booking.id,
      amount: 150000,
      paymentMethodId,
    }).expect(201);
    const detail = Reservation.parse(
      (
        await http()
          .get(`/api/v1/reservations/${booking.id}`)
          .set("Cookie", cookie)
          .expect(200)
      ).body,
    );
    const sibling = detail.rooms[1]!;
    await db.reservationRoom.update({
      where: { id: sibling.id },
      data: { roomId: rooms[1]!.id },
    });
    const rows = StayListResponse.parse(
      (
        await get({
          mode: "arrivals",
          date: "2048-05-01",
          reservationId: booking.id,
          roomId: rooms[1]!.id,
        }).expect(200)
      ).body,
    ).items;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      reservationRoomId: sibling.id,
      totalVnd: 100000,
      depositVnd: 50000,
      remainingVnd: 50000,
    });
  });

  it("keeps real SQL query count constant for 1 versus 200 bookings", async () => {
    const ids = Array.from({ length: 200 }, () => randomUUID());
    const rids = ids.map(() => randomUUID());
    await db.reservation.createMany({
      data: ids.map((id, i) => ({
        id,
        code: `${prefix}-batch-${i}`,
        bookerName: prefix,
        paymentMethodId,
        currencyCode: "VND",
      })),
    });
    await db.reservationRoom.createMany({
      data: ids.map((id, i) => ({
        id: rids[i]!,
        reservationId: id,
        roomClassId: classes[0]!.id,
        priceTypeId,
        arrivalAt: new Date("2049-01-01T17:00:00Z"),
        departureAt: new Date("2049-01-02T17:00:00Z"),
      })),
    });
    await db.roomNight.createMany({
      data: rids.map((id) => ({
        reservationRoomId: id,
        stayDate: new Date("2049-01-02T00:00:00Z"),
        priceVnd: 100000n,
      })),
    });
    const query = {
      mode: "arrivals",
      date: "2049-01-02",
      q: `${prefix}-batch`,
    };
    queryCount = 0;
    const single = await get({ ...query, reservationId: ids[0] }).expect(200);
    const oneCount = queryCount;
    expect(single.body.items).toHaveLength(1);
    queryCount = 0;
    const bulk = await get(query).expect(200);
    const bulkCount = queryCount;
    expect(StayListResponse.parse(bulk.body).items).toHaveLength(200);
    expect(oneCount).toBeGreaterThan(0);
    expect(bulkCount).toBe(oneCount);
    expect(bulkCount).toBeLessThan(50);
    console.info(
      `Stay list SQL queries: 1 booking=${oneCount}, 200 bookings=${bulkCount}`,
    );
  });
});
