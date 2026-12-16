import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import {
  OneHotelSyncRun,
  OneHotelSyncBatchResponse,
  OneHotelSyncStatus,
  BoardResponse,
  AvailabilityResponse,
  type OneHotelBooking,
} from "@tpn/contracts";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CodeSequenceService, formatCode } from "../src/code-sequence.service";
import { AppModule } from "../src/app.module";
import { AuthService } from "../src/auth/auth.service";
import { PrismaService } from "../src/prisma.module";
import { configureApp } from "../src/bootstrap";
import { databaseAdapter } from "../src/database";
import { seedPassword } from "../prisma/seed";

const db = new PrismaClient({
  adapter: databaseAdapter(process.env.TEST_DATABASE_URL!),
});
const base = "/api/v1/onehotel-sync";
const today = "2046-01-02";
const numbers = ["BE17-1", "BE17-2", "BE17-3"];
let app: INestApplication,
  cookie: string,
  staffCookie: string,
  user: string,
  classId: string,
  companyId: string;
let counter = 0;
let sequences: Awaited<ReturnType<typeof db.codeSequence.findMany>> = [];
const post = (path: string, data: object, auth = cookie) =>
  request(app.getHttpServer())
    .post(`${base}/${path}`)
    .set("Cookie", auth)
    .send(data);
const getStatus = () =>
  request(app.getHttpServer()).get(`${base}/status`).set("Cookie", cookie);
const start = async () =>
  OneHotelSyncRun.parse(
    (await post("runs", { trigger: "MANUAL", syncFrom: today }).expect(201))
      .body,
  );
const batch = async (id: string, bookings: OneHotelBooking[]) =>
  OneHotelSyncBatchResponse.parse(
    (await post(`runs/${id}/batches`, { bookings }).expect(200)).body,
  );
const finish = async (
  id: string,
  complete = false,
  status: "SUCCESS" | "FAILED" = "SUCCESS",
) =>
  OneHotelSyncRun.parse(
    (await post(`runs/${id}/finish`, { status, complete }).expect(200)).body,
  );
const ingest = async (bookings: OneHotelBooking[]) => {
  const run = await start();
  const result = await batch(run.id, bookings);
  await finish(run.id);
  return result;
};
const plus = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
function booking(overrides: Partial<OneHotelBooking> = {}): OneHotelBooking {
  const index = ++counter;
  const from = plus(today, index * 14);
  return {
    reservationId: `BE17-${index}`,
    code: `BE17-W${index}`,
    groupCode: null,
    createdDate: today,
    createdBy: "Fake staff",
    company: null,
    guestName: "Fake guest",
    bookerName: "Fake booker",
    arrivalDate: from,
    departureDate: plus(from, 3),
    roomCount: 1,
    nights: 3,
    rate: 463917,
    amount: 1391751,
    status: "Chưa xếp phòng",
    hasDeposit: false,
    currency: "VND",
    roomClassName: "Fake class",
    note: null,
    assignments: [
      {
        cellId: `cell-${index}`,
        roomNumber: numbers[0]!,
        from,
        nights: 3,
        statusClass: "bg-green",
        resStatus: "1",
      },
    ],
    ...overrides,
  };
}
const stays = (b: OneHotelBooking) =>
  db.reservationRoom.findMany({
    where: { reservation: { legacyCode: `OH:${b.reservationId}` } },
    orderBy: { arrivalAt: "asc" },
    include: {
      roomNightReservationRoomIdRecords: true,
      reservationGuestReservationRoomIdRecords: { include: { guest: true } },
      reservation: true,
    },
  });
const portal = async (
  id: string,
  number: string,
  from: string,
  to: string | null = null,
) => {
  const started = await request(app.getHttpServer())
    .post("/api/v1/portal-sync/runs")
    .set("Cookie", cookie)
    .send({ trigger: "MANUAL" })
    .expect(201);
  const result = await request(app.getHttpServer())
    .post(`/api/v1/portal-sync/runs/${started.body.id}/batches`)
    .set("Cookie", cookie)
    .send({
      kind: "VN",
      rows: [
        {
          id: `BE17-${id}`,
          hoTen: `Fake portal ${id}`,
          soPhong: number,
          ngayDenCslt: `${from}T14:00:00+07:00`,
          ngayDiDuKien: `${plus(from, 3)}T12:00:00+07:00`,
          ngayDiCslt: to ? `${to}T12:00:00+07:00` : null,
        },
      ],
    })
    .expect(200);
  await request(app.getHttpServer())
    .post(`/api/v1/portal-sync/runs/${started.body.id}/finish`)
    .set("Cookie", cookie)
    .send({ status: "SUCCESS" })
    .expect(200);
  return result.body;
};
beforeAll(async () => {
  sequences = await db.codeSequence.findMany();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${today}T00:30:00+07:00`));
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  const auth = app.get(AuthService);
  cookie = `tpn_session=${(await auth.login({ username: "admin", password: seedPassword() })).token}`;
  staffCookie = `tpn_session=${(await auth.login({ username: "hoa", password: seedPassword() })).token}`;
  user = (await db.user.findUniqueOrThrow({ where: { username: "admin" } })).id;
  classId = (
    await db.roomClass.create({
      data: { code: "BE17-FAKE", name: "Fake class", rackRateVnd: 463917 },
    })
  ).id;
  companyId = (
    await db.company.create({ data: { code: "BE17-CO", name: "Fake company" } })
  ).id;
  for (const number of numbers)
    await db.room.create({ data: { number, floor: 1, roomClassId: classId } });
});
afterAll(async () => {
  await app?.close();
  vi.useRealTimers();
  const rr = await db.reservationRoom.findMany({
    where: { roomClassId: classId },
  });
  const ids = rr.map((r) => r.id);
  const parents = await db.reservation.findMany({
    where: {
      OR: [
        { legacyCode: { startsWith: "OH:BE17-" } },
        { reservationRoomReservationIdRecords: { some: { id: { in: ids } } } },
        { code: { startsWith: "BE17-" } },
      ],
    },
  });
  const parentIds = parents.map((r) => r.id);
  await db.oneHotelBookingSnapshot.deleteMany({
    where: { reservationId: { startsWith: "BE17-" } },
  });
  await db.oneHotelSyncRun.deleteMany({
    where: {
      startedBy: {
        in: [
          user,
          (await db.user.findUniqueOrThrow({ where: { username: "hoa" } })).id,
        ],
      },
    },
  });
  await db.portalDeclaration.deleteMany({
    where: { portalId: { startsWith: "BE17-" } },
  });
  await db.portalSyncRun.deleteMany({ where: { startedBy: user } });
  await db.residenceDeclaration.deleteMany({
    where: { reservationGuest: { reservationRoomId: { in: ids } } },
  });
  await db.reservationGuest.deleteMany({
    where: { reservationRoomId: { in: ids } },
  });
  // Financial cleanup is restricted to the isolated, disposable test schema.
  expect(
    new URL(process.env.TEST_DATABASE_URL!).searchParams.get("schema"),
  ).toMatch(/^t_\d+_[a-f0-9]+$/);
  await db.$executeRaw`TRUNCATE invoice, deposit CASCADE`;
  await db.roomNight.deleteMany({ where: { reservationRoomId: { in: ids } } });
  await db.reservationRoom.deleteMany({ where: { id: { in: ids } } });
  await db.reservation.deleteMany({ where: { id: { in: parentIds } } });
  await db.guest.deleteMany({
    where: {
      OR: [
        { legacyCode: { startsWith: "OH:BE17-" } },
        { legacyCode: { startsWith: "KBTT:VN:BE17-" } },
      ],
    },
  });
  await db.room.deleteMany({ where: { number: { in: numbers } } });
  if (classId) await db.roomClass.delete({ where: { id: classId } });
  if (companyId) await db.company.delete({ where: { id: companyId } });
  for (const sequence of sequences)
    await db.codeSequence.update({
      where: { id: sequence.id },
      data: { nextValue: sequence.nextValue },
    });
  await db.$disconnect();
});

describe("BE-17 One Hotel HTTP + isolated PostgreSQL", () => {
  it("requires auth, validates contracts and uses the Vietnam business date", async () => {
    for (const [method, path] of [
      ["get", "status"],
      ["post", "runs"],
      ["post", `runs/${randomUUID()}/batches`],
      ["post", `runs/${randomUUID()}/finish`],
    ] as const)
      await request(app.getHttpServer())
        [method](`${base}/${path}`)
        .send({})
        .expect(401);
    const initial = OneHotelSyncStatus.parse(
      (await getStatus().expect(200)).body,
    );
    expect(initial).toMatchObject({
      syncFrom: today,
      lastRun: null,
      activeImported: 0,
      intervalMinutes: 60,
    });
    await post("runs", { trigger: "BAD", syncFrom: today }).expect(400);
    await post("runs", { trigger: "MANUAL", syncFrom: "2046-01-01" }).expect(
      400,
    );
    const run = OneHotelSyncRun.parse(
      (
        await post(
          "runs",
          { trigger: "AUTO", syncFrom: today },
          staffCookie,
        ).expect(201)
      ).body,
    );
    await post(`runs/${run.id}/batches`, { bookings: [{}] }).expect(400);
    await post(`runs/${run.id}/batches`, {
      bookings: Array.from({ length: 201 }, () => booking()),
    }).expect(400);
    await post("runs/not-a-uuid/batches", { bookings: [] }).expect(400);
    await post(`runs/${randomUUID()}/batches`, { bookings: [] }).expect(404);
    await post(`runs/${randomUUID()}/finish`, { status: "SUCCESS" }).expect(
      404,
    );
    await post(
      `runs/${run.id}/finish`,
      { status: "SUCCESS" },
      staffCookie,
    ).expect(200);
    await post(`runs/${run.id}/batches`, { bookings: [] }).expect(409);
    await post(`runs/${run.id}/finish`, { status: "SUCCESS" }).expect(409);
  });

  it("imports an individual, two-room group and separate multi-window assignments idempotently", async () => {
    const individual = booking({
      company: "FAKE COMPANY",
      hasDeposit: true,
      note: "Source note",
    });
    const group = booking({ groupCode: "BE17-G", roomCount: 2 });
    group.assignments.push({
      ...group.assignments[0]!,
      roomNumber: numbers[1]!,
    });
    const windows = booking();
    windows.assignments.push({
      ...windows.assignments[0]!,
      from: plus(windows.arrivalDate, 90),
      nights: 2,
    });
    const payload = [individual, group, windows];
    const run = await start();
    expect(await batch(run.id, payload)).toMatchObject({
      received: 3,
      created: 3,
      updated: 0,
      skipped: [],
    });
    const before = await db.roomNight.count();
    expect(await batch(run.id, payload)).toMatchObject({
      created: 0,
      updated: 0,
      skipped: [],
    });
    expect(await db.roomNight.count()).toBe(before);
    const rooms = await stays(group);
    expect(rooms).toHaveLength(2);
    expect(
      new Set(
        rooms.flatMap((r) =>
          r.reservationGuestReservationRoomIdRecords.map((g) => g.guestId),
        ),
      ).size,
    ).toBe(1);
    expect(await stays(windows)).toHaveLength(2);
    const room = (await stays(individual))[0]!;
    expect(room.reservation).toMatchObject({
      code: individual.code,
      companyId,
      confirmed: true,
    });
    expect(room.reservation.note).toContain("One Hotel");
    expect(room).toMatchObject({
      status: "CONFIRMED",
      fixedPrice: true,
      roomClassId: classId,
    });
    expect(
      room.roomNightReservationRoomIdRecords.map((n) => n.priceVnd),
    ).toEqual([463917n, 463917n, 463917n]);
    expect(
      await db.invoice.count({ where: { reservationId: room.reservationId } }),
    ).toBe(0);
    expect(
      await db.deposit.count({ where: { reservationId: room.reservationId } }),
    ).toBe(0);
    expect(await finish(run.id)).toMatchObject({
      received: 6,
      created: 3,
      updated: 0,
      skipped: 0,
    });
  });

  it("skips before-boundary, unknown, unassigned, invalid and source-cancelled bookings", async () => {
    const early = booking({
      arrivalDate: "2046-01-01",
      departureDate: "2046-01-05",
    });
    const earlyCell = booking();
    earlyCell.assignments[0]!.from = "2046-01-01";
    const unknown = booking();
    unknown.assignments[0]!.roomNumber = "UNKNOWN";
    const none = booking({ assignments: [] });
    const invalid = booking({ currency: "USD" });
    const cancelled = booking({ status: "Hủy" });
    const checkedOut = booking({ status: "Đã checkout" });
    const badDate = booking();
    badDate.assignments[0]!.from = "2046-02-30";
    const response = await ingest([
      early,
      earlyCell,
      unknown,
      none,
      invalid,
      cancelled,
      checkedOut,
      badDate,
    ]);
    expect(response.created).toBe(0);
    expect(response.skipped.map((s) => s.reason)).toEqual([
      "BEFORE_SYNC_FROM",
      "BEFORE_SYNC_FROM",
      "UNKNOWN_ROOM",
      "NO_ASSIGNMENT",
      "INVALID",
      "INVALID",
      "INVALID",
      "INVALID",
    ]);
  });

  it("maps purple/blue cells to IN_HOUSE and retains unknown company as a note", async () => {
    for (const css of ["bg-purple extra", "bg-blue"]) {
      const b = booking({ company: "Unknown company" });
      b.assignments[0]!.statusClass = css;
      expect((await ingest([b])).created).toBe(1);
      const room = (await stays(b))[0]!;
      expect(room.status).toBe("IN_HOUSE");
      expect(room.checkedInAt).toEqual(room.arrivalAt);
      expect(room.reservation.note).toContain("Unknown company");
      expect(room.reservation.companyId).toBeNull();
    }
  });

  it("falls back to the normal code sequence on a display-code collision", async () => {
    const first = booking(),
      second = booking({ code: first.code });
    expect((await ingest([first, second])).created).toBe(2);
    const a = (await stays(first))[0]!,
      b = (await stays(second))[0]!;
    expect(a.reservation.code).toBe(first.code);
    expect(b.reservation.code).toMatch(/^W\d+$/);
    expect(a.reservationId).not.toBe(b.reservationId);
    const group = booking({ groupCode: "BE17-CODE-G1", roomCount: 2 });
    const secondGroup = booking({
      code: group.code,
      groupCode: "BE17-CODE-G2",
      roomCount: 2,
    });
    expect((await ingest([group, secondGroup])).created).toBe(2);
    expect((await stays(secondGroup))[0]!.reservation.code).toMatch(
      /^B[0-9]+$/,
    );
  });

  it("reserves imported W/B codes in the normal manual-booking counters", async () => {
    for (const prefix of ["W", "B"] as const) {
      const sequence = await db.codeSequence.findUniqueOrThrow({
        where: { prefix },
      });
      const value = sequence.nextValue + 7n;
      const b = booking({ code: formatCode(prefix, value) });
      expect((await ingest([b])).created).toBe(1);
      expect((await stays(b))[0]!.reservation.code).toBe(b.code);
      expect(await app.get(CodeSequenceService).next(prefix)).toBe(
        formatCode(prefix, value + 1n),
      );
    }
  });

  it("updates untouched dates, room, rate and status using a stable cell ID", async () => {
    const b = booking();
    await ingest([b]);
    const old = (await stays(b))[0]!;
    b.rate = 500001;
    b.bookerName = "New booker";
    b.assignments[0] = {
      ...b.assignments[0]!,
      roomNumber: numbers[1]!,
      from: plus(b.arrivalDate, 1),
      nights: 2,
      statusClass: "bg-purple",
    };
    expect(await ingest([b])).toMatchObject({ updated: 1, skipped: [] });
    const current = (await stays(b))[0]!;
    expect(current.id).toBe(old.id);
    expect(current.status).toBe("IN_HOUSE");
    expect(current.legacyCode).toBe(
      `OH:${b.reservationId}:${numbers[1]}:${plus(b.arrivalDate, 1)}`,
    );
    expect(current.reservation.bookerName).toBe("New booker");
    expect(
      current.roomNightReservationRoomIdRecords.map((n) => n.priceVnd),
    ).toEqual([500001n, 500001n]);
    expect((await ingest([b])).updated).toBe(0);
  });

  it("preserves staff edits to room, nights, guest and parent", async () => {
    for (const edit of ["room", "night", "guest", "parent"] as const) {
      const b = booking();
      await ingest([b]);
      const room = (await stays(b))[0]!;
      if (edit === "room")
        await db.reservationRoom.update({
          where: { id: room.id },
          data: { adults: 5 },
        });
      if (edit === "night")
        await db.roomNight.update({
          where: { id: room.roomNightReservationRoomIdRecords[0]!.id },
          data: { priceVnd: 77 },
        });
      if (edit === "guest")
        await db.guest.update({
          where: {
            id: room.reservationGuestReservationRoomIdRecords[0]!.guestId,
          },
          data: { fullName: "Staff changed" },
        });
      if (edit === "parent")
        await db.reservation.update({
          where: { id: room.reservationId },
          data: { note: "Staff changed" },
        });
      const before = await stays(b);
      b.rate = 900000;
      expect((await ingest([b])).updated).toBe(0);
      expect(await stays(b)).toEqual(before);
    }
  });

  it("soft-cancels removed assignments and preserves their history", async () => {
    const b = booking({ roomCount: 2 });
    b.assignments.push({ ...b.assignments[0]!, roomNumber: numbers[1]! });
    await ingest([b]);
    b.assignments.pop();
    expect((await ingest([b])).updated).toBe(1);
    const rooms = await stays(b);
    expect(rooms).toHaveLength(2);
    expect(rooms.filter((r) => r.status === "CANCELLED")).toHaveLength(1);
    expect(
      rooms.every((r) => r.roomNightReservationRoomIdRecords.length === 3),
    ).toBe(true);
  });

  it("counts adding an assignment once and updates a single assignment whose cell ID changes", async () => {
    const b = booking();
    expect((await ingest([b])).created).toBe(1);
    b.assignments.push({ ...b.assignments[0]!, roomNumber: numbers[1]! });
    expect(await ingest([b])).toMatchObject({
      created: 0,
      updated: 1,
      skipped: [],
    });
    expect(await stays(b)).toHaveLength(2);
    const single = booking();
    await ingest([single]);
    const id = (await stays(single))[0]!.id;
    single.assignments[0] = {
      ...single.assignments[0]!,
      cellId: "replacement-cell",
      roomNumber: numbers[2]!,
      from: plus(single.arrivalDate, 1),
    };
    expect(await ingest([single])).toMatchObject({ updated: 1, skipped: [] });
    expect((await stays(single))[0]!.id).toBe(id);
  });

  it("protects a stay with a staff deposit from re-pricing and disappearance cancellation", async () => {
    const b = booking();
    await ingest([b]);
    const stay = (await stays(b))[0]!;
    const method = await db.paymentMethod.findUniqueOrThrow({
      where: { code: "CASH" },
    });
    await db.deposit.create({
      data: {
        code: "BE17-DEPOSIT",
        reservationId: stay.reservationId,
        reservationRoomId: stay.id,
        amount: 100000,
        currencyCode: "VND",
        paymentMethodId: method.id,
        cashierId: user,
        createdBy: user,
      },
    });
    b.rate = 700000;
    expect((await ingest([b])).updated).toBe(0);
    const run = await start();
    await finish(run.id, true);
    expect((await stays(b))[0]).toMatchObject({ status: "CONFIRMED" });
    expect(
      (await stays(b))[0]!.roomNightReservationRoomIdRecords[0]!.priceVnd,
    ).toBe(463917n);
    expect(
      await db.deposit.count({ where: { reservationId: stay.reservationId } }),
    ).toBe(1);
  });

  it("can restore a source booking after importer-owned disappearance cancellation", async () => {
    const b = booking();
    await ingest([b]);
    const id = (await stays(b))[0]!.id;
    const run = await start();
    await finish(run.id, true);
    expect((await stays(b))[0]!.status).toBe("CANCELLED");
    expect(await ingest([b])).toMatchObject({
      created: 0,
      updated: 1,
      skipped: [],
    });
    expect((await stays(b))[0]).toMatchObject({
      id,
      status: "CONFIRMED",
      cancelledAt: null,
      cancelledBy: null,
      cancelReason: null,
    });
  });

  it("isolates a database failure and keeps raw snapshots and accurate counters", async () => {
    const bad = booking({ reservationId: "BE17-rollback" }),
      good = booking();
    await db.$executeRawUnsafe(
      `CREATE FUNCTION be17_reject_room() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.legacy_code LIKE 'OH:BE17-rollback:%' THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$`,
    );
    await db.$executeRawUnsafe(
      `CREATE TRIGGER be17_reject_room BEFORE INSERT ON reservation_room FOR EACH ROW EXECUTE FUNCTION be17_reject_room()`,
    );
    try {
      const run = await start();
      const result = await batch(run.id, [bad, good]);
      expect(result).toMatchObject({
        received: 2,
        created: 1,
        updated: 0,
        skipped: [{ code: bad.code, roomNumber: null, reason: "INVALID" }],
      });
      expect(await stays(bad)).toHaveLength(0);
      expect(
        await db.reservation.count({
          where: { legacyCode: "OH:BE17-rollback" },
        }),
      ).toBe(0);
      expect(
        await db.oneHotelBookingSnapshot.findUnique({
          where: { reservationId: bad.reservationId },
        }),
      ).toMatchObject({ localReservationId: null });
      expect(await finish(run.id)).toMatchObject({
        received: 2,
        created: 1,
        skipped: 1,
      });
    } finally {
      await db.$executeRawUnsafe(
        `DROP TRIGGER be17_reject_room ON reservation_room`,
      );
      await db.$executeRawUnsafe(`DROP FUNCTION be17_reject_room()`);
    }
  });

  it("rejects overlapping KBTT and manual hotel nights but accepts adjacent nights", async () => {
    const b = booking();
    await portal(
      "conflict",
      numbers[0]!,
      b.arrivalDate,
      plus(b.arrivalDate, 3),
    );
    expect((await ingest([b])).skipped[0]?.reason).toBe("KBTT_CONFLICT");
    const adjacent = booking({
      arrivalDate: plus(b.arrivalDate, 3),
      departureDate: plus(b.arrivalDate, 5),
    });
    adjacent.assignments[0]!.from = adjacent.arrivalDate;
    adjacent.assignments[0]!.nights = 2;
    expect((await ingest([adjacent])).created).toBe(1);
    const manual = booking();
    const method = await db.paymentMethod.findUniqueOrThrow({
      where: { code: "CASH" },
    });
    const price = await db.priceType.findUniqueOrThrow({
      where: { code: "CB" },
    });
    const room = await db.room.findUniqueOrThrow({
      where: { number: numbers[0] },
    });
    await db.reservation.create({
      data: {
        code: "BE17-manual",
        currencyCode: "VND",
        paymentMethodId: method.id,
        reservationRoomReservationIdRecords: {
          create: {
            roomClassId: classId,
            roomId: room.id,
            priceTypeId: price.id,
            status: "CONFIRMED",
            arrivalAt: new Date(`${manual.arrivalDate}T20:00:00+07:00`),
            departureAt: new Date(
              `${plus(manual.arrivalDate, 2)}T12:00:00+07:00`,
            ),
          },
        },
      },
    });
    expect((await ingest([manual])).skipped[0]?.reason).toBe("ROOM_CONFLICT");
    const afterManual = booking({
      arrivalDate: plus(manual.arrivalDate, 2),
      departureDate: plus(manual.arrivalDate, 4),
    });
    afterManual.assignments[0]!.from = afterManual.arrivalDate;
    afterManual.assignments[0]!.nights = 2;
    expect(await ingest([afterManual])).toMatchObject({
      created: 1,
      skipped: [],
    });
  });

  it("lets KBTT supersede an OH room and does not resurrect it on re-sync", async () => {
    const b = booking();
    await ingest([b]);
    const room = (await stays(b))[0]!;
    const result = await portal(
      "priority",
      numbers[0]!,
      b.arrivalDate,
      plus(b.arrivalDate, 3),
    );
    expect(result.staysCreated).toBe(1);
    expect(result.skipped).toEqual([]);
    const cancelled = await db.reservationRoom.findUniqueOrThrow({
      where: { id: room.id },
    });
    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      cancelReason: "Thay bởi KBTT",
      cancelledBy: user,
    });
    expect((await stays(b))[0]!.roomNightReservationRoomIdRecords).toHaveLength(
      3,
    );
    await ingest([b]);
    expect((await stays(b))[0]!.status).toBe("CANCELLED");
  });

  it("shows future OH occupancy in board and availability", async () => {
    const b = booking();
    await ingest([b]);
    const stay = (await stays(b))[0]!;
    const board = BoardResponse.parse(
      (
        await request(app.getHttpServer())
          .get("/api/v1/frontdesk/board")
          .set("Cookie", cookie)
          .query({ from: b.arrivalDate, days: 14 })
          .expect(200)
      ).body,
    );
    expect(board.segments.some((s) => s.reservationRoomId === stay.id)).toBe(
      true,
    );
    const available = AvailabilityResponse.parse(
      (
        await request(app.getHttpServer())
          .get("/api/v1/availability")
          .set("Cookie", cookie)
          .query({
            from: b.arrivalDate,
            to: b.departureDate,
            roomClassId: classId,
          })
          .expect(200)
      ).body,
    );
    expect(available.byClass[0]).toMatchObject({ total: 3, free: 2 });
  });

  it("cancels only missing untouched future CONFIRMED stays on a complete successful run", async () => {
    const missing = booking(),
      edited = booking(),
      inHouse = booking(),
      seenInvalid = booking();
    inHouse.assignments[0]!.statusClass = "bg-blue";
    await ingest([missing, edited, inHouse, seenInvalid]);
    const changed = (await stays(edited))[0]!;
    await db.reservationRoom.update({
      where: { id: changed.id },
      data: { adults: 8 },
    });
    const partial = await start();
    await finish(partial.id, false);
    expect((await stays(missing))[0]!.status).toBe("CONFIRMED");
    const failed = await start();
    await finish(failed.id, true, "FAILED");
    expect((await stays(missing))[0]!.status).toBe("CONFIRMED");
    const complete = await start();
    seenInvalid.currency = "USD";
    await batch(complete.id, [seenInvalid]);
    const finished = await finish(complete.id, true);
    expect(finished.cancelled).toBeGreaterThan(0);
    expect((await stays(missing))[0]).toMatchObject({
      status: "CANCELLED",
      cancelReason: "Không còn trên One Hotel",
    });
    expect((await stays(edited))[0]!.status).toBe("CONFIRMED");
    expect((await stays(inHouse))[0]!.status).toBe("IN_HOUSE");
    expect((await stays(seenInvalid))[0]!.status).toBe("CONFIRMED");
  });

  it("keeps seen membership when concurrent runs update the same snapshot", async () => {
    const b = booking();
    await ingest([b]);
    const a = await start(),
      c = await start();
    await batch(a.id, [b]);
    await batch(c.id, [b]);
    await finish(a.id, true);
    expect((await stays(b))[0]!.status).toBe("CONFIRMED");
    await finish(c.id, true);
    expect((await stays(b))[0]!.status).toBe("CONFIRMED");
  });

  it("expires stale runs and rejects subsequent batch/finish requests", async () => {
    const run = await start();
    await db.oneHotelSyncRun.update({
      where: { id: run.id },
      data: { startedAt: new Date(Date.now() - 31 * 60000) },
    });
    await getStatus().expect(200);
    expect(
      await db.oneHotelSyncRun.findUnique({ where: { id: run.id } }),
    ).toMatchObject({ status: "FAILED", error: "SYNC_TIMEOUT" });
    await post(`runs/${run.id}/batches`, { bookings: [] }).expect(409);
    await post(`runs/${run.id}/finish`, { status: "SUCCESS" }).expect(409);
    const status = OneHotelSyncStatus.parse(
      (await getStatus().expect(200)).body,
    );
    expect(status.lastSuccessAt).not.toBeNull();
  });

  it("accepts a contract-sized batch larger than the default JSON body limit", async () => {
    const bookings = Array.from({ length: 200 }, () =>
      booking({ assignments: [], note: "x".repeat(600) }),
    );
    const result = await ingest(bookings);
    expect(result.received).toBe(200);
    expect(result.skipped).toHaveLength(200);
  });
});

it.each(["code", "rooms", "assignments"])(
  "BE-18 imports and refreshes group guest names (%s), preserves staff names and fills empty names",
  async (source) => {
    const b = booking();
    if (source === "code") b.code = `G${b.code}`;
    if (source === "rooms") b.roomCount = 2;
    if (source === "assignments")
      b.assignments.push({
        ...b.assignments[0]!,
        cellId: `${b.reservationId}-second`,
        roomNumber: numbers[1]!,
      });
    b.guestName = "First group guest";
    expect((await ingest([b])).created).toBe(1);
    let parent = (await stays(b))[0]!.reservation;
    expect(parent).toMatchObject({ kind: "GROUP", groupName: b.guestName });
    b.guestName = "Updated group guest";
    expect((await ingest([b])).updated).toBe(1);
    parent = (await stays(b))[0]!.reservation;
    expect(parent.groupName).toBe(b.guestName);
    await db.reservation.update({
      where: { id: parent.id },
      data: { groupName: "Staff group name" },
    });
    b.guestName = "Another source name";
    await ingest([b]);
    await ingest([b]);
    expect((await stays(b))[0]!.reservation.groupName).toBe("Staff group name");
    await db.reservation.update({
      where: { id: parent.id },
      data: { groupName: " " },
    });
    await ingest([b]);
    expect((await stays(b))[0]!.reservation.groupName).toBe(b.guestName);
  },
);
