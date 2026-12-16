import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Test } from "@nestjs/testing";
import { type INestApplication } from "@nestjs/common";
import { Prisma, PrismaClient } from "@prisma/client";
import {
  PortalSyncRun,
  PortalSyncBatchResponse,
  PortalSyncStatus,
  PortalDeclarationPage,
  BoardResponse,
  StayListResponse,
} from "@tpn/contracts";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { groupFailureReason } from "../src/portal-sync/portal-sync.helpers";
import { FinanceService } from "../src/finance/finance.service";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { databaseAdapter } from "../src/database";
import { seedPassword } from "../prisma/seed";

const db = new PrismaClient({
  adapter: databaseAdapter(process.env.TEST_DATABASE_URL!),
});
const base = "/api/v1/portal-sync";
let sequences: Awaited<ReturnType<typeof db.codeSequence.findMany>> = [];
const time = (day: string, hour = "10:00:00") => `${day}T${hour}+07:00`;
const roomNumbers = ["B16-1", "B16-2", "B16-3", "B16-4", "B16-5"];
let app: INestApplication,
  cookie: string,
  staffCookie: string,
  user: string,
  run: string,
  manualId: string,
  classId: string;
const row = (
  id: string,
  room: string,
  departed: string | null = "2043-01-04",
) => ({
  id,
  hoTen: `Fake KBTT ${id}`,
  soGiayTo: `TEST-BE16-${id}`,
  loaiGiayTo: 1,
  gioiTinh: "M",
  ngayThangNamSinh: "1991-02-03",
  soPhong: room,
  ngayDenCslt: time("2043-01-01"),
  ngayDiDuKien: time("2043-01-05"),
  ngayDiCslt: departed ? time(departed) : null,
  regDate: time("2043-01-01", "11:00:00"),
  lastUpdate: time("2043-01-02"),
  soDienThoai: "TEST-PHONE",
  anhCCTruoc: "never-store-image",
  nested: { imageFull: "never-store-image", noiDungXml: "never-store-xml" },
});
const vn = [
  row("v1", roomNumbers[0]!),
  row("v2", roomNumbers[0]!),
  row("v3", roomNumbers[1]!, null),
  row("v4", roomNumbers[1]!, null),
  row("v5", roomNumbers[2]!),
  row("v6", "UNKNOWN"),
  row("v7", roomNumbers[3]!, "2043-01-01"),
];
const foreign = [
  {
    ...row("f1", roomNumbers[0]!),
    soHoChieu: "TEST-PASSPORT-1",
    quocTich: "USA",
    regDate: time("2043-01-01", "09:00:00"),
  },
  {
    ...row("f2", roomNumbers[1]!, null),
    soHoChieu: "TEST-PASSPORT-2",
    quocTich: "FRA",
  },
  {
    ...row("f3", roomNumbers[4]!, "2043-01-03"),
    soHoChieu: "TEST-PASSPORT-3",
    quocTich: "GBR",
  },
];
const post = (path: string, body: object, auth = cookie) =>
  request(app.getHttpServer())
    .post(`${base}/${path}`)
    .set("Cookie", auth)
    .send(body);
const get = (path: string, q: object = {}) =>
  request(app.getHttpServer())
    .get(`${base}/${path}`)
    .set("Cookie", cookie)
    .query(q);
const counts = async () => ({
  reservations: await db.reservation.count(),
  rooms: await db.reservationRoom.count(),
  guests: await db.guest.count(),
  links: await db.reservationGuest.count(),
  residence: await db.residenceDeclaration.count(),
  invoices: await db.invoice.count(),
  payments: await db.invoicePayment.count(),
  lines: await db.invoiceLine.count(),
  nights: await db.roomNight.count(),
  declarations: await db.portalDeclaration.count(),
});
beforeAll(async () => {
  sequences = await db.codeSequence.findMany();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(time("2043-01-02"));
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  cookie = `tpn_session=${(await app.get(AuthService).login({ username: "admin", password: seedPassword() })).token}`;
  staffCookie = `tpn_session=${(await app.get(AuthService).login({ username: "hoa", password: seedPassword() })).token}`;
  user = (await db.user.findUniqueOrThrow({ where: { username: "admin" } })).id;
  classId = (
    await db.roomClass.create({
      data: { code: "BE16-FAKE", name: "Fake KBTT class", rackRateVnd: 320000 },
    })
  ).id;
  for (const number of roomNumbers)
    await db.room.create({ data: { number, floor: 1, roomClassId: classId } });
  const method = await db.paymentMethod.findUniqueOrThrow({
    where: { code: "CASH" },
  });
  const price = await db.priceType.findUniqueOrThrow({ where: { code: "CB" } });
  const reservation = await db.reservation.create({
    data: {
      code: `BE16-manual-${randomUUID()}`,
      currencyCode: "VND",
      paymentMethodId: method.id,
    },
  });
  manualId = reservation.id;
  const room = await db.room.findUniqueOrThrow({
    where: { number: roomNumbers[2] },
  });
  await db.reservationRoom.create({
    data: {
      reservationId: manualId,
      roomClassId: classId,
      roomId: room.id,
      priceTypeId: price.id,
      arrivalAt: new Date(time("2043-01-01")),
      departureAt: new Date(time("2043-01-04")),
      status: "IN_HOUSE",
      checkedInAt: new Date(time("2043-01-01")),
      reservationGuestReservationRoomIdRecords: {
        create: {
          isRepresentative: true,
          guest: {
            create: {
              fullName: "Fake Manual Guest",
              dob: new Date("1991-02-03"),
              idNumber: "TEST-BE16-v5",
              phone: "KEEP-MANUAL",
            },
          },
        },
      },
    },
  });
});
afterAll(async () => {
  await app?.close();
  vi.useRealTimers();
  const reservations = await db.reservation.findMany({
    where: {
      OR: [{ legacyCode: { startsWith: "KBTT:B16-" } }, { id: manualId }],
    },
    select: { id: true },
  });
  const ids = reservations.map((r) => r.id);
  const stays = await db.reservationRoom.findMany({
    where: { reservationId: { in: ids } },
    select: { id: true },
  });
  const stayIds = stays.map((r) => r.id);
  await db.portalDeclaration.deleteMany({
    where: { roomNumber: { in: roomNumbers } },
  });
  await db.portalSyncRun.deleteMany({ where: { startedBy: user } });
  await db.residenceDeclaration.deleteMany({
    where: { reservationGuest: { reservationRoomId: { in: stayIds } } },
  });
  await db.reservationGuest.deleteMany({
    where: { reservationRoomId: { in: stayIds } },
  });
  // Safe only inside the ephemeral t_<pid> schema; financial DELETE guards stay enabled.
  expect(new URL(process.env.TEST_DATABASE_URL!).pathname).toBe("/tpn_test");
  expect(
    new URL(process.env.TEST_DATABASE_URL!).searchParams.get("schema"),
  ).toMatch(/^t_\d+_[a-f0-9]+$/);
  await db.$executeRaw`TRUNCATE invoice CASCADE`;
  await db.roomNight.deleteMany({
    where: { reservationRoomId: { in: stayIds } },
  });
  await db.reservationRoom.deleteMany({ where: { id: { in: stayIds } } });
  await db.reservation.deleteMany({ where: { id: { in: ids } } });
  await db.guest.deleteMany({
    where: {
      OR: [
        { legacyCode: { startsWith: "KBTT:" } },
        { idNumber: "TEST-BE16-v5" },
      ],
    },
  });
  await db.room.deleteMany({ where: { number: { in: roomNumbers } } });
  if (classId) await db.roomClass.delete({ where: { id: classId } });
  for (const sequence of sequences)
    await db.codeSequence.update({
      where: { id: sequence.id },
      data: { nextValue: sequence.nextValue },
    });
  await db.$disconnect();
});
describe("BE-16 portal sync HTTP + test database (fake fixtures only)", () => {
  it("requires auth on all endpoints, validates contract bodies and allows front-desk staff", async () => {
    for (const [method, path] of [
      ["get", "status"],
      ["get", "declarations"],
      ["post", "runs"],
      ["post", `runs/${randomUUID()}/batches`],
      ["post", `runs/${randomUUID()}/finish`],
    ] as const)
      await request(app.getHttpServer())
        [method](`${base}/${path}`)
        .send({})
        .expect(401);
    await post("runs", { trigger: "BAD" }).expect(400);
    const started = PortalSyncRun.parse(
      (await post("runs", { trigger: "MANUAL" }, staffCookie).expect(201)).body,
    );
    await post(
      `runs/${started.id}/finish`,
      { status: "SUCCESS" },
      staffCookie,
    ).expect(200);
    await db.portalSyncRun.delete({ where: { id: started.id } });
    const status = PortalSyncStatus.parse(
      (await get("status").expect(200)).body,
    );
    expect(status).toMatchObject({
      lastRun: null,
      lastSuccessAt: null,
      fetchFrom: "2025-01-01",
      intervalMinutes: 60,
      counts: { VN: 0, FOREIGN: 0 },
    });
    run = PortalSyncRun.parse(
      (await post("runs", { trigger: "AUTO" }).expect(201)).body,
    ).id;
    await post(`runs/${run}/batches`, {
      kind: "VN",
      rows: [{ id: "bad" }],
    }).expect(400);
    await post(`runs/not-a-uuid/batches`, { kind: "VN", rows: [] }).expect(400);
    await get("declarations", { extra: "bad" }).expect(400);
    await get("declarations", { from: "2043-02-30" }).expect(400);
    await get("declarations", { from: "2043-03-01", to: "2043-02-01" }).expect(
      400,
    );
  });
  it("ingests ten VN/foreign rows, groups across batches, dedupes manual stay and strips images", async () => {
    const first = PortalSyncBatchResponse.parse(
      (await post(`runs/${run}/batches`, { kind: "VN", rows: vn }).expect(200))
        .body,
    );
    expect(first).toEqual({
      received: 7,
      created: 6,
      updated: 0,
      staysCreated: 3,
      skipped: [{ portalId: "v6", reason: "UNKNOWN_ROOM" }],
    });
    const second = PortalSyncBatchResponse.parse(
      (
        await post(`runs/${run}/batches`, {
          kind: "FOREIGN",
          rows: foreign,
        }).expect(200)
      ).body,
    );
    expect(second).toMatchObject({ created: 3, staysCreated: 1, skipped: [] });
    const stored = await db.portalDeclaration.findMany();
    expect(stored).toHaveLength(9);
    expect(JSON.stringify(stored)).not.toContain("never-store");
    expect(
      await db.reservation.count({
        where: { legacyCode: { startsWith: "KBTT:B16-" } },
      }),
    ).toBe(4);
    const manual = await db.portalDeclaration.findUniqueOrThrow({
      where: { kind_portalId: { kind: "VN", portalId: "v5" } },
      include: { reservationGuest: { include: { reservationRoom: true } } },
    });
    expect(manual.reservationGuest!.reservationRoom.reservationId).toBe(
      manualId,
    );
    expect(await db.invoice.count({ where: { reservationId: manualId } })).toBe(
      0,
    );
    expect(
      (await db.guest.findUniqueOrThrow({ where: { id: manual.guestId! } }))
        .phone,
    ).toBe("KEEP-MANUAL");
    expect(
      await db.residenceDeclaration.count({
        where: {
          status: "DECLARED",
          reservationGuest: { reservationRoom: { roomClassId: classId } },
        },
      }),
    ).toBe(9);
    const rep = await db.reservationGuest.findFirstOrThrow({
      where: {
        reservationRoom: { legacyCode: "KBTT:B16-1:2043-01-01" },
        isRepresentative: true,
      },
      include: { guest: true },
    });
    expect(rep.guest.legacyCode).toBe("KBTT:FOREIGN:f1");
    const payment = await db.invoicePayment.findFirstOrThrow({
      where: {
        invoice: { reservation: { legacyCode: "KBTT:B16-1:2043-01-01" } },
      },
      include: { invoice: true },
    });
    const payments = await db.invoicePayment.findMany({
      where: {
        invoice: { reservation: { legacyCode: { startsWith: "KBTT:B16-" } } },
      },
      orderBy: { amountVnd: "asc" },
    });
    expect(payments.map((p) => p.amountVnd)).toEqual([
      320000n,
      640000n,
      960000n,
    ]);
    expect(payment.note).toBe("KBTT");
    expect(payment.currencyCode).toBe("VND");
    expect(
      (
        await db.paymentMethod.findUniqueOrThrow({
          where: { id: payment.paymentMethodId },
        })
      ).code,
    ).toBe("CASH");
    expect(payment.amountVnd).toBe(960000n); // 320,000 VND x 3 nights, hand computed.
    expect(payment.invoice.paidAt.toISOString()).toBe(
      "2043-01-04T03:00:00.000Z",
    );
    const folio = await request(app.getHttpServer())
      .get(`/api/v1/reservations/${payment.invoice.reservationId}/folio`)
      .set("Cookie", cookie)
      .expect(200);
    expect(folio.body).toMatchObject({
      totalVnd: 960000,
      paidVnd: 960000,
      remainingVnd: 0,
    });
  });
  it("replaying the full fixture creates no records and reports no declaration updates", async () => {
    const before = await counts();
    for (const [kind, rows] of [
      ["VN", vn],
      ["FOREIGN", foreign],
    ] as const) {
      const result = PortalSyncBatchResponse.parse(
        (await post(`runs/${run}/batches`, { kind, rows }).expect(200)).body,
      );
      expect(result).toMatchObject({ created: 0, updated: 0, staysCreated: 0 });
    }
    expect(await counts()).toEqual(before);
  });
  it("shows KBTT in board/stay endpoints and cashier report", async () => {
    const board = await request(app.getHttpServer())
      .get("/api/v1/frontdesk/board")
      .query({ from: "2043-01-01", days: 14 })
      .set("Cookie", cookie)
      .expect(200);
    const stay = await db.reservationRoom.findUniqueOrThrow({
      where: { legacyCode: "KBTT:B16-2:2043-01-01" },
    });
    expect(
      BoardResponse.parse(board.body).segments.some(
        (s) => s.reservationRoomId === stay.id,
      ),
    ).toBe(true);
    const list = await request(app.getHttpServer())
      .get("/api/v1/stays")
      .query({ mode: "in-house", date: "2043-01-02", roomId: stay.roomId })
      .set("Cookie", cookie)
      .expect(200);
    expect(
      StayListResponse.parse(list.body).items.some(
        (s) => s.reservationRoomId === stay.id,
      ),
    ).toBe(true);
    const report = await request(app.getHttpServer())
      .get("/api/v1/reports/cashier")
      .query({ date: "2043-01-04" })
      .set("Cookie", cookie)
      .expect(200);
    expect(report.body.totals.paymentsVnd).toBe(960000);
  });
  it("filters/paginates declarations with reservation codes, sorted by arrival", async () => {
    const all = PortalDeclarationPage.parse(
      (
        await get("declarations", {
          from: "2043-01-01",
          to: "2043-01-01",
          pageSize: 2,
        }).expect(200)
      ).body,
    );
    expect(all.total).toBe(9);
    expect(all.items).toHaveLength(2);
    expect(all.items.every((r) => r.reservationCode)).toBe(true);
    expect(
      (
        await get("declarations", {
          kind: "FOREIGN",
          room: "B16-1",
          q: "TEST-PASSPORT",
          stayStatus: "CHECKED_OUT",
        }).expect(200)
      ).body.total,
    ).toBe(1);
    expect(
      (await get("declarations", { from: "2043-01-02" }).expect(200)).body
        .total,
    ).toBe(0);
  });
  it("updates departure/payment without duplication, shortens stay, ignores older payloads", async () => {
    const before = await db.invoicePayment.count();
    const changed = foreign.map((r) => ({
      ...r,
      ...(r.id === "f1"
        ? { ngayDiCslt: time("2043-01-06"), lastUpdate: time("2043-01-03") }
        : {}),
    }));
    await post(`runs/${run}/batches`, {
      kind: "FOREIGN",
      rows: changed,
    }).expect(200);
    const payment = () =>
      db.invoicePayment.findFirstOrThrow({
        where: {
          invoice: { reservation: { legacyCode: "KBTT:B16-1:2043-01-01" } },
        },
      });
    expect((await payment()).amountVnd).toBe(1600000n);
    expect(await db.invoicePayment.count()).toBe(before);
    await post(`runs/${run}/batches`, {
      kind: "FOREIGN",
      rows: foreign,
    }).expect(200);
    expect((await payment()).amountVnd).toBe(1600000n);
    changed[0]!.ngayDiCslt = time("2043-01-03");
    changed[0]!.lastUpdate = time("2043-01-04");
    await post(`runs/${run}/batches`, {
      kind: "FOREIGN",
      rows: changed,
    }).expect(200);
    expect((await payment()).amountVnd).toBe(960000n); // Other members still leave Jan 4.
    expect(await db.invoicePayment.count()).toBe(before);
  });
  it("reports a changed-room group without failing the request", async () => {
    const before = await counts();
    const statusBefore = (await get("status").expect(200)).body.lastRun;
    await post(`runs/${run}/batches`, {
      kind: "VN",
      rows: [{ ...vn[2]!, soPhong: "B16-5" }],
    }).expect(200);
    expect(await counts()).toEqual(before);
    expect((await get("status").expect(200)).body.lastRun).toMatchObject({
      received: statusBefore.received + 1,
      skipped: statusBefore.skipped + 1,
    });
    const invalid = await post(`runs/${run}/batches`, {
      kind: "VN",
      rows: [{ ...row("invalid", "B16-2"), ngayDenCslt: "bad-date" }],
    }).expect(200);
    expect(invalid.body.skipped).toEqual([
      { portalId: "invalid", reason: "INVALID_DATES" },
    ]);
  });
  it("finishes with accurate counters, fetchFrom minus three days, and rejects finished batches", async () => {
    const finished = PortalSyncRun.parse(
      (await post(`runs/${run}/finish`, { status: "SUCCESS" }).expect(200))
        .body,
    );
    expect(finished).toMatchObject({
      status: "SUCCESS",
      created: 9,
      staysCreated: 4,
      skipped: 4,
      received: 31,
    });
    const status = PortalSyncStatus.parse(
      (await get("status").expect(200)).body,
    );
    expect(status).toMatchObject({
      fetchFrom: "2042-12-30",
      intervalMinutes: 60,
      counts: { VN: 6, FOREIGN: 3 },
    });
    await post(`runs/${run}/batches`, { kind: "VN", rows: [] }).expect(409);
    await post(`runs/${run}/finish`, { status: "FAILED" }).expect(409);
  });
  it("serializes concurrent replay requests without creating records", async () => {
    const next = PortalSyncRun.parse(
      (await post("runs", { trigger: "MANUAL" }).expect(201)).body,
    );
    const before = await counts();
    const responses = await Promise.all(
      [1, 2].map(() =>
        post(`runs/${next.id}/batches`, { kind: "VN", rows: vn }),
      ),
    );
    for (const response of responses) {
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ created: 0, staysCreated: 0 });
    }
    expect(await counts()).toEqual(before);
    await post(`runs/${next.id}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("reopens a mixed group and restores the same payment on a later departure", async () => {
    const next = PortalSyncRun.parse(
      (await post("runs", { trigger: "MANUAL" }).expect(201)).body,
    );
    const reservation = await db.reservation.findUniqueOrThrow({
      where: { legacyCode: "KBTT:B16-1:2043-01-01" },
    });
    const original = await db.invoice.findFirstOrThrow({
      where: { reservationId: reservation.id },
    });
    const paymentCount = await db.invoicePayment.count();
    const changed = {
      ...foreign[0]!,
      ngayDiCslt: null,
      lastUpdate: time("2043-01-05"),
    };
    await post(`runs/${next.id}/batches`, {
      kind: "FOREIGN",
      rows: [changed],
    }).expect(200);
    expect(
      (
        await db.reservationRoom.findUniqueOrThrow({
          where: { legacyCode: "KBTT:B16-1:2043-01-01" },
        })
      ).status,
    ).toBe("IN_HOUSE");
    expect(
      (await db.invoice.findUniqueOrThrow({ where: { id: original.id } }))
        .status,
    ).toBe("CANCELLED");
    const closed = {
      ...changed,
      ngayDiCslt: time("2043-01-02"),
      lastUpdate: time("2043-01-06"),
    };
    await post(`runs/${next.id}/batches`, {
      kind: "FOREIGN",
      rows: [closed],
    }).expect(200);
    expect(
      (await db.invoice.findUniqueOrThrow({ where: { id: original.id } }))
        .status,
    ).toBe("PAID");
    expect(await db.invoicePayment.count()).toBe(paymentCount);
    const stay = await db.reservationRoom.findUniqueOrThrow({
      where: { legacyCode: "KBTT:B16-1:2043-01-01" },
    });
    expect(
      await db.roomNight.count({ where: { reservationRoomId: stay.id } }),
    ).toBe(3);
    const folio = await request(app.getHttpServer())
      .get(`/api/v1/reservations/${reservation.id}/folio`)
      .set("Cookie", cookie)
      .expect(200);
    expect(folio.body).toMatchObject({
      totalVnd: 960000,
      paidVnd: 960000,
      remainingVnd: 0,
    });
    await post(`runs/${next.id}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("does not reattach stale declarations when an older payload names another room", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const before = await db.portalDeclaration.findUniqueOrThrow({
      where: { kind_portalId: { kind: "FOREIGN", portalId: "f1" } },
    });
    const snapshot = await counts();
    await post(`runs/${next}/batches`, {
      kind: "FOREIGN",
      rows: [{ ...foreign[0]!, soPhong: "B16-2" }, foreign[1]!],
    }).expect(200);
    const after = await db.portalDeclaration.findUniqueOrThrow({
      where: { id: before.id },
    });
    expect(after.reservationGuestId).toBe(before.reservationGuestId);
    expect(after.roomNumber).toBe("B16-1");
    expect(await counts()).toEqual(snapshot);
    await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("accepts >100KB batches up to 1000 rows, and rejects 1001 rows", async () => {
    const next = PortalSyncRun.parse(
      (await post("runs", { trigger: "MANUAL" }).expect(201)).body,
    );
    const rows = Array.from({ length: 1000 }, (_, i) => ({
      ...row(`bulk-${i}`, "UNKNOWN"),
      ghiChu: "x".repeat(150),
    }));
    const batch = await post(`runs/${next.id}/batches`, {
      kind: "VN",
      rows,
    }).expect(200);
    expect(batch.body).toMatchObject({
      received: 1000,
      created: 0,
      staysCreated: 0,
    });
    expect(batch.body.skipped).toHaveLength(1000);
    await post(`runs/${next.id}/batches`, {
      kind: "VN",
      rows: [...rows, rows[0]],
    }).expect(400);
    await post(`runs/${next.id}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("unions unsorted companions arriving two days apart and charges the entire stay once", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const early = {
      ...row("union-early", "B16-4", "2043-02-04"),
      ngayDenCslt: time("2043-02-01"),
    };
    const late = {
      ...row("union-late", "B16-4", "2043-02-06"),
      ngayDenCslt: time("2043-02-03"),
    };
    const batch = (
      await post(`runs/${next}/batches`, {
        kind: "VN",
        rows: [late, early],
      }).expect(200)
    ).body;
    expect(batch).toMatchObject({ created: 2, staysCreated: 1, skipped: [] });
    const stay = await db.reservationRoom.findUniqueOrThrow({
      where: { legacyCode: "KBTT:B16-4:2043-02-01" },
    });
    expect(
      await db.reservationGuest.count({
        where: { reservationRoomId: stay.id },
      }),
    ).toBe(2);
    expect(stay.departureAt.toISOString()).toBe(
      new Date(time("2043-02-06")).toISOString(),
    );
    const payment = await db.invoicePayment.findFirstOrThrow({
      where: { invoice: { reservationId: stay.reservationId } },
    });
    expect(payment.amountVnd).toBe(1600000n); // Feb 1 -> Feb 6: 5 x 320,000.
    const before = await counts();
    expect(
      (
        await post(`runs/${next}/batches`, {
          kind: "VN",
          rows: [early, late],
        }).expect(200)
      ).body,
    ).toMatchObject({ created: 0, staysCreated: 0, skipped: [] });
    expect(await counts()).toEqual(before);
    const extra = {
      ...row("union-extra", "B16-4", "2043-02-08"),
      ngayDenCslt: time("2043-02-05"),
    };
    expect(
      (
        await post(`runs/${next}/batches`, {
          kind: "VN",
          rows: [extra],
        }).expect(200)
      ).body,
    ).toMatchObject({ created: 1, staysCreated: 0, skipped: [] });
    expect(
      (await db.invoicePayment.findUniqueOrThrow({ where: { id: payment.id } }))
        .amountVnd,
    ).toBe(2240000n);
    expect(
      await db.invoicePayment.count({
        where: { invoice: { reservationId: stay.reservationId } },
      }),
    ).toBe(1);
    await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("extends arrival backwards across month batches and reuses the payment", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const late = {
      ...row("month-late", "B16-5", "2043-03-04"),
      ngayDenCslt: time("2043-03-01"),
    };
    const early = {
      ...row("month-early", "B16-5", "2043-03-02"),
      ngayDenCslt: time("2043-02-27"),
    };
    await post(`runs/${next}/batches`, { kind: "VN", rows: [late] }).expect(
      200,
    );
    const stay = await db.reservationRoom.findUniqueOrThrow({
      where: { legacyCode: "KBTT:B16-5:2043-03-01" },
    });
    const payment = await db.invoicePayment.findFirstOrThrow({
      where: { invoice: { reservationId: stay.reservationId } },
    });
    expect(
      (
        await post(`runs/${next}/batches`, {
          kind: "VN",
          rows: [early],
        }).expect(200)
      ).body,
    ).toMatchObject({ staysCreated: 0, skipped: [] });
    const changed = await db.reservationRoom.findUniqueOrThrow({
      where: { id: stay.id },
    });
    expect(changed.arrivalAt.toISOString()).toBe(
      new Date(time("2043-02-27")).toISOString(),
    );
    expect(
      await db.reservationGuest.count({
        where: { reservationRoomId: stay.id },
      }),
    ).toBe(2);
    expect(
      (await db.invoicePayment.findUniqueOrThrow({ where: { id: payment.id } }))
        .amountVnd,
    ).toBe(1600000n);
    const before = await counts();
    await post(`runs/${next}/batches`, {
      kind: "VN",
      rows: [late, early],
    }).expect(200);
    expect(await counts()).toEqual(before);
    await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("attaches unrelated guests to any overlapping manual stay without a KBTT payment", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const manual = await db.reservationRoom.findFirstOrThrow({
      where: { reservationId: manualId },
    });
    const before = await counts();
    const declaration = {
      ...row("manual-unrelated", "B16-3", "2043-01-07"),
      ngayDenCslt: time("2043-01-03"),
      hoTen: "Fake Unrelated Companion",
      soGiayTo: "TEST-UNRELATED",
    };
    expect(
      (
        await post(`runs/${next}/batches`, {
          kind: "VN",
          rows: [declaration],
        }).expect(200)
      ).body,
    ).toMatchObject({ created: 1, staysCreated: 0, skipped: [] });
    const stored = await db.portalDeclaration.findUniqueOrThrow({
      where: { kind_portalId: { kind: "VN", portalId: declaration.id } },
      include: { reservationGuest: true },
    });
    expect(stored.reservationGuest!.reservationRoomId).toBe(manual.id);
    expect(await db.invoice.count({ where: { reservationId: manualId } })).toBe(
      0,
    );
    const after = await counts();
    expect(after.reservations).toBe(before.reservations);
    expect(after.payments).toBe(before.payments);
    expect(
      (await db.reservationRoom.findUniqueOrThrow({ where: { id: manual.id } }))
        .departureAt,
    ).toEqual(manual.departureAt);
    await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("attaches a bridge to the earliest KBTT stay and repeatedly reports MERGE_REQUIRED without altering finance", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const first = {
      ...row("bridge-first", "B16-4", "2043-04-03"),
      ngayDenCslt: time("2043-04-01"),
    };
    const second = {
      ...row("bridge-second", "B16-4", "2043-04-07"),
      ngayDenCslt: time("2043-04-05"),
    };
    await post(`runs/${next}/batches`, {
      kind: "VN",
      rows: [second, first],
    }).expect(200);
    const earliest = await db.reservationRoom.findUniqueOrThrow({
      where: { legacyCode: "KBTT:B16-4:2043-04-01" },
    });
    const originalPayments = await db.invoicePayment.findMany({
      where: {
        invoice: {
          reservation: { legacyCode: { startsWith: "KBTT:B16-4:2043-04" } },
        },
      },
      orderBy: { id: "asc" },
    });
    const bridge = {
      ...row("bridge-link", "B16-4", "2043-04-06"),
      ngayDenCslt: time("2043-04-02"),
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      const batch = (
        await post(`runs/${next}/batches`, {
          kind: "VN",
          rows: [bridge],
        }).expect(200)
      ).body;
      expect(batch).toMatchObject({
        created: attempt === 0 ? 1 : 0,
        staysCreated: 0,
        skipped: [{ portalId: bridge.id, reason: "MERGE_REQUIRED" }],
      });
      const stored = await db.portalDeclaration.findUniqueOrThrow({
        where: { kind_portalId: { kind: "VN", portalId: bridge.id } },
        include: { reservationGuest: true },
      });
      expect(stored.reservationGuest!.reservationRoomId).toBe(earliest.id);
      expect(
        (
          await db.reservationRoom.findUniqueOrThrow({
            where: { id: earliest.id },
          })
        ).departureAt,
      ).toEqual(earliest.departureAt);
      expect(
        await db.invoicePayment.findMany({
          where: { id: { in: originalPayments.map((p) => p.id) } },
          orderBy: { id: "asc" },
        }),
      ).toEqual(originalPayments);
    }
    const finished = (
      await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200)
    ).body;
    expect(finished).toMatchObject({
      received: 4,
      created: 3,
      staysCreated: 2,
      skipped: 2,
    });
  });
  it("rolls back only the failing group, reports ROOM_OVERLAP, and commits the next group", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const bad = {
      ...row("failure-bad", "B16-4", "2043-05-03"),
      ngayDenCslt: time("2043-05-01"),
    };
    const good = {
      ...row("failure-good", "B16-5", "2043-05-04"),
      ngayDenCslt: time("2043-05-02"),
    };
    const spy = vi
      .spyOn(app.get(FinanceService), "settlePortal")
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError("Fake room constraint", {
          code: "P2010",
          clientVersion: "test",
          meta: { code: "23P01" },
        }),
      );
    try {
      const batch = (
        await post(`runs/${next}/batches`, {
          kind: "VN",
          rows: [good, bad],
        }).expect(200)
      ).body;
      expect(batch).toMatchObject({
        received: 2,
        created: 1,
        staysCreated: 1,
        skipped: [{ portalId: bad.id, reason: "ROOM_OVERLAP" }],
      });
      expect(
        await db.portalDeclaration.findUnique({
          where: { kind_portalId: { kind: "VN", portalId: bad.id } },
        }),
      ).toBeNull();
      expect(
        await db.reservation.findUnique({
          where: { legacyCode: "KBTT:B16-4:2043-05-01" },
        }),
      ).toBeNull();
      expect(
        await db.guest.findUnique({
          where: { legacyCode: `KBTT:VN:${bad.id}` },
        }),
      ).toBeNull();
      const finished = (
        await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200)
      ).body;
      expect(finished).toMatchObject({
        received: 2,
        created: 1,
        staysCreated: 1,
        skipped: 1,
        status: "SUCCESS",
      });
    } finally {
      spy.mockRestore();
    }
  });
  it("propagates infrastructure failures instead of treating them as skipped rows", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const spy = vi
      .spyOn(app.get(FinanceService), "settlePortal")
      .mockRejectedValueOnce(new Error("Fake infrastructure failure"));
    try {
      await post(`runs/${next}/batches`, {
        kind: "VN",
        rows: [
          {
            ...row("infra-failure", "B16-5", "2043-06-03"),
            ngayDenCslt: time("2043-06-01"),
          },
        ],
      }).expect(500);
    } finally {
      spy.mockRestore();
    }
    await post(`runs/${next}/finish`, {
      status: "FAILED",
      error: "INFRA_ERROR",
    }).expect(200);
  });
  it.each(["one-batch", "forward-batches", "reverse-batches"] as const)(
    "keeps same-day turnover as two stays with original timestamps (%s)",
    async (mode) => {
      const month = {
        "one-batch": "07",
        "forward-batches": "08",
        "reverse-batches": "09",
      }[mode];
      const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
        .id;
      const partyA = {
        ...row(`night-a-${month}`, "B16-4"),
        ngayDenCslt: time(`2044-${month}-08`, "12:00:00"),
        ngayDiCslt: time(`2044-${month}-10`, "14:00:00"),
      };
      const partyB = {
        ...row(`night-b-${month}`, "B16-4"),
        ngayDenCslt: time(`2044-${month}-10`, "12:00:00"),
        ngayDiCslt: time(`2044-${month}-12`, "10:00:00"),
      };
      const batches =
        mode === "one-batch"
          ? [[partyB, partyA]]
          : mode === "forward-batches"
            ? [[partyA], [partyB]]
            : [[partyB], [partyA]];
      let created = 0;
      for (const rows of batches) {
        const result = (
          await post(`runs/${next}/batches`, { kind: "VN", rows }).expect(200)
        ).body;
        expect(result.skipped).toEqual([]);
        created += result.staysCreated;
      }
      expect(created).toBe(2);
      const stayA = await db.reservationRoom.findUniqueOrThrow({
        where: { legacyCode: `KBTT:B16-4:2044-${month}-08` },
      });
      const stayB = await db.reservationRoom.findUniqueOrThrow({
        where: { legacyCode: `KBTT:B16-4:2044-${month}-10` },
      });
      expect(stayA.departureAt.toISOString()).toBe(
        new Date(partyA.ngayDiCslt).toISOString(),
      );
      expect(stayB.arrivalAt.toISOString()).toBe(
        new Date(partyB.ngayDenCslt).toISOString(),
      );
      expect(stayA.departureAt.getTime()).toBeGreaterThan(
        stayB.arrivalAt.getTime(),
      );
      for (const stay of [stayA, stayB]) {
        expect(
          await db.reservationGuest.count({
            where: { reservationRoomId: stay.id },
          }),
        ).toBe(1);
        const payment = await db.invoicePayment.findFirstOrThrow({
          where: { invoice: { reservationId: stay.reservationId } },
        });
        expect(payment.amountVnd).toBe(640000n); // two independent two-night parties
      }
      const before = await counts();
      expect(
        (
          await post(`runs/${next}/batches`, {
            kind: "VN",
            rows: [partyB, partyA],
          }).expect(200)
        ).body,
      ).toMatchObject({ created: 0, staysCreated: 0, skipped: [] });
      expect(await counts()).toEqual(before);
      await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
    },
  );
  it("joins next-day companions who share a hotel night", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const first = {
      ...row("night-companion-first", "B16-5"),
      ngayDenCslt: time("2044-10-08", "23:30:00"),
      ngayDiCslt: time("2044-10-11", "14:00:00"),
    };
    const companion = {
      ...row("night-companion-next", "B16-5"),
      ngayDenCslt: time("2044-10-09", "00:30:00"),
      ngayDiCslt: time("2044-10-12", "06:00:00"),
    };
    await post(`runs/${next}/batches`, { kind: "VN", rows: [first] }).expect(
      200,
    );
    const stay = await db.reservationRoom.findUniqueOrThrow({
      where: { legacyCode: "KBTT:B16-5:2044-10-08" },
    });
    const originalPayment = await db.invoicePayment.findFirstOrThrow({
      where: { invoice: { reservationId: stay.reservationId } },
    });
    expect(
      (
        await post(`runs/${next}/batches`, {
          kind: "VN",
          rows: [companion],
        }).expect(200)
      ).body,
    ).toMatchObject({ created: 1, staysCreated: 0, skipped: [] });
    expect(
      await db.reservationGuest.count({
        where: { reservationRoomId: stay.id },
      }),
    ).toBe(2);
    const updated = await db.reservationRoom.findUniqueOrThrow({
      where: { id: stay.id },
    });
    expect(updated.arrivalAt.toISOString()).toBe(
      new Date(first.ngayDenCslt).toISOString(),
    );
    expect(updated.departureAt.toISOString()).toBe(
      new Date(companion.ngayDiCslt).toISOString(),
    );
    expect(
      (
        await db.invoicePayment.findUniqueOrThrow({
          where: { id: originalPayment.id },
        })
      ).amountVnd,
    ).toBe(1280000n); // Oct 8 -> Oct 12: four nights
    expect(
      await db.invoicePayment.count({
        where: { invoice: { reservationId: stay.reservationId } },
      }),
    ).toBe(1);
    await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("does not attach turnover to a manual stay or mistake that manual stay for a bridge", async () => {
    const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
      .id;
    const manual = await db.reservationRoom.findFirstOrThrow({
      where: { reservationId: manualId },
    });
    // Manual leaves Jan 4 at 10:00, portal party arrives two hours earlier on Jan 4.
    const turnover = {
      ...row("night-manual-turnover", "B16-3"),
      ngayDiDuKien: time("2043-01-06", "12:00:00"),
      ngayDenCslt: time("2043-01-04", "08:00:00"),
      ngayDiCslt: time("2043-01-06", "12:00:00"),
    };
    const response = (
      await post(`runs/${next}/batches`, {
        kind: "VN",
        rows: [turnover],
      }).expect(200)
    ).body;
    expect(response).toMatchObject({
      created: 1,
      staysCreated: 1,
      skipped: [],
    });
    const stored = await db.portalDeclaration.findUniqueOrThrow({
      where: { kind_portalId: { kind: "VN", portalId: turnover.id } },
      include: { reservationGuest: { include: { reservationRoom: true } } },
    });
    expect(stored.reservationGuest!.reservationRoomId).not.toBe(manual.id);
    expect(
      stored.reservationGuest!.reservationRoom.arrivalAt.toISOString(),
    ).toBe(new Date(turnover.ngayDenCslt).toISOString());
    expect(
      await db.reservationRoom.findUniqueOrThrow({ where: { id: manual.id } }),
    ).toEqual(manual);
    expect(await db.invoice.count({ where: { reservationId: manualId } })).toBe(
      0,
    );
    // A companion shares Jan 5 with the portal party; manual's Jan 4 checkout shares no night.
    const companion = {
      ...row("night-manual-companion", "B16-3"),
      ngayDenCslt: time("2043-01-05", "09:00:00"),
      ngayDiCslt: time("2043-01-07", "12:00:00"),
    };
    expect(
      (
        await post(`runs/${next}/batches`, {
          kind: "VN",
          rows: [companion],
        }).expect(200)
      ).body,
    ).toMatchObject({ staysCreated: 0, skipped: [] });
    await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
  });
  it("enforces shared-night exclusions for portal and mixed pairs in the database", async () => {
    const portal = await db.reservationRoom.findUniqueOrThrow({
      where: { legacyCode: "KBTT:B16-4:2043-01-01" },
    });
    const manual = await db.reservationRoom.findFirstOrThrow({
      where: { reservationId: manualId },
    });
    for (const testCase of [
      {
        roomId: portal.roomId,
        legacyCode: "KBTT:night-guard-portal",
        arrivalAt: new Date(time("2043-01-01", "12:00:00")),
        departureAt: new Date(time("2043-01-01", "14:00:00")),
      },
      {
        roomId: manual.roomId,
        legacyCode: "KBTT:night-guard-mixed",
        arrivalAt: new Date(time("2043-01-02", "12:00:00")),
        departureAt: new Date(time("2043-01-03", "14:00:00")),
      },
    ]) {
      let rejection: unknown;
      try {
        await db.reservationRoom.create({
          data: {
            ...testCase,
            reservationId: portal.reservationId,
            roomClassId: portal.roomClassId,
            priceTypeId: portal.priceTypeId,
            status: "CHECKED_OUT",
          },
        });
      } catch (error) {
        rejection = error;
      }
      expect(groupFailureReason(rejection)).toBe("ROOM_OVERLAP");
      expect(
        await db.reservationRoom.findUnique({
          where: { legacyCode: testCase.legacyCode },
        }),
      ).toBeNull();
    }
  });
  it.each(["one-batch", "forward-batches", "reverse-batches"] as const)(
    "caps late portal checkout at the next party after planned departure (%s)",
    async (mode) => {
      const month = {
        "one-batch": "01",
        "forward-batches": "02",
        "reverse-batches": "03",
      }[mode];
      const turnoverDay = mode === "one-batch" ? 11 : 10;
      const turnover = String(turnoverDay);
      const recorded = String(turnoverDay + 2);
      const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
        .id;
      const first = {
        ...row(`late-first-${month}`, "B16-4"),
        ngayDenCslt: time(`2045-${month}-08`, "14:00:00"),
        ngayDiDuKien: time(`2045-${month}-10`, "12:00:00"),
        ngayDiCslt: time(`2045-${month}-${recorded}`, "16:00:00"),
      };
      const second = {
        ...row(`late-second-${month}`, "B16-4"),
        ngayDenCslt: time(`2045-${month}-${turnover}`, "12:00:00"),
        ngayDiDuKien: time(`2045-${month}-13`, "12:00:00"),
        ngayDiCslt: time(`2045-${month}-13`, "15:00:00"),
      };
      const batches =
        mode === "one-batch"
          ? [[second, first]]
          : mode === "forward-batches"
            ? [[first], [second]]
            : [[second], [first]];
      let previousPayment: string | undefined;
      for (const [index, rows] of batches.entries()) {
        const result = (
          await post(`runs/${next}/batches`, { kind: "VN", rows }).expect(200)
        ).body;
        expect(result.skipped).toEqual([]);
        if (mode === "forward-batches" && index === 0) {
          const stay = await db.reservationRoom.findUniqueOrThrow({
            where: { legacyCode: `KBTT:B16-4:2045-${month}-08` },
          });
          const payment = await db.invoicePayment.findFirstOrThrow({
            where: { invoice: { reservationId: stay.reservationId } },
          });
          previousPayment = payment.id;
          expect(payment.amountVnd).toBe(1280000n);
        }
      }
      const stays = await db.reservationRoom.findMany({
        where: { legacyCode: { startsWith: `KBTT:B16-4:2045-${month}` } },
        orderBy: { arrivalAt: "asc" },
      });
      expect(stays).toHaveLength(2);
      const oldStay = stays[0]!,
        newStay = stays[1]!;
      expect(oldStay.departureAt.toISOString()).toBe(
        new Date(time(`2045-${month}-${turnover}`, "00:00:00")).toISOString(),
      );
      expect(oldStay.checkedOutAt).toEqual(oldStay.departureAt);
      expect(oldStay.status).toBe("CHECKED_OUT");
      expect(newStay.arrivalAt.toISOString()).toBe(
        new Date(second.ngayDenCslt).toISOString(),
      );
      const payment = await db.invoicePayment.findFirstOrThrow({
        where: { invoice: { reservationId: oldStay.reservationId } },
      });
      expect(payment.amountVnd).toBe(BigInt(turnoverDay - 8) * 320000n); // Two or three nights at the flat rack rate, with no late fees.
      if (previousPayment) expect(payment.id).toBe(previousPayment);
      expect(
        await db.invoicePayment.count({
          where: { invoice: { reservationId: oldStay.reservationId } },
        }),
      ).toBe(1);
      expect(
        await db.roomNight.count({ where: { reservationRoomId: oldStay.id } }),
      ).toBe(turnoverDay - 8);
      expect(
        (
          await db.portalDeclaration.findUniqueOrThrow({
            where: { kind_portalId: { kind: "VN", portalId: first.id } },
          })
        ).departedAt!.toISOString(),
      ).toBe(new Date(first.ngayDiCslt).toISOString());
      const board = BoardResponse.parse(
        (
          await request(app.getHttpServer())
            .get("/api/v1/frontdesk/board")
            .query({ from: `2045-${month}-08`, days: 14 })
            .set("Cookie", cookie)
            .expect(200)
        ).body,
      );
      expect(
        board.segments.find((s) => s.reservationRoomId === oldStay.id)?.status,
      ).toBe("CHECKED_OUT");
      expect(
        board.segments.find((s) => s.reservationRoomId === newStay.id)?.status,
      ).toBe("CHECKED_OUT"); // Recorded at 15:00, still never LATE_CHECKED_OUT.
      const before = await counts();
      expect(
        (
          await post(`runs/${next}/batches`, {
            kind: "VN",
            rows: [second, first],
          }).expect(200)
        ).body,
      ).toMatchObject({ created: 0, staysCreated: 0, skipped: [] });
      expect(await counts()).toEqual(before);
      expect(
        (
          await db.invoicePayment.findUniqueOrThrow({
            where: { id: payment.id },
          })
        ).amountVnd,
      ).toBe(BigInt(turnoverDay - 8) * 320000n);
      await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
    },
  );
  it.each([false, true])(
    "joins a next-day companion before planned departure (reverse=%s)",
    async (reverse) => {
      const month = reverse ? "05" : "04";
      const next = (await post("runs", { trigger: "MANUAL" }).expect(201)).body
        .id;
      const first = {
        ...row(`planned-first-${month}`, "B16-5"),
        ngayDenCslt: time(`2045-${month}-08`),
        ngayDiDuKien: time(`2045-${month}-11`),
        ngayDiCslt: time(`2045-${month}-12`, "16:00:00"),
      };
      const companion = {
        ...row(`planned-companion-${month}`, "B16-5"),
        ngayDenCslt: time(`2045-${month}-09`),
        ngayDiDuKien: time(`2045-${month}-12`),
        ngayDiCslt: time(`2045-${month}-12`, "14:00:00"),
      };
      for (const row of reverse ? [companion, first] : [first, companion])
        expect(
          (
            await post(`runs/${next}/batches`, {
              kind: "VN",
              rows: [row],
            }).expect(200)
          ).body.skipped,
        ).toEqual([]);
      const stays = await db.reservationRoom.findMany({
        where: { legacyCode: { startsWith: `KBTT:B16-5:2045-${month}` } },
      });
      expect(stays).toHaveLength(1);
      const stay = stays[0]!;
      expect(
        await db.reservationGuest.count({
          where: { reservationRoomId: stay.id },
        }),
      ).toBe(2);
      expect(
        (
          await db.invoicePayment.findFirstOrThrow({
            where: { invoice: { reservationId: stay.reservationId } },
          })
        ).amountVnd,
      ).toBe(1280000n);
      await post(`runs/${next}/finish`, { status: "SUCCESS" }).expect(200);
    },
  );
  it("expires abandoned runs after thirty minutes on next start", async () => {
    const stale = await db.portalSyncRun.create({
      data: {
        trigger: "AUTO",
        startedBy: user,
        startedAt: new Date(Date.now() - 31 * 60_000),
      },
    });
    const fresh = await db.portalSyncRun.create({
      data: {
        trigger: "AUTO",
        startedBy: user,
        startedAt: new Date(Date.now() - 29 * 60_000),
      },
    });
    await post("runs", { trigger: "MANUAL" }).expect(201);
    expect(
      await db.portalSyncRun.findUniqueOrThrow({ where: { id: stale.id } }),
    ).toMatchObject({ status: "FAILED", error: "SYNC_TIMEOUT" });
    expect(
      (await db.portalSyncRun.findUniqueOrThrow({ where: { id: fresh.id } }))
        .status,
    ).toBe("RUNNING");
  });
});
