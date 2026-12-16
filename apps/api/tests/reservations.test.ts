import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaService } from "../src/prisma.module";
import {
  Reservation,
  ReservationRoom,
  ReservationSearchResponse,
  AvailabilityResponse,
  ApiError,
} from "@tpn/contracts";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { createDatabase, databaseAdapter } from "../src/database";
import { seedPassword } from "../prisma/seed";
import { ReservationService } from "../src/reservations/reservation.service";

const db = createDatabase(process.env.TEST_DATABASE_URL!);
const apiDb = new PrismaClient({
  adapter: databaseAdapter(process.env.TEST_DATABASE_URL!),
  log: [{ emit: "event", level: "query" }],
});
let sqlQueries = 0;
apiDb.$on("query", () => {
  sqlQueries++;
});
let originalSequences: { prefix: string; nextValue: bigint }[];
const prefix = `BE05-${randomUUID().slice(0, 8)}`;
let app: INestApplication,
  cookie: string,
  userId: string,
  paymentMethodId: string,
  priceTypeId: string,
  focId: string;
let classes: Awaited<ReturnType<typeof db.roomClass.findMany>>;
let rooms: Awaited<ReturnType<typeof db.room.findMany>>;
const at = (day: number, time = "14:00") =>
  `2040-01-${String(day).padStart(2, "0")}T${time}:00+07:00`;
const http = () => request(app.getHttpServer());
const individual = (extra: Record<string, unknown> = {}) => ({
  paymentMethodId,
  bookerName: prefix,
  room: {
    roomClassId: classes[0]!.id,
    priceTypeId,
    arrivalAt: at(1),
    departureAt: at(4, "12:00"),
    ...extra,
  },
});
async function create(
  extra: Record<string, unknown> = {},
  header: Record<string, unknown> = {},
) {
  const response = await http()
    .post("/api/v1/reservations/individual")
    .set("Cookie", cookie)
    .send({ ...individual(extra), ...header });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return Reservation.parse(response.body);
}
async function post(path: string, body: object = {}) {
  return http().post(`/api/v1/${path}`).set("Cookie", cookie).send(body);
}
async function patch(path: string, body: object) {
  return http().patch(`/api/v1/${path}`).set("Cookie", cookie).send(body);
}
beforeAll(async () => {
  expect(
    (
      await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`
    )[0]?.name,
  ).toBe("tpn_test");
  originalSequences = await db.codeSequence.findMany();
  const module = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(PrismaService)
    .useValue(apiDb)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  const session = await app
    .get(AuthService)
    .login({ username: "admin", password: seedPassword() });
  cookie = `tpn_session=${session.token}`;
  userId = (await db.user.findUniqueOrThrow({ where: { username: "admin" } }))
    .id;
  paymentMethodId = (await db.paymentMethod.findFirstOrThrow()).id;
  priceTypeId = (
    await db.priceType.findUniqueOrThrow({ where: { code: "CB" } })
  ).id;
  focId = (await db.priceType.findUniqueOrThrow({ where: { code: "FOC" } })).id;
  // Isolated room classes/inventory avoid dependencies on other suites' fixtures.
  classes = [];
  rooms = [];
  for (let i = 0; i < 2; i++) {
    const roomClass = await db.roomClass.create({
      data: {
        code: `${prefix}-${i}`,
        name: `Test ${i}`,
        rackRateVnd: 101001n,
        rackRateUsd: "4.50",
      },
    });
    classes.push(roomClass);
    for (let j = 0; j < 5; j++)
      rooms.push(
        await db.room.create({
          data: {
            roomClassId: roomClass.id,
            number: `${prefix}-${i}-${j}`,
            floor: 1,
          },
        }),
      );
  }
});
afterAll(async () => {
  try {
    // Only this suite's unbilled fixtures; never touch financial records or other suites.
    const reservations = await db.reservation.findMany({
      where: {
        OR: [
          { bookerName: { startsWith: prefix } },
          { code: { startsWith: prefix } },
          { groupName: { startsWith: prefix } },
        ],
      },
      select: { id: true },
    });
    const reservationIds = reservations.map((row) => row.id);
    const stays = await db.reservationRoom.findMany({
      where: { reservationId: { in: reservationIds } },
      select: { id: true },
    });
    const ids = stays.map((row) => row.id);
    await db.roomMove.deleteMany({ where: { reservationRoomId: { in: ids } } });
    await db.reservationGuest.deleteMany({
      where: { reservationRoomId: { in: ids } },
    });
    await db.roomNight.deleteMany({
      where: { reservationRoomId: { in: ids } },
    });
    await db.reservationRoom.deleteMany({ where: { id: { in: ids } } });
    await db.reservation.deleteMany({ where: { id: { in: reservationIds } } });
    for (const row of originalSequences)
      await db.codeSequence.update({
        where: { prefix: row.prefix },
        data: { nextValue: row.nextValue },
      });
    await db.guest.deleteMany({ where: { fullName: { startsWith: prefix } } });
    await db.room.deleteMany({
      where: { id: { in: rooms.map((row) => row.id) } },
    });
    await db.roomClass.deleteMany({
      where: { id: { in: classes.map((row) => row.id) } },
    });
  } finally {
    await app?.close();
    await apiDb.$disconnect();
    await db.$disconnect();
  }
});

describe("reservation HTTP API", () => {
  it("requires authentication and publishes Swagger for every operation", async () => {
    await http().get("/api/v1/reservations").expect(401);
    const { body } = await http().get("/api/docs-json").expect(200);
    for (const path of [
      "/reservations",
      "/reservations/individual",
      "/reservations/group",
      "/reservations/{id}",
      "/reservation-rooms/{rid}",
      "/reservations/{id}/rooms/{rid}/assign",
      "/reservations/{id}/auto-assign",
      "/reservations/{id}/cancel",
      "/reservations/{id}/confirm",
      "/reservation-rooms/{rid}/cancel",
      "/reservation-rooms/{rid}/no-show",
      "/reservation-rooms/{rid}/revert-no-show",
      "/availability",
    ]) {
      expect(body.paths[`/api/v1${path}`], path).toBeDefined();
    }
  });
  it("stores the actual UTC instant for 14:00 Vietnam even with a non-UTC connection default", async () => {
    const target = new URL(process.env.TEST_DATABASE_URL!);
    target.searchParams.set("options", "-c timezone=Asia/Ho_Chi_Minh");
    const probe = createDatabase(target.toString());
    const reservation = await create();
    const id = reservation.rooms[0]!.id;
    try {
      expect(reservation.rooms[0]!.arrivalAt).toBe(
        "2040-01-01T14:00:00.000+07:00",
      );
      const [created] = await db.$queryRaw<{ utc: string; hotel: string }[]>`
        SELECT to_char(arrival_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS utc,
          to_char(arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS hotel
        FROM reservation_room WHERE id = ${id}::uuid`;
      expect(created).toEqual({
        utc: "2040-01-01 07:00:00",
        hotel: "2040-01-01 14:00:00",
      });
      await probe.reservationRoom.update({
        where: { id },
        data: { arrivalAt: new Date(at(1)) },
      });
      const [raw] = await probe.$queryRaw<
        { utc: string; hotel: string; zone: string }[]
      >`
        SELECT to_char(arrival_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') AS utc,
          to_char(arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS') AS hotel,
          current_setting('TimeZone') AS zone
        FROM reservation_room WHERE id = ${id}::uuid`;
      expect(raw).toEqual({
        utc: "2040-01-01 07:00:00",
        hotel: "2040-01-01 14:00:00",
        zone: "UTC",
      });
      const [instant] = await probe.$queryRaw<{ arrival_at: Date }[]>`
        SELECT arrival_at FROM reservation_room WHERE id = ${id}::uuid`;
      expect(instant!.arrival_at.toISOString()).toBe(
        "2040-01-01T07:00:00.000Z",
      );
      console.info(`BE-11 raw booking: ${JSON.stringify(raw)}`);
    } finally {
      await probe.$disconnect();
    }
  });
  it("snapshots rack rates, guest profiles, header flags and hotel calendar nights", async () => {
    const reservation = await create(
      {
        guests: [
          {
            guest: {
              fullName: `${prefix} Guest`,
              idNumber: "not-logged",
              dob: "1990-01-01",
              isAdult: false,
            },
            isRepresentative: true,
          },
        ],
      },
      {
        confirmed: true,
        groupCode: `${prefix}-link`,
        groupName: `${prefix} Group`,
      },
    );
    expect(reservation.code).toMatch(/^W\d{6}$/);
    expect(reservation.rooms[0]).toMatchObject({
      nights: 3,
      totalVnd: 303003,
      status: "CONFIRMED",
    });
    expect(reservation.rooms[0]!.roomNights.map((n) => n.stayDate)).toEqual([
      "2040-01-01",
      "2040-01-02",
      "2040-01-03",
    ]);
    expect(reservation.rooms[0]!.guests[0]!.guest).toMatchObject({
      dob: "1990-01-01",
      isAdult: false,
    });
    await db.roomClass.update({
      where: { id: classes[0]!.id },
      data: { rackRateVnd: 202002n },
    });
    const detail = Reservation.parse(
      (
        await http()
          .get(`/api/v1/reservations/${reservation.id}`)
          .set("Cookie", cookie)
          .expect(200)
      ).body,
    );
    expect(detail.rooms[0]!.totalVnd).toBe(303003);
    const changed = await patch(`reservation-rooms/${detail.rooms[0]!.id}`, {
      departureAt: at(5, "12:00"),
      discountPercent: 10,
    });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    expect(ReservationRoom.parse(changed.body)).toMatchObject({
      nights: 4,
      totalVnd: 363604,
    });
    await db.roomClass.update({
      where: { id: classes[0]!.id },
      data: { rackRateVnd: 101001n },
    });
  });
  it("prices fixed, discount, FOC and day use correctly", async () => {
    const fixed = await create({
      fixedPrice: true,
      priceVnd: 100005,
      priceUsd: "3.25",
      discountPercent: 10,
      discountAmountVnd: 100,
    });
    expect(fixed.rooms[0]!.totalVnd).toBe(269913);
    expect(
      fixed.rooms[0]!.roomNights.every(
        (n) => n.source === "MANUAL" && n.priceUsd === "3.25",
      ),
    ).toBe(true);
    const foc = await create({ priceTypeId: focId });
    expect(foc.rooms[0]!.totalVnd).toBe(0);
    const dayUse = await create({
      arrivalAt: at(1, "08:00"),
      departureAt: at(1, "18:00"),
    });
    expect(dayUse.rooms[0]!.nights).toBe(1);
  });
  it("preserves omitted PATCH fields despite shared Zod defaults", async () => {
    const reservation = await create(
      {
        fixedPrice: true,
        priceVnd: 120000,
        discountPercent: 10,
        discountAmountVnd: 300,
      },
      {
        currency: "USD",
        exchangeRate: 25000,
        confirmed: true,
        companyPaysRoom: true,
        groupCode: `${prefix}-PATCH`,
        hidePriceOnInvoice: true,
      },
    );
    const response = await patch(`reservations/${reservation.id}`, {
      note: "Updated only note",
    });
    expect(response.status, JSON.stringify(response.body)).toBe(200);
    const updated = Reservation.parse(response.body);
    expect(updated).toMatchObject({
      currency: "USD",
      exchangeRate: 25000,
      confirmed: true,
      companyPaysRoom: true,
      groupCode: `${prefix}-PATCH`,
      hidePriceOnInvoice: true,
      bookerName: prefix,
      note: "Updated only note",
    });
    const room = updated.rooms[0]!;
    const occupancy = await patch(`reservation-rooms/${room.id}`, {
      adults: 3,
    });
    expect(occupancy.status).toBe(200);
    expect(ReservationRoom.parse(occupancy.body)).toMatchObject({
      adults: 3,
      fixedPrice: true,
      discountPercent: 10,
      discountAmountVnd: 300,
      totalVnd: 323700,
    });
    expect(occupancy.body.roomNights).toEqual(room.roomNights);
    const price = await patch(`reservation-rooms/${room.id}`, {
      priceVnd: 130000,
    });
    expect(price.status, JSON.stringify(price.body)).toBe(200);
    expect(ReservationRoom.parse(price.body)).toMatchObject({
      fixedPrice: true,
      totalVnd: 350700,
    });
  });
  it("rejects invalid dates, manual price, FK, class, unknown key and invalid UUID", async () => {
    for (const extra of [
      { departureAt: at(1, "10:00") },
      { departureAt: at(1) },
      { fixedPrice: true },
      { roomClassId: randomUUID() },
      { priceTypeId: randomUUID() },
      { roomId: rooms[5]!.id },
    ]) {
      const response = await post("reservations/individual", individual(extra));
      expect(response.status, JSON.stringify(response.body)).toBe(422);
      expect(ApiError.parse(response.body).code).toBe("BUSINESS_RULE");
    }
    await post("reservations/individual", {
      ...individual(),
      mystery: true,
    }).then((r) => expect(r.status).toBe(400));
    await http()
      .get("/api/v1/reservations/not-a-uuid")
      .set("Cookie", cookie)
      .expect(400);
    await http()
      .get(`/api/v1/reservations/${randomUUID()}`)
      .set("Cookie", cookie)
      .expect(404);
  });
  it("handles confirm, manual no-show/revert, cancellations and overlap on reactivation", async () => {
    const reservation = await create({ roomId: rooms[0]!.id });
    const rid = reservation.rooms[0]!.id;
    expect((await post(`reservation-rooms/${rid}/no-show`)).status).toBe(422);
    expect((await post(`reservations/${reservation.id}/confirm`)).status).toBe(
      200,
    );
    const noShow = await post(`reservation-rooms/${rid}/no-show`);
    expect(ReservationRoom.parse(noShow.body).status).toBe("NO_SHOW");
    const other = await create({ roomId: rooms[0]!.id });
    const conflict = await post(`reservation-rooms/${rid}/revert-no-show`);
    expect(conflict.status, JSON.stringify(conflict.body)).toBe(409);
    expect(conflict.body.code).toBe("ROOM_OVERLAP");
    await post(`reservations/${other.id}/cancel`, {
      reason: "test cancellation",
    }).then((r) => expect(r.status).toBe(200));
    expect(
      (await post(`reservation-rooms/${rid}/revert-no-show`)).body.status,
    ).toBe("CONFIRMED");
    expect(
      (await patch(`reservations/${reservation.id}`, { confirmed: false }))
        .status,
    ).toBe(422);
    expect(
      (
        await post(`reservation-rooms/${rid}/cancel`, {
          reason: "Cancelled by guest",
        })
      ).body.status,
    ).toBe("CANCELLED");
    const stored = await db.reservationRoom.findUniqueOrThrow({
      where: { id: rid },
    });
    expect(stored).toMatchObject({
      cancelledBy: userId,
      cancelReason: "Cancelled by guest",
    });
    expect(stored.cancelledAt).not.toBeNull();
    expect(
      await db.roomNight.count({ where: { reservationRoomId: rid } }),
    ).toBe(3);
  });
  it("assigns groups with two classes, maintains quantity and individual dates, cancels all children", async () => {
    const group = await post("reservations/group", {
      paymentMethodId,
      groupName: `${prefix} Tour`,
      arrivalAt: at(10),
      departureAt: at(13, "12:00"),
      lines: classes.map((roomClass) => ({
        roomClassId: roomClass.id,
        priceTypeId,
        quantity: 2,
      })),
    });
    expect(group.status, JSON.stringify(group.body)).toBe(201);
    const reservation = Reservation.parse(group.body);
    expect(reservation.code).toMatch(/^B\d{6}$/);
    expect(reservation.rooms).toHaveLength(4);
    const auto = await post(`reservations/${reservation.id}/auto-assign`);
    expect(auto.status, JSON.stringify(auto.body)).toBe(200);
    const assigned = Reservation.parse(auto.body);
    expect(new Set(assigned.rooms.map((r) => r.roomId)).size).toBe(4);
    expect(assigned.rooms.every((r) => r.roomId)).toBe(true);
    const repeat = await post(`reservations/${reservation.id}/auto-assign`);
    expect(Reservation.parse(repeat.body).rooms).toHaveLength(4);
    const first = assigned.rooms[0]!;
    const conflict = await post(
      "reservations/individual",
      individual({
        roomClassId: first.roomClassId,
        roomId: first.roomId,
        arrivalAt: at(10),
        departureAt: at(12, "12:00"),
      }),
    );
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe("ROOM_OVERLAP");
    const dates = await patch(`reservation-rooms/${first.id}`, {
      arrivalAt: at(9),
      departureAt: at(14, "12:00"),
    });
    expect(dates.status).toBe(200);
    expect(ReservationRoom.parse(dates.body).nights).toBe(5);
    const confirmed = await post(`reservations/${reservation.id}/confirm`);
    expect(
      Reservation.parse(confirmed.body).rooms.every(
        (r) => r.status === "CONFIRMED",
      ),
    ).toBe(true);
    const cancel = await post(`reservations/${reservation.id}/cancel`, {
      reason: "Tour cancelled",
    });
    expect(
      Reservation.parse(cancel.body).rooms.every(
        (r) => r.status === "CANCELLED",
      ),
    ).toBe(true);
  });
  it("serializes competing assignments, guards ownership and supports back-to-back stays", async () => {
    const a = await create({ arrivalAt: at(15), departureAt: at(17, "12:00") });
    const b = await create({ arrivalAt: at(15), departureAt: at(17, "12:00") });
    const results = await Promise.all(
      [a, b].map((r) =>
        post(`reservations/${r.id}/rooms/${r.rooms[0]!.id}/assign`, {
          roomId: rooms[0]!.id,
        }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      (
        await post(`reservations/${a.id}/rooms/${b.rooms[0]!.id}/assign`, {
          roomId: rooms[1]!.id,
        })
      ).status,
    ).toBe(404);
    await create({
      roomId: rooms[0]!.id,
      arrivalAt: at(17, "12:00"),
      departureAt: at(18, "12:00"),
    });
  });
  it("checks availability against blocks, cancelled/no-show and actual interval boundaries", async () => {
    const statuses = ["OUT_OF_ORDER", "REPAIR", "LOCKED"] as const;
    for (let i = 0; i < statuses.length; i++)
      await db.room.update({
        where: { id: rooms[i + 1]!.id },
        data: { hkStatus: statuses[i] },
      });
    const reservation = await create(
      { roomId: rooms[0]!.id, arrivalAt: at(20), departureAt: at(22, "12:00") },
      { confirmed: true },
    );
    const get = async (from = "2040-01-20", to = "2040-01-22") =>
      AvailabilityResponse.parse(
        (
          await http()
            .get("/api/v1/availability")
            .set("Cookie", cookie)
            .query({ from, to, roomClassId: classes[0]!.id })
            .expect(200)
        ).body,
      );
    expect((await get()).byClass[0]).toMatchObject({
      total: 5,
      free: 1,
      rackRateVnd: 101001,
    });
    expect((await get("2040-01-22", "2040-01-23")).byClass[0]!.free).toBe(1); // still occupied before noon
    expect((await get("2040-01-23", "2040-01-24")).byClass[0]!.free).toBe(2);
    await post(`reservation-rooms/${reservation.rooms[0]!.id}/no-show`);
    expect((await get()).byClass[0]!.free).toBe(2);
    const locked = await post(
      "reservations/individual",
      individual({ roomId: rooms[1]!.id }),
    );
    expect(locked.status).toBe(422);
    for (const room of rooms.slice(1, 4))
      await db.room.update({
        where: { id: room.id },
        data: { hkStatus: "CLEAN" },
      });
    for (const query of [
      { from: "2040-02-30", to: "2040-03-01" },
      { from: "2040-01-02", to: "2040-01-01" },
    ])
      await http()
        .get("/api/v1/availability")
        .set("Cookie", cookie)
        .query(query)
        .expect(400);
  });
  it("rolls back all auto-assignments if quantity exceeds available rooms", async () => {
    const response = await post("reservations/group", {
      paymentMethodId,
      groupName: prefix,
      arrivalAt: at(25),
      departureAt: at(26),
      lines: [{ roomClassId: classes[0]!.id, priceTypeId, quantity: 6 }],
    });
    const group = Reservation.parse(response.body);
    expect((await post(`reservations/${group.id}/auto-assign`)).status).toBe(
      422,
    );
    const detail = Reservation.parse(
      (
        await http()
          .get(`/api/v1/reservations/${group.id}`)
          .set("Cookie", cookie)
      ).body,
    );
    expect(detail.rooms.every((r) => r.roomId === null)).toBe(true);
    await post(`reservations/${group.id}/cancel`);
  });
  it("supports check-in now with room and representative and rejects cancelling in-house", async () => {
    const invalid = await post("reservations/individual", {
      ...individual(),
      checkInNow: true,
    });
    expect(invalid.status).toBe(422);
    const reservation = await create(
      {
        roomId: rooms[0]!.id,
        arrivalAt: at(28),
        departureAt: at(29),
        guests: [
          {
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
            },
            isRepresentative: true,
          },
        ],
      },
      { checkInNow: true },
    );
    expect(reservation.rooms[0]!.status).toBe("IN_HOUSE");
    expect((await post(`reservations/${reservation.id}/cancel`)).status).toBe(
      422,
    );
    expect(
      (
        await patch(`reservation-rooms/${reservation.rooms[0]!.id}`, {
          adults: 1,
        })
      ).status,
    ).toBe(422);
  });
  it("filters all F5 fields with inclusive hotel dates and paginates rows", async () => {
    const groupName = `${prefix} Search`,
      groupCode = `${prefix}-F5`;
    const reservation = await create(
      {
        guests: [
          {
            guest: { fullName: `${prefix} SearchGuest` },
            isRepresentative: true,
          },
        ],
      },
      { groupName, groupCode },
    );
    const created = reservation.createdAt.slice(0, 10);
    const query = {
      code: reservation.code,
      groupCode,
      groupName,
      guestName: "searchguest",
      bookerName: prefix,
      arrivalFrom: "2040-01-01",
      arrivalTo: "2040-01-01",
      departureFrom: "2040-01-04",
      departureTo: "2040-01-04",
      createdFrom: created,
      createdTo: created,
      state: "UNASSIGNED",
      page: 1,
      pageSize: 1,
    };
    const found = await http()
      .get("/api/v1/reservations")
      .set("Cookie", cookie)
      .query(query)
      .expect(200);
    expect(ReservationSearchResponse.parse(found.body)).toMatchObject({
      total: 1,
      page: 1,
      pageSize: 1,
    });
    const second = await http()
      .get("/api/v1/reservations")
      .set("Cookie", cookie)
      .query({ ...query, page: 2 })
      .expect(200);
    expect(second.body.items).toEqual([]);
    expect(second.body.total).toBe(1);
    for (const filter of [
      { arrivalFrom: "2040-01-02" },
      { departureTo: "2040-01-03" },
      { createdTo: "2000-01-01" },
      { state: "ASSIGNED" },
      { groupName: "no such group" },
    ]) {
      const result = await http()
        .get("/api/v1/reservations")
        .set("Cookie", cookie)
        .query({
          ...query,
          ...filter,
          arrivalTo: undefined,
          departureFrom: undefined,
          createdFrom: undefined,
        })
        .expect(200);
      expect(result.body.total).toBe(0);
    }
    await http()
      .get("/api/v1/reservations")
      .set("Cookie", cookie)
      .query({ arrivalFrom: "2040-02-30" })
      .expect(400);
  });
  it("searches assigned, cancelled and checked-out states including repeated state parameters", async () => {
    const reservation = await create({
      roomId: rooms[4]!.id,
      arrivalAt: at(6),
      departureAt: at(7),
    });
    const rid = reservation.rooms[0]!.id;
    const search = async (state: string | string[]) =>
      ReservationSearchResponse.parse(
        (
          await http()
            .get("/api/v1/reservations")
            .set("Cookie", cookie)
            .query({ code: reservation.code, state })
            .expect(200)
        ).body,
      );
    expect((await search("ASSIGNED")).total).toBe(1);
    expect((await search("UNASSIGNED")).total).toBe(0);
    await db.reservationRoom.update({
      where: { id: rid },
      data: { status: "CHECKED_OUT", checkedOutAt: new Date(at(7)) },
    });
    expect((await search("CHECKED_OUT")).total).toBe(1);
    expect((await search("ASSIGNED")).total).toBe(0);
    const other = await create();
    await post(`reservation-rooms/${other.rooms[0]!.id}/cancel`, {
      reason: "State filter fixture",
    });
    const cancelled = await http()
      .get("/api/v1/reservations")
      .set("Cookie", cookie)
      .query({ code: other.code, state: "CANCELLED" })
      .expect(200);
    expect(ReservationSearchResponse.parse(cancelled.body).total).toBe(1);
    expect((await search(["ASSIGNED", "CHECKED_OUT", "CANCELLED"])).total).toBe(
      1,
    );
  });
  it("searches 1,000 reservations without per-row database reads", async () => {
    const data = Array.from({ length: 1000 }, (_, index) => ({
      id: randomUUID(),
      code: `${prefix}-PERF-${index}`,
      currencyCode: "VND",
      paymentMethodId,
      createdBy: userId,
      createdAt: new Date(Date.UTC(2040, 0, 1, 0, 0, index)),
    }));
    await db.reservation.createMany({ data });
    const stayIds = data.map(() => randomUUID());
    await db.reservationRoom.createMany({
      data: data.map((r, index) => ({
        id: stayIds[index]!,
        reservationId: r.id,
        roomClassId: classes[0]!.id,
        priceTypeId,
        arrivalAt: new Date(at(1)),
        departureAt: new Date(at(4, "12:00")),
      })),
    });
    await db.roomNight.createMany({
      data: stayIds.flatMap((reservationRoomId) =>
        [1, 2, 3].map((day) => ({
          reservationRoomId,
          stayDate: new Date(`2040-01-0${day}T00:00:00Z`),
          priceVnd: 101001n,
        })),
      ),
    });
    const service = app.get(ReservationService);
    // Count Prisma query operations using the public extension API, including nested batch queries.
    let operations = 0;
    const originalDb = (service as unknown as { db: typeof db }).db;
    const counted = originalDb.$extends({
      query: {
        $allModels: {
          async $allOperations({ args, query }) {
            operations++;
            return query(args);
          },
        },
      },
    });
    (service as unknown as { db: unknown }).db = counted;
    try {
      const timings: number[] = [];
      const counts: number[] = [];
      const sqlCounts: number[] = [];
      for (const pageSize of [1, 50, 500, 500]) {
        operations = 0;
        sqlQueries = 0;
        const start = performance.now();
        const result = await service.search({
          code: `${prefix}-PERF-`,
          page: 1,
          pageSize,
        });
        timings.push(performance.now() - start);
        counts.push(operations);
        sqlCounts.push(sqlQueries);
        expect(result.total).toBe(1000);
        expect(result.items).toHaveLength(pageSize);
        expect(result.items[0]!.code).toBe(`${prefix}-PERF-999`);
      }
      expect(counts).toEqual([2, 2, 2, 2]);
      expect(new Set(sqlCounts).size).toBe(1);
      const httpStart = performance.now();
      const response = await http()
        .get("/api/v1/reservations")
        .set("Cookie", cookie)
        .query({ code: `${prefix}-PERF-`, page: 1, pageSize: 50 })
        .expect(200);
      expect(ReservationSearchResponse.parse(response.body).total).toBe(1000);
      const httpMs = performance.now() - httpStart;
      console.info(
        `BE05 search 1000 bookings: pageSizes=1,50,500,500 ms=${timings.map((v) => v.toFixed(1)).join(",")} Prisma operations=${counts.join(",")} SQL statements=${sqlCounts.join(",")} HTTP page50=${httpMs.toFixed(1)}ms`,
      );
    } finally {
      (service as unknown as { db: unknown }).db = originalDb;
    }
    // Raw relation query plan is inspectable without logging guest data.
    const plan = await db.$queryRaw<unknown[]>(
      Prisma.sql`EXPLAIN SELECT id FROM reservation WHERE code LIKE ${`${prefix}-PERF-%`} ORDER BY created_at DESC LIMIT 50`,
    );
    expect(plan.length).toBeGreaterThan(0);
  });
});

it("BE-18 hides unsold availability and permits direct booking/assignment on hidden rooms", async () => {
  const room = rooms[0]!;
  await db.room.update({ where: { id: room.id }, data: { hidden: true } });
  const availability = async () =>
    AvailabilityResponse.parse(
      (
        await http()
          .get("/api/v1/availability")
          .set("Cookie", cookie)
          .query({
            from: "2050-01-28",
            to: "2050-01-29",
            roomClassId: room.roomClassId,
          })
          .expect(200)
      ).body,
    );
  try {
    const before = await availability();
    expect(before.freeRooms.some((r) => r.roomId === room.id)).toBe(false);
    expect(before.byClass[0]!.total).toBe(4);
    const created = await post(
      "reservations/individual",
      individual({
        roomId: room.id,
        arrivalAt: at(28).replace("2040", "2050"),
        departureAt: at(29, "12:00").replace("2040", "2050"),
      }),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const reservation = Reservation.parse(created.body);
    expect((await availability()).byClass[0]!.total).toBe(4);
    expect(
      (await availability()).freeRooms.some((r) => r.roomId === room.id),
    ).toBe(false);
    await post(`reservations/${reservation.id}/cancel`);
    const unassigned = await post(
      "reservations/individual",
      individual({
        arrivalAt: at(28).replace("2040", "2050"),
        departureAt: at(29, "12:00").replace("2040", "2050"),
      }),
    );
    const pending = Reservation.parse(unassigned.body);
    await post(
      `reservations/${pending.id}/rooms/${pending.rooms[0]!.id}/assign`,
      { roomId: room.id },
    ).then((response) => expect(response.status).toBe(200));
    await post(`reservations/${pending.id}/cancel`);
  } finally {
    await db.room.update({ where: { id: room.id }, data: { hidden: false } });
  }
});
