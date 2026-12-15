import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { access, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import request from "supertest";
import ExcelJS from "exceljs";
import { PrismaClient } from "@prisma/client";
import { chromium } from "playwright";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  reportDefinitions,
  type ReportName,
  type ReportResponse,
} from "@tpn/contracts";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { databaseAdapter } from "../src/database";
import { seedPassword } from "../prisma/seed";
import { seedOverdueReports, seedReports } from "./fixtures/reports";
import { ReportsService } from "../src/reports/reports.service";
import { BoardService } from "../src/board/board.service";
import { FinanceService } from "../src/finance/finance.service";
import { excel, pdf, reportHtml } from "../src/reports/reports.export";
import { balance, nightAmounts } from "../src/finance/finance.helpers";

const db = new PrismaClient({
  adapter: databaseAdapter(process.env.TEST_DATABASE_URL!),
  log: [{ emit: "event", level: "query" }],
});
let queryCount = 0;
db.$on("query", () => {
  queryCount++;
});
let app: INestApplication,
  cookie: string,
  fixture: Awaited<ReturnType<typeof seedReports>>,
  cashier: ReportResponse;
let existing: {
  id: string;
  hkStatus:
    "CLEAN" | "DIRTY" | "CLEANING" | "LOCKED" | "REPAIR" | "OUT_OF_ORDER";
}[] = [];
const get = (name: string, q: object) =>
  request(app.getHttpServer())
    .get(`/api/v1/reports/${name}`)
    .query(q)
    .set("Cookie", cookie);
const range = { from: "2040-02-01", to: "2040-02-02" };
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  cookie = `tpn_session=${(await app.get(AuthService).login({ username: "admin", password: seedPassword() })).token}`;
  const user = (
    await db.user.findUniqueOrThrow({ where: { username: "admin" } })
  ).id;
  existing = await db.room.findMany({ select: { id: true, hkStatus: true } });
  // A known denominator: exactly A + B are sellable; LOCK and virtual rooms are excluded.
  await db.room.updateMany({ data: { hkStatus: "LOCKED" } });
  await db.room.updateMany({
    where: { number: { in: ["9000", "9001"] } },
    data: { hkStatus: "CLEAN" },
  });
  fixture = await seedReports(db, user);
});
afterAll(async () => {
  try {
    expect(new URL(process.env.TEST_DATABASE_URL!).pathname).toBe("/tpn_test");
    expect(
      new URL(process.env.TEST_DATABASE_URL!).searchParams.get("schema"),
    ).toMatch(/^t_\d+_[a-f0-9]+$/);
    for (const r of existing)
      await db.room.update({
        where: { id: r.id },
        data: { hkStatus: r.hkStatus },
      });
    const owned = { reservation: { code: { startsWith: "BE09-" } } };
    const links = await db.reservationGuest.findMany({
      where: { reservationRoom: owned },
      select: { guestId: true },
    });
    // Financial immutability guards forbid DELETE; the complete schema is test-only.
    await db.$executeRaw`TRUNCATE invoice, deposit, payment_voucher CASCADE`;
    await db.reservationGuest.deleteMany({ where: { reservationRoom: owned } });
    await db.roomNight.deleteMany({ where: { reservationRoom: owned } });
    await db.reservationRoom.deleteMany({ where: owned });
    await db.reservation.deleteMany({
      where: { code: { startsWith: "BE09-" } },
    });
    await db.guest.deleteMany({
      where: { id: { in: links.map((g) => g.guestId) } },
    });
    await db.room.deleteMany({ where: { number: { startsWith: "BE09-" } } });
    await db.roomClass.deleteMany({ where: { code: "BE09" } });
    await db.company.deleteMany({ where: { code: { startsWith: "BE09" } } });
    await db.market.deleteMany({ where: { code: "BE09" } });
  } finally {
    await app?.close();
    await db.$disconnect();
  }
});

describe("BE-09 hand-computed reports, TZ-independent hotel days", () => {
  it("cashier: 200k payments + 100k deposit - 50k voucher = 250k, cancelled documents absent", async () => {
    const response = await get("cashier", { date: range.from }).expect(200);
    cashier = reportDefinitions.cashier.response.parse(response.body);
    expect(cashier.header.generatedByName).toBeTruthy();
    expect(cashier.totals).toEqual({
      paymentsVnd: 200000,
      depositsVnd: 100000,
      vouchersVnd: 50000,
      refundsVnd: 0,
      grandTotalVnd: 250000,
    });
    if (!("groups" in cashier)) throw new Error("Expected cashier");
    expect(cashier.rows).toHaveLength(4);
    expect(cashier.groups.map((g) => [g.section, g.amountVnd])).toEqual([
      ["payments", 200000],
      ["deposits", 100000],
      ["vouchers", 50000],
    ]);
    expect(cashier.groups[0]).toMatchObject({
      totalVnd: 300000,
      depositVnd: 100000,
      paidVnd: 200000,
      amountUsd: "4.00",
    });
    const next = await get("cashier", { date: range.to }).expect(200);
    expect(next.body.totals.paymentsVnd).toBe(200000);
    expect(next.body.rows.map((r: { code: string }) => r.code)).toEqual([
      "BE09-DEBT",
    ]);
  });
  it("daily status: 00:30 arrival on Feb 1; 23:30 arrival on Jan 31; late checkout on Feb 2", async () => {
    const { body } = await get("room-status-daily", {
      ...range,
      companyId: fixture.companyId,
    }).expect(200);
    expect(
      body.rows.find(
        (r: { room: string; date: string }) =>
          r.room === "BE09-A" && r.date === range.from,
      ),
    ).toMatchObject({ arrival: 0, inHouse: 1, out: 0, guestInHouse: 1 });
    expect(
      body.rows.find(
        (r: { room: string; date: string }) =>
          r.room === "BE09-B" && r.date === range.from,
      ),
    ).toMatchObject({ arrival: 1, inHouse: 1, out: 0 });
    expect(
      body.rows.find(
        (r: { room: string; date: string }) =>
          r.room === "BE09-A" && r.date === range.to,
      ),
    ).toMatchObject({ checkOut: 1, inHouse: 0, out: 1 });
    expect(body.totals).toMatchObject({
      arrival: 1,
      inHouse: 3,
      out: 1,
      guestArrival: 1,
      guestInHouse: 3,
    });
  });
  it("monthly company bookings: all 4 statuses retained; 5 booked nights in February", async () => {
    const { body } = await get("monthly-bookings-by-company", {
      month: "2040-02",
      companyId: fixture.companyId,
    }).expect(200);
    expect(body.totals).toEqual({ bookings: 4, rooms: 4, roomNights: 5 });
    expect(body.rows.map((r: { status: string }) => r.status)).toEqual([
      "CHECKED_OUT",
      "IN_HOUSE",
      "NO_SHOW",
      "TENTATIVE",
    ]);
  });
  it("front desk selling rates: 300k, 400k, 400k; rack 1m; ratios .3/.4", async () => {
    const { body } = await get("front-desk-room-revenue", {
      ...range,
      companyId: fixture.companyId,
    }).expect(200);
    expect(
      body.rows.map((r: { sellingRateVnd: number }) => r.sellingRateVnd).sort(),
    ).toEqual([300000, 400000, 400000]);
    expect(
      body.rows.map((r: { rateRatio: number }) => r.rateRatio).sort(),
    ).toEqual([0.3, 0.4, 0.4]);
    expect(body.totals).toEqual({ roomNights: 3, roomRevenueVnd: 1100000 });
  });
  it("daily revenue by source: 700k Feb 1 + 400k Feb 2; no-show and tentative earn zero", async () => {
    const { body } = await get("daily-revenue", {
      ...range,
      companyId: fixture.companyId,
    }).expect(200);
    expect(
      body.rows.every((r: { source: string }) => r.source === "BE09 Source"),
    ).toBe(true);
    expect(
      body.rows
        .filter((r: { date: string }) => r.date === range.from)
        .reduce((a: number, r: { totalVnd: number }) => a + r.totalVnd, 0),
    ).toBe(700000);
    expect(body.totals.roomRevenueVnd).toBe(1100000);
    expect(body.sources).toEqual([
      {
        source: "BE09 Source",
        roomNights: 3,
        roomRevenueVnd: 1100000,
        totalVnd: 1100000,
      },
    ]);
  });
  it("stay list: balances match folios, partial settlement retained, no-show zero", async () => {
    const { body } = await get("stay-list", {
      ...range,
      companyId: fixture.companyId,
    }).expect(200);
    expect(
      body.rows
        .sort((a: { bookingCode: string }, b: { bookingCode: string }) =>
          a.bookingCode.localeCompare(b.bookingCode),
        )
        .map((r: { remainingVnd: number }) => r.remainingVnd),
    ).toEqual([300000, 600000, 0, 600000]);
    expect(body.totals.remainingVnd).toBe(1500000);
    for (const row of body.rows) {
      const index = fixture.rooms.findIndex(
        (r) => r.id === row.reservationRoomId,
      );
      const folio = await db.$transaction((tx) =>
        balance(tx, fixture.reservations[index]!.id),
      );
      expect(row.remainingVnd).toBe(folio.remainingVnd);
    }
  });
  it("in-house guests: two actual guests, all five filters work independently", async () => {
    const { body } = await get("guests-in-house", {
      ...range,
      companyId: fixture.companyId,
    }).expect(200);
    expect(body.totals.guests).toBe(2);
    for (const filter of [
      { name: "Guest 1" },
      { room: "BE09-B" },
      { dob: "1991-01-01" },
      { arrivalDate: "2040-02-01" },
      { departureDate: "2040-02-03" },
    ]) {
      const filtered = await get("guests-in-house", {
        ...range,
        companyId: fixture.companyId,
        ...filter,
      }).expect(200);
      expect(
        filtered.body.rows.map((r: { guestName: string }) => r.guestName),
      ).toEqual("dob" in filter ? [] : ["Guest 1"]);
    }
  });
  it("occupancy: 3 / 4 = 75%, ADR 366666, RevPAR 275000; month weighted totals", async () => {
    const { body } = await get("occupancy", {
      ...range,
      companyId: fixture.companyId,
    }).expect(200);
    expect(body.totals).toEqual({
      occupiedRoomNights: 3,
      sellableRoomNights: 4,
      roomRevenueVnd: 1100000,
      occupancy: 0.75,
      adrVnd: 366666,
      revparVnd: 275000,
    });
    expect(body.rows[0]).toMatchObject({
      occupiedRoomNights: 2,
      sellableRoomNights: 2,
      roomRevenueVnd: 700000,
      occupancy: 1,
      adrVnd: 350000,
      revparVnd: 350000,
    });
    const monthly = await get("occupancy", {
      ...range,
      companyId: fixture.companyId,
      groupBy: "month",
    }).expect(200);
    expect(monthly.body.rows).toEqual([{ period: "2040-02", ...body.totals }]);
  });
  it("company debt: company-paid 300k + 600k outstanding + 200k debt payment = 1.1m", async () => {
    const { body } = await get("company-debt", {
      ...range,
      companyId: fixture.companyId,
    }).expect(200);
    expect(body.rows.map((r: { debtVnd: number }) => r.debtVnd)).toEqual([
      300000, 800000,
    ]);
    expect(
      body.rows.every(
        (r: { confirmation: string }) => r.confirmation === "[cần xác nhận]",
      ),
    ).toBe(true);
    expect(body.totals.debtVnd).toBe(1100000);
  });
  it("assigns invoiced debt to the bill company, including company filters, exactly like finance", async () => {
    const alternate = await db.company.create({
      data: { code: "BE09-ALT", name: "Alternate bill company" },
    });
    await db.invoice.update({
      where: { code: "BE09-DEBT" },
      data: { companyId: alternate.id },
    });
    try {
      for (const [companyId, expected] of [
        [fixture.companyId, 900000],
        [alternate.id, 200000],
      ] as const) {
        const { body } = await get("company-debt", {
          ...range,
          companyId,
        }).expect(200);
        expect(body.totals.debtVnd).toBe(expected);
        const finance = await app.get(FinanceService).debts(companyId);
        expect(finance.items.reduce((a, r) => a + r.amountVnd, 0)).toBe(
          expected,
        );
      }
    } finally {
      await db.invoice.update({
        where: { code: "BE09-DEBT" },
        data: { companyId: fixture.companyId },
      });
    }
  });
  it("validates dates, ranges, formats and authentication; Swagger lists every report", async () => {
    for (const q of [
      { date: "2040-02-30" },
      { date: range.from, format: "csv" },
      { date: range.from, unknown: "x" },
    ])
      await get("cashier", q).expect(400);
    await get("occupancy", { from: range.to, to: range.from }).expect(400);
    await get("occupancy", { from: "2040-01-01", to: "2042-01-01" }).expect(
      400,
    );
    await get("missing", range).expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/reports/cashier?date=${range.from}`)
      .expect(401);
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    for (const name of Object.keys(reportDefinitions))
      expect(
        document.paths[`/api/v1/reports/${name}`]?.get?.parameters,
      ).toEqual(
        expect.arrayContaining([expect.objectContaining({ name: "format" })]),
      );
  });
  it("shared folio allocation preserves every dong across discount rounding", () => {
    expect(
      nightAmounts(
        [
          { id: "a", priceVnd: 101n },
          { id: "b", priceVnd: 102n },
        ],
        10,
        1n,
      ).map((n) => n.amountVnd),
    ).toEqual([90n, 92n]);
  });
});

describe("report export", () => {
  it("Excel reopens, has Vietnamese headers, method subtotals, formats and totals; HTTP download works", async () => {
    const buffer = await excel("cashier", cashier);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(
      buffer as unknown as Parameters<typeof book.xlsx.load>[0],
    );
    const sheet = book.worksheets[0]!;
    expect(sheet.name).toBe("Thu ngân");
    expect(sheet.getRow(6).values).toContain("Tổng tiền");
    expect(sheet.getRow(9).getCell(17).numFmt).toBe("#,##0;(#,##0)");
    expect(JSON.stringify(sheet.getSheetValues())).toContain("Tổng cộng");
    const response = await get("cashier", {
      date: range.from,
      format: "xlsx",
    }).expect(200);
    expect(response.headers["content-type"]).toContain("spreadsheetml");
    expect(response.headers["content-disposition"]).toContain(
      "cashier-2040-02-01.xlsx",
    );
    if (process.env.BE09_SAMPLE_DIR) {
      await mkdir(process.env.BE09_SAMPLE_DIR, { recursive: true });
      await writeFile(
        join(process.env.BE09_SAMPLE_DIR, "cashier.xlsx"),
        buffer,
      );
    }
  });
  it("HTML escapes values and reuses BE-08 A4 layout", () => {
    const html = reportHtml("cashier", {
      ...cashier,
      header: {
        ...cashier.header,
        generatedByName: '<script>alert("x")</script>',
      },
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("size:A4 landscape");
    expect(html).toContain("3. Phiếu chi");
  });
  it("PDF downloads as A4; skips clearly if Playwright Chromium is missing", async (context) => {
    try {
      await access(chromium.executablePath());
    } catch {
      console.warn(
        "SKIP BE-09 PDF: Chromium missing; run npx playwright install chromium",
      );
      context.skip();
      return;
    }
    const buffer = await pdf("cashier", cashier);
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    if (process.env.BE09_SAMPLE_DIR)
      await writeFile(join(process.env.BE09_SAMPLE_DIR, "cashier.pdf"), buffer);
    const response = await get("cashier", {
      date: range.from,
      format: "pdf",
    }).expect(200);
    expect(response.headers["content-type"]).toContain("application/pdf");
  });
});

describe("2000 bookings in one month, bounded batched queries", () => {
  it("every JSON report responds in <2 seconds", async () => {
    const company = await db.company.create({
      data: { code: "BE09-PERF", name: "Performance" },
    });
    const ids = Array.from({ length: 2000 }, () => randomUUID());
    const rids = ids.map(() => randomUUID());
    await db.reservation.createMany({
      data: ids.map((id, i) => ({
        id,
        code: `BE09-PERF-${i}`,
        companyId: company.id,
        paymentMethodId: fixture.method,
        currencyCode: "VND",
        companyPaysRoom: true,
      })),
    });
    await db.reservationRoom.createMany({
      data: ids.map((id, i) => ({
        id: rids[i],
        reservationId: id,
        roomClassId: fixture.cls,
        priceTypeId: fixture.price,
        arrivalAt: new Date(
          `2041-03-${String((i % 28) + 1).padStart(2, "0")}T14:00:00+07:00`,
        ),
        departureAt: new Date(
          `2041-03-${String((i % 28) + 2).padStart(2, "0")}T12:00:00+07:00`,
        ),
      })),
    });
    await db.roomNight.createMany({
      data: rids.map((reservationRoomId, i) => ({
        reservationRoomId,
        stayDate: new Date(`2041-03-${String((i % 28) + 1).padStart(2, "0")}`),
        priceVnd: 300000n,
      })),
    });
    const user = (
      await db.user.findUniqueOrThrow({ where: { username: "admin" } })
    ).id;
    await db.invoice.createMany({
      data: ids.map((reservationId, i) => ({
        id: randomUUID(),
        code: `BE09-PERF-${i}`,
        reservationId,
        cashierId: user,
        paidAt: new Date("2041-03-01T10:00:00+07:00"),
      })),
    });
    const invoices = await db.invoice.findMany({
      where: { reservationId: { in: ids } },
      select: { id: true },
    });
    await db.invoicePayment.createMany({
      data: invoices.map((i) => ({
        invoiceId: i.id,
        paymentMethodId: fixture.method,
        currencyCode: "VND",
        amount: 100000n,
        amountVnd: 100000n,
      })),
    });
    const timings: Record<string, number> = {};
    const queries: Record<string, number> = {};
    for (const name of Object.keys(reportDefinitions) as ReportName[]) {
      const raw =
        name === "cashier"
          ? { date: "2041-03-01" }
          : name === "monthly-bookings-by-company"
            ? { month: "2041-03", companyId: company.id }
            : { from: "2041-03-01", to: "2041-03-31", companyId: company.id };
      const start = performance.now();
      queryCount = 0;
      const result = await get(name, raw).expect(200);
      timings[name] = Math.round(performance.now() - start);
      queries[name] = queryCount;
      expect(queryCount, `${name} must use batched SQL reads`).toBeLessThan(50);
      expect(
        reportDefinitions[name].response.safeParse(result.body).success,
      ).toBe(true);
      expect(timings[name], `${name}: ${timings[name]}ms`).toBeLessThan(2000);
    }
    console.info("BE09_REPORT_TIMINGS_MS", JSON.stringify(timings));
    console.info("BE09_REPORT_SQL_COUNTS", JSON.stringify(queries));
    if (process.env.BE09_SAMPLE_DIR)
      await writeFile(
        join(process.env.BE09_SAMPLE_DIR, "timings.json"),
        JSON.stringify(timings, null, 2),
      );
    if (process.env.BE09_SAMPLE_DIR)
      await writeFile(
        join(process.env.BE09_SAMPLE_DIR, "query-counts.json"),
        JSON.stringify(queries, null, 2),
      );
    const service = app.get(ReportsService);
    const empty = await service.generate(
      "daily-revenue",
      reportDefinitions["daily-revenue"].query.parse({
        ...range,
        companyId: company.id,
      }),
      "test",
    );
    expect(empty.rows).toHaveLength(0);
  }, 120000);
});

describe("BE-09b overdue stays and USD refunds", () => {
  it("keeps one overdue guest today, 5/10 occupied nights, and the board in agreement", async () => {
    const user = (
      await db.user.findUniqueOrThrow({ where: { username: "admin" } })
    ).id;
    const rooms = await seedOverdueReports(db, user, fixture);
    const service = app.get(ReportsService);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2039-01-04T10:00:00+07:00"));
    const generate = async (name: ReportName, from: string, to = from) =>
      service.generate(
        name,
        reportDefinitions[name].query.parse({
          from,
          to,
          companyId: fixture.companyId,
        }),
        "test",
      );
    try {
      const guests = reportDefinitions["guests-in-house"].response.parse(
        await generate("guests-in-house", "2039-01-04"),
      );
      expect(guests.rows.map((r) => r.guestName)).toEqual(["Overdue guest 0"]);
      // Keep the planned departure visible, even though the effective stay is extended.
      expect(guests.rows[0]!.departureAt).toBe("2039-01-02T12:00:00.000+07:00");
      const status = reportDefinitions["room-status-daily"].response.parse(
        await generate("room-status-daily", "2039-01-04"),
      );
      expect(status.totals).toMatchObject({
        inHouse: 1,
        guestInHouse: 1,
        checkOut: 0,
      });
      const occupancy = reportDefinitions.occupancy.response.parse(
        await generate("occupancy", "2039-01-01", "2039-01-05"),
      );
      // A: Jan 1/2/3/4, B: Jan 1 only; no invented future night or room charge.
      expect(occupancy.rows.map((r) => r.occupiedRoomNights)).toEqual([
        2, 1, 1, 1, 0,
      ]);
      expect(occupancy.totals).toEqual({
        occupiedRoomNights: 5,
        sellableRoomNights: 10,
        roomRevenueVnd: 600000,
        occupancy: 0.5,
        adrVnd: 120000,
        revparVnd: 60000,
      });
      const board = await app
        .get(BoardService)
        .board({ from: "2039-01-04", days: 1 });
      expect(
        board.segments.filter((r) =>
          rooms.some((x) => x.id === r.reservationRoomId),
        ),
      ).toMatchObject([
        {
          reservationRoomId: rooms[0]!.id,
          status: "IN_HOUSE",
          departureAt: "2039-01-04T10:00:00.000+07:00",
        },
      ]);
      expect(board.counters.IN_HOUSE).toBe(1);
      vi.setSystemTime(new Date("2039-01-04T00:00:00+07:00"));
      const midnightBoard = await app
        .get(BoardService)
        .board({ from: "2039-01-04", days: 1 });
      expect(
        midnightBoard.segments.filter((r) =>
          rooms.some((x) => x.id === r.reservationRoomId),
        ),
      ).toMatchObject([
        { reservationRoomId: rooms[0]!.id, status: "IN_HOUSE" },
      ]);
      expect(midnightBoard.counters.IN_HOUSE).toBe(1);
      const midnightStatus = reportDefinitions[
        "room-status-daily"
      ].response.parse(await generate("room-status-daily", "2039-01-04"));
      expect(midnightStatus.totals).toMatchObject({
        inHouse: 1,
        guestInHouse: 1,
      });
      const future = await app
        .get(BoardService)
        .board({ from: "2039-01-05", days: 1 });
      expect(
        future.segments.filter((r) =>
          rooms.some((x) => x.id === r.reservationRoomId),
        ),
      ).toEqual([]);
      // Same-day overdue is still present; actual late checkout retains the old night rule.
      vi.setSystemTime(new Date("2039-01-02T15:00:00+07:00"));
      const sameDay = reportDefinitions.occupancy.response.parse(
        await generate("occupancy", "2039-01-02"),
      );
      expect(sameDay.totals.occupiedRoomNights).toBe(1);
      const refund = reportDefinitions.cashier.response.parse(
        await service.generate(
          "cashier",
          reportDefinitions.cashier.query.parse({ date: "2039-01-04" }),
          "test",
        ),
      );
      expect(refund.rows).toMatchObject([
        {
          code: "BE09-USD-REFUND",
          amountUsd: "10.25",
          depositVnd: 0,
          refundVnd: 256250,
          amountVnd: -256250,
        },
      ]);
      expect(refund.groups[0]).toMatchObject({
        amountUsd: "10.25",
        refundVnd: 256250,
        amountVnd: -256250,
      });
      expect(refund.totals).toMatchObject({
        depositsVnd: -256250,
        refundsVnd: 256250,
        grandTotalVnd: -256250,
      });
      const received = reportDefinitions.cashier.response.parse(
        await service.generate(
          "cashier",
          reportDefinitions.cashier.query.parse({ date: "2039-01-01" }),
          "test",
        ),
      );
      expect(received.rows[0]).toMatchObject({
        amountUsd: "20.50",
        depositVnd: 512500,
        refundVnd: 0,
        amountVnd: 512500,
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
