import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient, type Prisma } from "@prisma/client";
import { BoardResponse, BoardStatus } from "@tpn/contracts";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { databaseAdapter } from "../src/database";
import { PrismaService } from "../src/prisma.module";
import { seedPassword } from "../prisma/seed";

const db = new PrismaClient({
  adapter: databaseAdapter(process.env.TEST_DATABASE_URL!),
  log: [{ emit: "event", level: "query" }],
});
let sqlCount = 0;
db.$on("query", () => {
  sqlCount++;
});
const prefix = `BE04-${randomUUID()}`;
const instant = (value: string) => new Date(`${value}+07:00`);
let app: INestApplication;
let cookie: string;
let reservationId: string;
let performanceReservationId: string;
let rooms: Awaited<ReturnType<typeof db.room.findMany>>;
let fixtures: Record<string, string>;

beforeAll(async () => {
  expect(
    (
      await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`
    )[0]?.name,
  ).toBe("tpn_test");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(instant("2026-12-13T23:45:00"));
  const module = await Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  const session = await app
    .get(AuthService)
    .login({ username: "admin", password: seedPassword() });
  cookie = `tpn_session=${session.token}`;
  // Legacy fixtures exercise all 44 rooms; visibility has dedicated cases below.
  await db.room.updateMany({ data: { hidden: false } });
  rooms = await db.room.findMany({ orderBy: { number: "asc" } });
  const paymentMethodId = (await db.paymentMethod.findFirstOrThrow()).id;
  const priceTypeId = (
    await db.priceType.findUniqueOrThrow({ where: { code: "CB" } })
  ).id;
  const focId = (
    await db.priceType.findUniqueOrThrow({ where: { code: "FOC" } })
  ).id;
  const reservation = await db.reservation.create({
    data: {
      code: prefix,
      confirmed: true,
      bookerName: "Booker",
      currencyCode: "VND",
      paymentMethodId,
      otaRef: "OTA-04",
    },
  });
  reservationId = reservation.id;
  fixtures = {};
  let index = 0;
  const add = async (
    name: string,
    overrides: Partial<Prisma.ReservationRoomUncheckedCreateInput> = {},
  ) => {
    const room = rooms[index++]!;
    const row = await db.reservationRoom.create({
      data: {
        reservationId,
        roomId: room.id,
        roomClassId: room.roomClassId,
        priceTypeId,
        arrivalAt: instant("2026-12-12T14:00:00"),
        departureAt: instant("2026-12-15T12:00:00"),
        adults: 3,
        children: 1,
        ...overrides,
      },
    });
    fixtures[name] = row.id;
    return row;
  };
  await add("CONFIRMED", { status: "CONFIRMED" });
  const tentative = await db.reservation.create({
    data: { code: `${prefix}-tentative`, currencyCode: "VND", paymentMethodId },
  });
  await add("TENTATIVE", { reservationId: tentative.id });
  const deposited = await add("DEPOSITED", { status: "CONFIRMED" });
  await add("EXP_ARRIVAL", { arrivalAt: instant("2026-12-13T23:30:00") });
  await add("NO_SHOW", { status: "NO_SHOW", priceTypeId: focId });
  await add("FOC", {
    priceTypeId: focId,
    arrivalAt: instant("2026-12-13T14:00:00"),
  });
  await add("IN_HOUSE", { status: "IN_HOUSE", priceTypeId: focId });
  await add("EXP_DEPARTURE", {
    status: "IN_HOUSE",
    departureAt: instant("2026-12-13T12:00:00"),
  });
  await add("CHECKED_OUT", {
    status: "CHECKED_OUT",
    checkedOutAt: instant("2026-12-13T12:00:00"),
    departureAt: instant("2026-12-13T12:00:00"),
  });
  await add("LATE_CHECKED_OUT", {
    status: "CHECKED_OUT",
    checkedOutAt: instant("2026-12-13T12:01:00"),
    departureAt: instant("2026-12-13T12:00:00"),
  });
  await add("day-use", {
    arrivalAt: instant("2026-12-13T08:00:00"),
    departureAt: instant("2026-12-13T18:00:00"),
  });
  await add("left-edge", {
    arrivalAt: instant("2026-12-11T12:00:00"),
    departureAt: instant("2026-12-13T00:00:00"),
  });
  await add("right-edge", {
    arrivalAt: instant("2026-12-27T00:00:00"),
    departureAt: instant("2026-12-28T12:00:00"),
  });
  await add("cancelled", { status: "CANCELLED" });
  await add("unassigned", { roomId: null });
  await add("unassigned-cancelled", { roomId: null, status: "CANCELLED" });
  const group = await db.reservation.create({
    data: {
      code: `${prefix}-group`,
      kind: "GROUP",
      groupName: "Tour group",
      confirmed: true,
      currencyCode: "VND",
      paymentMethodId,
    },
  });
  await add("group", { reservationId: group.id });
  await add("group-sibling", { reservationId: group.id });
  const guestRow = await add("guest");
  const guest = await db.guest.create({ data: { fullName: "Private Guest" } });
  await db.reservationGuest.create({
    data: {
      reservationRoomId: guestRow.id,
      guestId: guest.id,
      isRepresentative: true,
    },
  });
  const cashierId = (
    await db.user.findUniqueOrThrow({ where: { username: "admin" } })
  ).id;
  await db.deposit.createMany({
    data: [
      {
        code: `${prefix}-room-deposit`,
        reservationId,
        reservationRoomId: deposited.id,
        amount: 500000n,
        currencyCode: "VND",
        paymentMethodId,
        cashierId,
      },
      {
        code: `${prefix}-group-deposit`,
        reservationId: group.id,
        amount: 500000n,
        currencyCode: "VND",
        paymentMethodId,
        cashierId,
      },
      ...(["CANCELLED", "REFUNDED", "APPLIED"] as const).map((status) => ({
        code: `${prefix}-${status}`,
        reservationId,
        status,
        amount: 100000n,
        currencyCode: "VND",
        paymentMethodId,
        cashierId,
      })),
    ],
  });
  await db.room.update({
    where: { id: rooms[40]!.id },
    data: { hkStatus: "OUT_OF_ORDER" },
  });
  await db.room.update({
    where: { id: rooms[41]!.id },
    data: { hkStatus: "LOCKED" },
  });
  const perf = await db.reservation.create({
    data: {
      code: `${prefix}-performance`,
      currencyCode: "VND",
      paymentMethodId,
    },
  });
  performanceReservationId = perf.id;
  // A full month with 44 day-use bars per day (1,364 rows), no overlap.
  await db.reservationRoom.createMany({
    data: Array.from({ length: 31 }, (_, day) =>
      rooms.map((room) => ({
        reservationId: perf.id,
        roomId: room.id,
        roomClassId: room.roomClassId,
        priceTypeId,
        arrivalAt: instant(
          `2027-01-${String(day + 1).padStart(2, "0")}T08:00:00`,
        ),
        departureAt: instant(
          `2027-01-${String(day + 1).padStart(2, "0")}T18:00:00`,
        ),
      })),
    ).flat(),
  });
});

afterAll(async () => {
  if (rooms)
    for (const room of [rooms[40]!, rooms[41]!])
      await db.room.update({
        where: { id: room.id },
        data: { hkStatus: room.hkStatus },
      });
  // Preserve financial fixtures; cancel instead of hard-deleting.
  await db.reservationRoom.updateMany({
    where: { reservation: { code: { startsWith: prefix } } },
    data: { status: "CANCELLED" },
  });
  await db.deposit.updateMany({
    where: { code: { startsWith: prefix } },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });
  await db.room.updateMany({
    where: { number: { in: ["801", "802", "9000", "9001"] } },
    data: { hidden: true },
  });
  if (app) await app.close();
  await db.$disconnect();
  vi.useRealTimers();
});

const get = (query = "from=2026-12-13&days=14") =>
  request(app.getHttpServer())
    .get(`/api/v1/frontdesk/board?${query}`)
    .set("Cookie", cookie);
const board = async (query?: string) =>
  BoardResponse.parse((await get(query).expect(200)).body);

describe("GET /frontdesk/board", () => {
  it("requires authentication", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/v1/frontdesk/board?from=2026-12-13&days=14")
      .expect(401);
    expect(response.body.code).toBe("UNAUTHENTICATED");
  });
  it.each([
    "days=15",
    "days=0",
    "days=14.5",
    "days=no",
    "days=",
    "days=14&days=21",
    "from=2026-02-30&days=14",
    "from=no&days=14",
    "from=2026-12-13",
    "from=2026-12-13&days=14&extra=yes",
  ])("rejects invalid/unknown input %s", async (query) => {
    const response = await get(
      query.startsWith("days=") ? `from=2026-12-13&${query}` : query,
    ).expect(400);
    expect(response.body.code).toBe("VALIDATION_ERROR");
  });
  it.each([14, 21, 31])(
    "accepts %i days and returns all 44 rooms in deterministic order",
    async (days) => {
      const response = await board(`from=2026-12-13&days=${days}`);
      expect(response.days).toBe(days);
      expect(response.rooms).toHaveLength(44);
      expect(
        response.rooms
          .filter((room) => room.isVirtual)
          .map((room) => room.number),
      ).toEqual(["9000", "9001"]);
      const classes = await db.roomClass.findMany();
      const sort = new Map(classes.map((value) => [value.code, value.sort]));
      expect(response.rooms).toEqual(
        [...response.rooms].sort(
          (a, b) =>
            sort.get(a.roomClassCode)! - sort.get(b.roomClassCode)! ||
            a.floor - b.floor ||
            a.number.localeCompare(b.number, "en", { numeric: true }),
        ),
      );
      expect(
        response.rooms.every((room) => room.roomClassName.length > 0),
      ).toBe(true);
    },
  );
  it("returns every derived status, actual dates, edge exclusions and unassigned rows", async () => {
    const response = await board();
    for (const status of BoardStatus.options.filter(
      (status) => status !== "LOCK",
    )) {
      expect(
        response.segments.find(
          (row) => row.reservationRoomId === fixtures[status],
        )?.status,
      ).toBe(status);
    }
    for (const name of ["left-edge", "right-edge", "cancelled", "unassigned"]) {
      expect(
        response.segments.some(
          (row) => row.reservationRoomId === fixtures[name],
        ),
      ).toBe(false);
    }
    const confirmed = response.segments.find(
      (row) => row.reservationRoomId === fixtures.CONFIRMED,
    )!;
    expect(confirmed.arrivalAt).toBe("2026-12-12T14:00:00.000+07:00");
    expect(confirmed).toMatchObject({
      adults: 3,
      children: 1,
      otaRef: "OTA-04",
    });
    expect(
      response.segments.find(
        (row) => row.reservationRoomId === fixtures.EXP_ARRIVAL,
      )?.arrivalAt,
    ).toBe("2026-12-13T23:30:00.000+07:00");
    expect(response.unassigned).toHaveLength(1);
    expect(response.unassigned[0]).toMatchObject({
      reservationRoomId: fixtures.unassigned,
      roomClassCode: expect.any(String),
    });
    expect(response.unassigned[0]).not.toHaveProperty("roomId");
    const nextDay = await board("from=2026-12-14&days=14");
    expect(
      nextDay.segments.some(
        (row) => row.reservationRoomId === fixtures["day-use"],
      ),
    ).toBe(false);
  });
  it("counts all twelve keys for today independently of visible window", async () => {
    const response = await board();
    expect(Object.keys(response.counters).sort()).toEqual(
      [...BoardStatus.options, "EMPTY"].sort(),
    );
    const occupied = new Set(response.segments.map((row) => row.roomId));
    expect(response.counters.EMPTY).toBe(
      response.rooms.filter(
        (room) =>
          !occupied.has(room.roomId) &&
          !["REPAIR", "OUT_OF_ORDER", "LOCKED"].includes(room.hkStatus),
      ).length,
    );
    expect(
      Object.values(response.counters).reduce((sum, count) => sum + count, 0),
    ).toBe(44);
    expect(response.counters.LOCK).toBe(
      response.rooms.filter((room) =>
        ["REPAIR", "OUT_OF_ORDER", "LOCKED"].includes(room.hkStatus),
      ).length,
    );
    for (const status of BoardStatus.options.filter(
      (value) => value !== "LOCK",
    ))
      expect(response.counters[status]).toBe(
        response.segments.filter(
          (row) =>
            row.status === status &&
            !response.rooms.some(
              (room) =>
                room.roomId === row.roomId &&
                ["REPAIR", "OUT_OF_ORDER", "LOCKED"].includes(room.hkStatus),
            ),
        ).length,
      );
    expect((await board("from=2027-03-01&days=14")).counters).toEqual(
      response.counters,
    );
  });
  it("counts blocked occupied rooms once and turnover by latest arrival", async () => {
    const stay = await db.reservationRoom.findUniqueOrThrow({
      where: { id: fixtures["day-use"]! },
    });
    const room = rooms.find((value) => value.id === stay.roomId)!;
    const later = await db.reservationRoom.create({
      data: {
        reservationId,
        roomId: room.id,
        roomClassId: room.roomClassId,
        priceTypeId: stay.priceTypeId,
        status: "NO_SHOW",
        arrivalAt: instant("2026-12-13T18:00:00"),
        departureAt: instant("2026-12-13T23:00:00"),
      },
    });
    try {
      const before = await board();
      expect(
        Object.values(before.counters).reduce((sum, count) => sum + count, 0),
      ).toBe(44);
      expect(before.counters.NO_SHOW).toBe(2);
      for (const hkStatus of ["LOCKED", "OUT_OF_ORDER", "REPAIR"] as const) {
        await db.room.update({ where: { id: room.id }, data: { hkStatus } });
        const result = await board();
        expect(result.counters.LOCK).toBe(before.counters.LOCK + 1);
        expect(result.counters.NO_SHOW).toBe(before.counters.NO_SHOW - 1);
        expect(result.counters.EMPTY).toBe(before.counters.EMPTY);
        expect(
          Object.values(result.counters).reduce((sum, count) => sum + count, 0),
        ).toBe(44);
      }
    } finally {
      await db.room.update({
        where: { id: room.id },
        data: { hkStatus: room.hkStatus },
      });
      await db.reservationRoom.update({
        where: { id: later.id },
        data: { status: "CANCELLED" },
      });
    }
  });
  it("uses room-specific deposits only for that room, group deposits for every room", async () => {
    const response = await board();
    expect(
      response.segments.find(
        (row) => row.reservationRoomId === fixtures.CONFIRMED,
      )?.status,
    ).toBe("CONFIRMED");
    for (const name of ["group", "group-sibling"])
      expect(
        response.segments.find(
          (row) => row.reservationRoomId === fixtures[name],
        ),
      ).toMatchObject({ label: "Tour group", status: "DEPOSITED" });
  });
  it("honors showGuestName and label fallbacks", async () => {
    expect(
      (await board()).segments.find(
        (row) => row.reservationRoomId === fixtures.guest,
      )?.label,
    ).toBe("Private Guest");
    await db.reservation.update({
      where: { id: reservationId },
      data: { showGuestName: false },
    });
    expect(JSON.stringify(await board())).not.toContain("Private Guest");
    expect(
      (await board()).segments.find(
        (row) => row.reservationRoomId === fixtures.guest,
      )?.label,
    ).toBe("Booker");
    const company = await db.company.findFirstOrThrow();
    await db.reservation.update({
      where: { id: reservationId },
      data: { companyId: company.id },
    });
    expect(
      (await board()).segments.find(
        (row) => row.reservationRoomId === fixtures.guest,
      ),
    ).toMatchObject({ label: company.name, companyName: company.name });
    await db.reservation.update({
      where: { id: reservationId },
      data: { companyId: null, bookerName: null },
    });
    expect(
      (await board()).segments.find(
        (row) => row.reservationRoomId === fixtures.guest,
      )?.label,
    ).toBe(prefix);
  });
  it("documents query parameters, response and cookie security", async () => {
    const response = await request(app.getHttpServer())
      .get("/api/docs-json")
      .expect(200);
    const operation = response.body.paths["/api/v1/frontdesk/board"].get;
    expect(
      operation.parameters.map((value: { name: string }) => value.name).sort(),
    ).toEqual(["days", "from"]);
    expect(operation.security).toEqual([{ cookie: [] }]);
    expect(
      operation.responses["200"].content["application/json"].schema.properties,
    ).toHaveProperty("segments");
  });
  it("serves 44 rooms x 31 days with 1,364 bars below one second and 50 SQL statements", async () => {
    expect(
      await db.reservationRoom.count({
        where: { reservationId: performanceReservationId },
      }),
    ).toBe(1364);
    const measurements: number[] = [];
    const statements: number[] = [];
    for (let index = 0; index < 3; index++) {
      sqlCount = 0;
      const start = performance.now();
      const response = await board("from=2027-01-01&days=31");
      measurements.push(performance.now() - start);
      statements.push(sqlCount);
      expect(sqlCount).toBeLessThan(50);
      expect(response.rooms).toHaveLength(44);
      expect(response.segments).toHaveLength(1364);
    }
    console.info(
      `BE-04 board HTTP + contract parse, 1364 bars: ${measurements.map((value) => value.toFixed(1)).join(", ")} ms`,
    );
    console.info(
      `BE-13 board SQL statements per request: ${statements.join(", ")}`,
    );
    expect(Math.max(...measurements)).toBeLessThan(1000);
  });
});

describe("BE-18 board visibility and group labels", () => {
  it("keeps hidden in-window bookings, drops empty/cancelled/outside rooms and ignores all hidden counters", async () => {
    const baseline = await board();
    const ids = ["CONFIRMED", "cancelled", "right-edge"].map(
      (name) => fixtures[name]!,
    );
    const rows = await db.reservationRoom.findMany({
      where: { id: { in: ids } },
    });
    const empty = rooms.find(
      (room) =>
        !baseline.segments.some((segment) => segment.roomId === room.id) &&
        !rows.some((row) => row.roomId === room.id),
    )!;
    const hiddenIds = [...rows.map((row) => row.roomId!), empty.id];
    await db.room.updateMany({
      where: { id: { in: hiddenIds } },
      data: { hidden: true },
    });
    try {
      const result = await board();
      const occupiedId = rows.find(
        (row) => row.id === fixtures.CONFIRMED,
      )!.roomId;
      expect(result.rooms.some((room) => room.roomId === occupiedId)).toBe(
        true,
      );
      expect(
        result.segments.some(
          (segment) => segment.reservationRoomId === fixtures.CONFIRMED,
        ),
      ).toBe(true);
      for (const id of hiddenIds.filter((id) => id !== occupiedId))
        expect(result.rooms.some((room) => room.roomId === id)).toBe(false);
      expect(Object.values(result.counters).reduce((a, b) => a + b, 0)).toBe(
        40,
      );
      expect(
        (await board("from=2027-03-01&days=14")).rooms.some((room) =>
          hiddenIds.includes(room.roomId),
        ),
      ).toBe(false);
    } finally {
      await db.room.updateMany({
        where: { id: { in: hiddenIds } },
        data: { hidden: false },
      });
    }
  });

  it("falls back from group name to room guest, reservation representative, booker and code", async () => {
    const row = await db.reservationRoom.findUniqueOrThrow({
      where: { id: fixtures.group! },
      include: { reservation: true },
    });
    const siblingId = fixtures["group-sibling"]!;
    const roomGuest = await db.guest.create({
      data: { fullName: "Room guest" },
    });
    const representative = await db.guest.create({
      data: { fullName: "Reservation representative" },
    });
    const label = async () =>
      (await board()).segments.find(
        (segment) => segment.reservationRoomId === row.id,
      )!.label;
    try {
      await db.reservation.update({
        where: { id: row.reservationId },
        data: {
          groupName: "  ",
          bookerName: "Group booker",
          showGuestName: false,
        },
      });
      expect(await label()).toBe("Group booker");
      await db.reservationGuest.create({
        data: {
          reservationRoomId: siblingId,
          guestId: representative.id,
          isRepresentative: true,
        },
      });
      expect(await label()).toBe("Reservation representative");
      await db.reservationGuest.create({
        data: {
          reservationRoomId: row.id,
          guestId: roomGuest.id,
          isRepresentative: false,
        },
      });
      expect(await label()).toBe("Room guest");
      await db.reservation.update({
        where: { id: row.reservationId },
        data: { groupName: "Named group" },
      });
      expect(await label()).toBe("Named group");
      await db.reservationGuest.deleteMany({
        where: { guestId: { in: [roomGuest.id, representative.id] } },
      });
      await db.reservation.update({
        where: { id: row.reservationId },
        data: { groupName: null, bookerName: " " },
      });
      expect(await label()).toBe(row.reservation.code);
    } finally {
      await db.reservationGuest.deleteMany({
        where: { guestId: { in: [roomGuest.id, representative.id] } },
      });
      await db.guest.deleteMany({
        where: { id: { in: [roomGuest.id, representative.id] } },
      });
      await db.reservation.update({
        where: { id: row.reservationId },
        data: {
          groupName: row.reservation.groupName,
          bookerName: row.reservation.bookerName,
          showGuestName: row.reservation.showGuestName,
        },
      });
    }
  });
});
