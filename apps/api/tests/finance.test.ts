import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  Deposit,
  Folio,
  Invoice,
  PaymentVoucher,
  Reservation,
  reportDefinitions,
} from "@tpn/contracts";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { createDatabase } from "../src/database";
import { seedPassword } from "../prisma/seed";

const db = createDatabase(process.env.TEST_DATABASE_URL!);
const prefix = `BE07-${randomUUID().slice(0, 8)}`;
let app: INestApplication,
  cookie: string,
  userId: string,
  method: string,
  debtMethod: string,
  priceTypeId: string,
  classId: string,
  companyId: string;
let sequence: Awaited<ReturnType<typeof db.codeSequence.findMany>>;
const http = () => request(app.getHttpServer());
const post = (path: string, body: object = {}) =>
  http().post(`/api/v1/${path}`).set("Cookie", cookie).send(body);
const get = (path: string) =>
  http().get(`/api/v1/${path}`).set("Cookie", cookie);
const payment = (amount: number) => ({ paymentMethodId: method, amount });
async function create(extra: object = {}, room: object = {}) {
  const response = await post("reservations/individual", {
    bookerName: prefix,
    companyId,
    paymentMethodId: method,
    confirmed: true,
    room: {
      roomClassId: classId,
      priceTypeId,
      arrivalAt: "2046-01-01T14:00:00+07:00",
      departureAt: "2046-01-04T12:00:00+07:00",
      ...room,
    },
    ...extra,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return Reservation.parse(response.body);
}
async function folio(id: string, rid?: string) {
  const response = await get(
    `reservations/${id}/folio${rid ? `?reservationRoomId=${rid}` : ""}`,
  ).expect(200);
  return Folio.parse(response.body);
}
async function deposit(r: Reservation, amount = 100000, extra: object = {}) {
  const response = await post("deposits", {
    reservationId: r.id,
    amount,
    paymentMethodId: method,
    ...extra,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return Deposit.parse(response.body);
}
async function invoice(r: Reservation, total: number, extra: object = {}) {
  const response = await post("invoices", {
    reservationId: r.id,
    wholeGroup: true,
    totalVnd: total,
    payments: total ? [payment(total)] : [],
    ...extra,
  });
  expect(response.status, JSON.stringify(response.body)).toBe(201);
  return Invoice.parse(response.body);
}
beforeAll(async () => {
  sequence = await db.codeSequence.findMany();
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  cookie = `tpn_session=${(await app.get(AuthService).login({ username: "admin", password: seedPassword() })).token}`;
  userId = (await db.user.findUniqueOrThrow({ where: { username: "admin" } }))
    .id;
  method = (
    await db.paymentMethod.findFirstOrThrow({ where: { isDebt: false } })
  ).id;
  debtMethod = (
    await db.paymentMethod.findFirstOrThrow({ where: { isDebt: true } })
  ).id;
  priceTypeId = (
    await db.priceType.findUniqueOrThrow({ where: { code: "CB" } })
  ).id;
  classId = (
    await db.roomClass.create({
      data: {
        code: prefix,
        name: prefix,
        rackRateVnd: 100001n,
        rackRateUsd: "4.00",
      },
    })
  ).id;
  companyId = (
    await db.company.create({ data: { code: prefix, name: prefix } })
  ).id;
  app.get(ConfigService).set("ALLOW_CHECKOUT_WITH_DEBT", false);
});
afterAll(async () => {
  try {
    if (!classId || !companyId) return;
    expect(new URL(process.env.TEST_DATABASE_URL!).pathname).toBe("/tpn_test");
    expect(
      (
        await db.$queryRaw<
          { name: string }[]
        >`SELECT current_database() AS name`
      )[0]?.name,
    ).toBe("tpn_test");
    await db.$executeRaw`TRUNCATE invoice, deposit, payment_transfer, payment_voucher CASCADE`;
    const parents = await db.reservation.findMany({
      where: { bookerName: prefix },
      select: { id: true },
    });
    const ids = parents.map((r) => r.id);
    await db.reservationGuest.deleteMany({
      where: { reservationRoom: { reservationId: { in: ids } } },
    });
    await db.roomNight.deleteMany({
      where: { reservationRoom: { reservationId: { in: ids } } },
    });
    await db.reservationRoom.deleteMany({
      where: { reservationId: { in: ids } },
    });
    await db.reservation.deleteMany({ where: { id: { in: ids } } });
    await db.room.deleteMany({ where: { roomClassId: classId } });
    await db.roomClass.delete({ where: { id: classId } });
    await db.company.deleteMany({ where: { code: { startsWith: prefix } } });
    for (const seq of sequence)
      await db.codeSequence.update({
        where: { prefix: seq.prefix },
        data: { nextValue: seq.nextValue },
      });
  } finally {
    await app?.close();
    await db.$disconnect();
  }
});
describe("finance HTTP + PostgreSQL", () => {
  it.each([
    { actualPayment: 0, month: "03" },
    { actualPayment: 50000, month: "04" },
  ])(
    "reports only $actualPayment new receipts when applying credit; revenue and debt agree",
    async ({ actualPayment, month }) => {
      const company = await db.company.create({
        data: { code: `${prefix}-${month}`, name: `Credit reports ${month}` },
      });
      const from = `2046-${month}-01`,
        to = `2046-${month}-03`;
      const r = await create(
        { companyId: company.id, companyPaysRoom: true },
        {
          arrivalAt: `${from}T14:00:00+07:00`,
          departureAt: `2046-${month}-04T12:00:00+07:00`,
        },
      );
      await db.reservationRoom.update({
        where: { id: r.rooms[0]!.id },
        data: {
          status: "CHECKED_OUT",
          checkedInAt: new Date(`${from}T14:00:00+07:00`),
          checkedOutAt: new Date(`2046-${month}-04T12:00:00+07:00`),
        },
      });
      const firstNight = (await folio(r.id)).lines[0]!;
      const sourcePaid = 300003 - actualPayment;
      const source = await invoice(r, 100001, {
        wholeGroup: false,
        lines: [
          {
            reservationRoomId: firstNight.reservationRoomId,
            roomNightIds: [firstNight.roomNightId],
          },
        ],
        payments: [payment(sourcePaid)],
      });
      await db.invoice.update({
        where: { id: source.id },
        data: { paidAt: new Date(`${from}T15:00:00+07:00`) },
      });
      const bill = await invoice(r, 200002, {
        payments: actualPayment ? [payment(actualPayment)] : [],
      });
      expect(bill.creditAppliedVnd).toBe(200002 - actualPayment);
      await db.invoice.update({
        where: { id: bill.id },
        data: { paidAt: new Date(`2046-${month}-02T15:00:00+07:00`) },
      });
      const sourceReport = reportDefinitions.cashier.response.parse(
        (await get(`reports/cashier?date=${from}`).expect(200)).body,
      );
      expect(sourceReport.totals.paymentsVnd).toBe(sourcePaid);
      const cashierReport = reportDefinitions.cashier.response.parse(
        (await get(`reports/cashier?date=2046-${month}-02`).expect(200)).body,
      );
      expect(cashierReport.rows).toHaveLength(1);
      expect(cashierReport.rows[0]).toMatchObject({
        code: bill.code,
        totalVnd: 200002,
        paidVnd: actualPayment,
        amountVnd: actualPayment,
      });
      expect(cashierReport.groups[0]).toMatchObject({
        paidVnd: actualPayment,
        amountVnd: actualPayment,
      });
      expect(cashierReport.totals).toMatchObject({
        paymentsVnd: actualPayment,
        grandTotalVnd: actualPayment,
      });
      expect(
        sourceReport.totals.paymentsVnd + cashierReport.totals.paymentsVnd,
      ).toBe(300003);
      const query = `from=${from}&to=${to}&companyId=${company.id}`;
      const revenue = reportDefinitions["daily-revenue"].response.parse(
        (await get(`reports/daily-revenue?${query}`).expect(200)).body,
      );
      expect(revenue.totals).toEqual({ roomNights: 3, roomRevenueVnd: 300003 });
      const stay = reportDefinitions["stay-list"].response.parse(
        (await get(`reports/stay-list?${query}`).expect(200)).body,
      );
      expect(stay.rows).toHaveLength(1);
      expect(stay.totals.remainingVnd).toBe(0);
      expect((await folio(r.id)).remainingVnd).toBe(0);
      const debt = reportDefinitions["company-debt"].response.parse(
        (await get(`reports/company-debt?${query}`).expect(200)).body,
      );
      expect(debt.totals.debtVnd).toBe(0);
      expect(
        (await get(`debts?companyId=${company.id}`).expect(200)).body.items,
      ).toEqual([]);

      // Removing the source's receipts reopens debt even though the consuming bill stays PAID.
      await post(`invoices/${source.id}/cancel`, {
        reason: "Cancel consumed credit source",
      }).expect(200);
      expect((await folio(r.id)).remainingVnd).toBe(sourcePaid);
      const reopenedStay = reportDefinitions["stay-list"].response.parse(
        (await get(`reports/stay-list?${query}`).expect(200)).body,
      );
      expect(reopenedStay.totals.remainingVnd).toBe(sourcePaid);
      const reopenedDebt = reportDefinitions["company-debt"].response.parse(
        (await get(`reports/company-debt?${query}`).expect(200)).body,
      );
      expect(reopenedDebt.totals.debtVnd).toBe(sourcePaid);
      expect(
        (await get(`debts?companyId=${company.id}`).expect(200)).body.items[0]
          .amountVnd,
      ).toBe(sourcePaid);
      expect(
        (await get(`reports/cashier?date=${from}`).expect(200)).body.totals
          .paymentsVnd,
      ).toBe(0);
      expect(
        (await get(`reports/daily-revenue?${query}`).expect(200)).body.totals,
      ).toEqual(revenue.totals);
    },
  );
  it("uses mixed-currency overpayment on the next invoice and restores it on cancellation", async () => {
    const r = await create();
    const nights = await db.roomNight.findMany({
      where: { reservationRoomId: r.rooms[0]!.id },
      orderBy: { stayDate: "asc" },
    });
    for (const [index, night] of nights.entries())
      await db.roomNight.update({
        where: { id: night.id },
        data: { priceVnd: index === 0 ? 590000n : 600000n },
      });
    await invoice(r, 590000, {
      wholeGroup: false,
      lines: [
        { reservationRoomId: r.rooms[0]!.id, roomNightIds: [nights[0]!.id] },
      ],
      payments: [
        payment(100000),
        {
          paymentMethodId: method,
          currencyCode: "USD",
          amountUsd: "20.00",
          exchangeRate: 25000,
        },
      ],
    });
    expect((await folio(r.id)).remainingVnd).toBe(1190000);
    await post("invoices", {
      reservationId: r.id,
      wholeGroup: true,
      totalVnd: 1200000,
      payments: [payment(1189999)],
    }).expect(422);
    const bill = await invoice(r, 1200000, { payments: [payment(1190000)] });
    expect(bill.remainingVnd).toBe(0);
    expect(
      (await db.invoice.findUniqueOrThrow({ where: { id: bill.id } }))
        .creditAppliedVnd,
    ).toBe(10000n);
    expect((await folio(r.id)).remainingVnd).toBe(0);
    expect(
      (await get(`reservations/${r.id}`).expect(200)).body.rooms[0]
        .remainingVnd,
    ).toBe(0);
    const printed = await get(`invoices/${bill.id}/print`).expect(200);
    expect(printed.text).toContain("<dt>Tín dụng đã trừ</dt><dd>10.000 ₫</dd>");
    expect(printed.text).toContain("<dt>Còn lại</dt><dd>0 ₫</dd>");
    await db.reservation.update({
      where: { id: r.id },
      data: { kind: "GROUP" },
    });
    const combined = await get(
      `invoices/${bill.id}/print?combined=true`,
    ).expect(200);
    expect(combined.text).toContain("<dt>Còn lại</dt><dd>0 ₫</dd>");
    expect(combined.text).not.toContain("Tín dụng đã trừ");
    expect(bill.creditAppliedVnd).toBe(10000);
    await post(`invoices/${bill.id}/cancel`, {
      reason: "Restore credit",
    }).expect(200);
    expect((await folio(r.id)).remainingVnd).toBe(1190000);
    await invoice(r, 1200000, { payments: [payment(1190000)] });
    expect((await folio(r.id)).remainingVnd).toBe(0);
  });
  it("serializes competing uses of credit, including an invoice paid entirely by credit", async () => {
    const r = await create();
    const nights = (await folio(r.id)).lines;
    const selection = (index: number) => [
      {
        reservationRoomId: r.rooms[0]!.id,
        roomNightIds: [nights[index]!.roomNightId],
      },
    ];
    const first = await invoice(r, 100001, {
      wholeGroup: false,
      lines: selection(0),
      payments: [payment(200002)],
    });
    const results = await Promise.all(
      [1, 2].map((index) =>
        post("invoices", {
          reservationId: r.id,
          lines: selection(index),
          totalVnd: 100001,
          payments: [],
        }),
      ),
    );
    expect(results.map((response) => response.status).sort()).toEqual([
      201, 422,
    ]);
    const consumed = results.find((response) => response.status === 201)!.body;
    expect(consumed.remainingVnd).toBe(0);
    expect((await folio(r.id)).remainingVnd).toBe(100001);
    await post(`invoices/${consumed.id}/cancel`, {
      reason: "Restore credit",
    }).expect(200);
    await invoice(r, 200002, { payments: [payment(100001)] });
    expect((await folio(r.id)).remainingVnd).toBe(0);
    // Cancelling the source overpayment removes its funds as well as its charges.
    await post(`invoices/${first.id}/cancel`, {
      reason: "Cancel source",
    }).expect(200);
    expect((await folio(r.id)).remainingVnd).toBe(200002);
    expect(
      (await get(`reservations/${r.id}`).expect(200)).body.rooms[0]
        .remainingVnd,
    ).toBe(200002);
    await post("invoices", {
      reservationId: r.id,
      wholeGroup: true,
      totalVnd: 100001,
      payments: [],
    }).expect(422);
  });
  it("counts applied deposits in credit without making unused deposits or other bookings spendable", async () => {
    const r = await create();
    const d = await deposit(r, 200000);
    await post("invoices", {
      reservationId: r.id,
      wholeGroup: true,
      totalVnd: 300003,
      payments: [payment(100003)],
    }).expect(422);
    const first = (await folio(r.id)).lines[0]!;
    await invoice(r, 1, {
      wholeGroup: false,
      lines: [
        {
          reservationRoomId: first.reservationRoomId,
          roomNightIds: [first.roomNightId],
        },
      ],
      deposits: [{ depositId: d.id, appliedVnd: 100000 }],
      payments: [payment(10001)],
    });
    const other = await create();
    await post("invoices", {
      reservationId: other.id,
      wholeGroup: true,
      totalVnd: 300003,
      payments: [payment(290003)],
    }).expect(422);
    await invoice(r, 100002, {
      deposits: [{ depositId: d.id, appliedVnd: 100000 }],
      payments: [payment(90002)],
    });
    expect((await folio(r.id)).remainingVnd).toBe(0);
  });
  it("documents all routes, all 21 catalog reasons, validates and protects writes", async () => {
    await http().post("/api/v1/invoices").send({}).expect(401);
    const { body } = await http().get("/api/docs-json").expect(200);
    for (const path of [
      "/deposits",
      "/deposits/{id}/refund",
      "/deposits/{id}/cancel",
      "/reservations/{id}/folio",
      "/invoices",
      "/invoices/{id}/cancel",
      "/invoices/{id}/print",
      "/payment-transfers",
      "/payment-transfers/{id}/cancel",
      "/payment-vouchers",
      "/payment-vouchers/{id}",
      "/debts",
    ])
      expect(body.paths[`/api/v1${path}`], path).toBeDefined();
    expect(body.paths["/api/v1/debts"].get.description).toContain(
      "[cần xác nhận]",
    );
    expect(await db.voucherReason.count()).toBe(21);
    await post("deposits", {}).expect(400);
    await get("deposits?receivedFrom=2046-02-30").expect(400);
    await get("deposits?receivedFrom=2046-02-02&receivedTo=2046-01-01").expect(
      422,
    );
  });
  it("collects, partially refunds and cancels deposits with attribution and filters", async () => {
    const r = await create();
    const d = await deposit(r, 100000, { reservationRoomId: r.rooms[0]!.id });
    expect(d.code).toMatch(/^C\d{6}$/);
    const refunded = await post(`deposits/${d.id}/refund`, {
      amount: 20000,
      refundedAt: "2046-01-01T10:00:00+07:00",
    }).expect(200);
    expect(Deposit.parse(refunded.body)).toMatchObject({
      refundAmount: 20000,
      availableVnd: 80000,
      refundedBy: userId,
    });
    await post(`deposits/${d.id}/refund`, { amount: 80001 }).expect(422);
    expect(
      (await get(`deposits?reservationId=${r.id}&cancelled=false`).expect(200))
        .body.total,
    ).toBe(1);
    const cancelled = await post(`deposits/${d.id}/cancel`, {
      reason: "Guest cancelled",
    }).expect(200);
    expect(Deposit.parse(cancelled.body)).toMatchObject({
      status: "CANCELLED",
      cancelReason: "Guest cancelled",
      cancelledBy: userId,
      availableVnd: 0,
    });
    expect(
      (
        await get(`deposits?reservationCode=${r.code}&cancelled=true`).expect(
          200,
        )
      ).body.total,
    ).toBe(1);
    await post(`deposits/${d.id}/cancel`, { reason: "Again" }).expect(409);
  });
  it("USD partial refunds round net credit half up with bigint", async () => {
    const r = await create();
    const d = await deposit(r, 0, {
      currencyCode: "USD",
      amountUsd: "1.03",
      exchangeRate: 25001,
    });
    expect(d.availableVnd).toBe(25751);
    const response = await post(`deposits/${d.id}/refund`, {
      amountUsd: "0.01",
    }).expect(200);
    expect(response.body.availableVnd).toBe(25501);
    await post(`deposits/${d.id}/refund`, {
      amount: 1,
      amountUsd: "0.01",
    }).expect(422);
  });
  it("folio agrees with reservation and checkout after discounts and scoped cọc", async () => {
    const r = await create({}, { discountPercent: 7, discountAmountVnd: 100 });
    const room = r.rooms[0]!;
    await deposit(r, 50000, { reservationRoomId: room.id });
    const f = await folio(r.id, room.id);
    expect(f.totalVnd - f.discountVnd).toBe(278903);
    expect(f.remainingVnd).toBe(228903);
    expect(
      (await get(`reservations/${r.id}`).expect(200)).body.rooms[0]
        .remainingVnd,
    ).toBe(f.remainingVnd);
    const physical = await db.room.create({
      data: { roomClassId: classId, number: `${prefix}-checkout`, floor: 1 },
    });
    await db.reservationRoom.update({
      where: { id: room.id },
      data: { status: "IN_HOUSE", roomId: physical.id },
    });
    const response = await post(
      `reservation-rooms/${room.id}/check-out`,
    ).expect(422);
    expect(response.body.details.remainingVnd).toBe(f.remainingVnd);
    const d = (await folio(r.id)).deposits[0]!;
    await invoice(r, 228903, {
      deposits: [{ depositId: d.id, appliedVnd: 50000 }],
    });
    expect((await folio(r.id, room.id)).remainingVnd).toBe(0);
    await post(`reservation-rooms/${room.id}/check-out`).expect(200);
  });
  it("invoices selected nights then remaining nights with exact discount allocation", async () => {
    const r = await create({}, { discountPercent: 7, discountAmountVnd: 100 });
    const f = await folio(r.id);
    const first = f.lines[0]!;
    const one = await invoice(r, first.amountVnd, {
      wholeGroup: false,
      lines: [
        {
          reservationRoomId: first.reservationRoomId,
          roomNightIds: [first.roomNightId],
        },
      ],
    });
    expect(one.code).toMatch(/^P\d{6}$/);
    await post("invoices", {
      reservationId: r.id,
      lines: [
        {
          reservationRoomId: first.reservationRoomId,
          roomNightIds: [first.roomNightId],
        },
      ],
      payments: [payment(first.amountVnd)],
      totalVnd: first.amountVnd,
    }).expect(409);
    const rest = (await folio(r.id)).lines
      .filter((l) => !l.invoiced)
      .reduce((s, l) => s + l.amountVnd, 0);
    await invoice(r, rest);
    expect((await folio(r.id)).remainingVnd).toBe(0);
  });
  it("serializes concurrent invoicing of the same night to one success and one 409", async () => {
    const r = await create();
    const first = (await folio(r.id)).lines[0]!;
    const body = {
      reservationId: r.id,
      lines: [
        {
          reservationRoomId: first.reservationRoomId,
          roomNightIds: [first.roomNightId],
        },
      ],
      payments: [payment(first.amountVnd)],
      totalVnd: first.amountVnd,
    };
    const results = await Promise.all([
      post("invoices", body),
      post("invoices", body),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });
  it("reads invoice JSON with the list serializer, financial details and actor names while print remains HTML", async () => {
    const r = await create();
    const d = await deposit(r, 100000);
    const bill = await invoice(r, 200003, {
      deposits: [{ depositId: d.id, appliedVnd: 100000 }],
      payments: [
        payment(100003),
        {
          currencyCode: "USD",
          amountUsd: "4.00",
          exchangeRate: 25000,
          paymentMethodId: method,
        },
      ],
    });
    await http().get(`/api/v1/invoices/${bill.id}`).expect(401);
    await get("invoices/not-a-uuid").expect(400);
    await get(`invoices/${randomUUID()}`).expect(404);
    const response = await get(`invoices/${bill.id}`).expect(200);
    expect(response.headers["content-type"]).toContain("application/json");
    const detail = Invoice.parse(response.body);
    const listed = (await get(`invoices?reservationId=${r.id}`).expect(200))
      .body.items[0];
    expect(response.body).toEqual(listed);
    expect(detail).toEqual(bill);
    const actor = (await db.user.findUniqueOrThrow({ where: { id: userId } }))
      .fullName;
    expect(detail).toMatchObject({
      createdByName: actor,
      cashierName: actor,
      cancelledByName: null,
      totalVnd: 200003,
      paidVnd: 200003,
      remainingVnd: 0,
      deposits: [{ depositId: d.id, appliedVnd: 100000 }],
    });
    expect(detail.lines).toHaveLength(3);
    expect(detail.payments).toHaveLength(2);
    expect(detail.payments).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          currencyCode: "USD",
          amountUsd: "4.00",
          amountVnd: 100000,
        }),
      ]),
    );
    const printed = await get(`invoices/${bill.id}/print`).expect(200);
    expect(printed.headers["content-type"]).toContain(
      "text/html; charset=utf-8",
    );
    expect(printed.text).toContain("<!DOCTYPE html>");
    await post(`invoices/${bill.id}/cancel`, { reason: "Detail test" }).expect(
      200,
    );
    const cancelled = Invoice.parse(
      (await get(`invoices/${bill.id}`).expect(200)).body,
    );
    expect(cancelled).toMatchObject({
      status: "CANCELLED",
      cancelledByName: actor,
      cancelReason: "Detail test",
    });
    expect(cancelled.cancelledAt).not.toBeNull();
    const { body: docs } = await http().get("/api/docs-json").expect(200);
    const operation = docs.paths["/api/v1/invoices/{id}"].get;
    expect(operation.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "id", in: "path", required: true }),
      ]),
    );
    const properties =
      operation.responses["200"].content["application/json"].schema.properties;
    for (const field of [
      "createdByName",
      "cancelledByName",
      "cashierName",
      "lines",
      "payments",
      "deposits",
    ])
      expect(properties[field]).toBeDefined();
    expect(operation.responses["404"]).toBeDefined();
  });
  it("handles mixed payments, applied deposits, negative remaining and print flags", async () => {
    const r = await create();
    const d = await deposit(r, 100000);
    const bill = await invoice(r, 200003, {
      deposits: [{ depositId: d.id, appliedVnd: 100000 }],
      payments: [
        payment(100003),
        {
          currencyCode: "USD",
          amountUsd: "4.01",
          exchangeRate: 25000,
          paymentMethodId: method,
        },
      ],
      receiptType: "VAT",
      customerName: "Guest",
      taxCode: "Test",
      printFlags: {
        combineRooms: true,
        groupByPrice: true,
        hidePrice: true,
        multipleCurrencies: true,
        wholeGroup: true,
      },
    });
    expect(bill.paidVnd).toBe(200253);
    expect(bill.remainingVnd).toBe(-250);
    expect((await folio(r.id)).remainingVnd).toBe(-250);
    expect(
      (await get(`invoices/${bill.id}/print`).expect(200)).text.includes(
        "Thành tiền",
      ),
    ).toBe(false);
    expect(
      (await get(`deposits?invoiceCode=${bill.code}`).expect(200)).body.items[0]
        .status,
    ).toBe("APPLIED");
    await post(`deposits/${d.id}/cancel`, { reason: "Applied" }).expect(422);
    await post(`deposits/${d.id}/refund`, { amount: 1 }).expect(422);
  });
  it("cancelling invoice frees nights and deposits and restores balance", async () => {
    const r = await create();
    const d = await deposit(r);
    const bill = await invoice(r, 200003, {
      deposits: [{ depositId: d.id, appliedVnd: 100000 }],
    });
    const response = await post(`invoices/${bill.id}/cancel`, {
      reason: "Reissue",
    }).expect(200);
    expect(Invoice.parse(response.body)).toMatchObject({
      status: "CANCELLED",
      cancelReason: "Reissue",
      cancelledBy: userId,
    });
    const f = await folio(r.id);
    expect(f.remainingVnd).toBe(200003);
    expect(f.lines.every((l) => !l.invoiced)).toBe(true);
    expect(f.deposits[0]?.availableVnd).toBe(100000);
    await invoice(r, 200003, {
      deposits: [{ depositId: d.id, appliedVnd: 100000 }],
    });
    await post(`invoices/${bill.id}/cancel`, { reason: "Again" }).expect(409);
  });
  it("cancelled invoices release a room for repricing while historical night references remain protected", async () => {
    const r = await create();
    const bill = await invoice(r, 300003);
    await post("invoices", {
      reservationId: r.id,
      lines: [{ reservationRoomId: r.rooms[0]!.id }],
      totalVnd: 300003,
      payments: [payment(300003)],
    }).expect(409);
    await post(`invoices/${bill.id}/cancel`, {
      reason: "Correct price",
    }).expect(200);
    await http()
      .patch(`/api/v1/reservation-rooms/${r.rooms[0]!.id}`)
      .set("Cookie", cookie)
      .send({ fixedPrice: true, priceVnd: 200000 })
      .expect(200);
    expect((await folio(r.id)).remainingVnd).toBe(600000);
    await http()
      .patch(`/api/v1/reservation-rooms/${r.rooms[0]!.id}`)
      .set("Cookie", cookie)
      .send({ departureAt: "2046-01-03T12:00:00+07:00" })
      .expect(422);
    expect(
      (await get(`invoices/${bill.id}/print`).expect(200)).text.includes(
        "300.003 ₫",
      ),
    ).toBe(true);
  });
  it("fully deposit-funded invoice permits no extra payment", async () => {
    const r = await create();
    const d = await deposit(r, 300003);
    await invoice(r, 0, {
      deposits: [{ depositId: d.id, appliedVnd: 300003 }],
    });
    expect((await folio(r.id)).remainingVnd).toBe(0);
  });
  it("rejects mismatch, underpayment, invalid deposit, foreign room and duplicate input atomically", async () => {
    const r = await create(),
      other = await create();
    const d = await deposit(other);
    const n = (await folio(r.id)).lines[0]!;
    for (const extra of [
      { totalVnd: 300002 },
      { payments: [payment(1)] },
      { deposits: [{ depositId: d.id, appliedVnd: 100000 }], totalVnd: 200003 },
      { wholeGroup: false, lines: [{ reservationRoomId: other.rooms[0]!.id }] },
    ])
      await post("invoices", {
        reservationId: r.id,
        wholeGroup: true,
        totalVnd: 300003,
        payments: [payment(300003)],
        ...extra,
      }).expect(422);
    await post("invoices", {
      reservationId: r.id,
      lines: [
        {
          reservationRoomId: n.reservationRoomId,
          roomNightIds: [n.roomNightId, n.roomNightId],
        },
      ],
      totalVnd: 100001,
      payments: [payment(100001)],
    }).expect(422);
    expect((await folio(r.id)).lines.every((l) => !l.invoiced)).toBe(true);
    expect(await db.invoice.count({ where: { reservationId: r.id } })).toBe(0);
  });
  it("moves payable and cancellation restores both sides; invalid/self transfers fail", async () => {
    const a = await create(),
      b = await create();
    const input = {
      fromReservationRoomId: a.rooms[0]!.id,
      toReservationId: b.id,
      amountVnd: 100000,
    };
    const response = await post("payment-transfers", input).expect(201);
    expect((await folio(a.id)).remainingVnd).toBe(200003);
    expect((await folio(b.id)).remainingVnd).toBe(400003);
    expect(
      (await get(`reservations/${a.id}`).expect(200)).body.rooms[0]
        .remainingVnd,
    ).toBe(200003);
    await post("payment-transfers", { ...input, amountVnd: 200004 }).expect(
      422,
    );
    await post("payment-transfers", { ...input, toReservationId: a.id }).expect(
      422,
    );
    await post(`payment-transfers/${response.body.id}/cancel`, {
      reason: "Restore",
    }).expect(200);
    expect((await folio(a.id)).remainingVnd).toBe(300003);
    expect((await folio(b.id)).remainingVnd).toBe(300003);
    await post(`payment-transfers/${response.body.id}/cancel`, {
      reason: "Again",
    }).expect(409);
  });
  it("settles transferred charges at target, source pays reduced nights; cancels in dependency order", async () => {
    const a = await create(),
      b = await create();
    const t = await post("payment-transfers", {
      fromReservationRoomId: a.rooms[0]!.id,
      toReservationId: b.id,
      amountVnd: 100000,
    }).expect(201);
    const billB = await invoice(b, 400003);
    expect(billB.lines.some((l) => l.paymentTransferId === t.body.id)).toBe(
      true,
    );
    expect((await folio(b.id)).remainingVnd).toBe(0);
    const billA = await invoice(a, 200003);
    expect((await folio(a.id)).remainingVnd).toBe(0);
    await post(`payment-transfers/${t.body.id}/cancel`, {
      reason: "Dependency",
    }).expect(422);
    await post(`invoices/${billA.id}/cancel`, { reason: "Restore" }).expect(
      200,
    );
    await post(`invoices/${billB.id}/cancel`, { reason: "Restore" }).expect(
      200,
    );
    await post(`payment-transfers/${t.body.id}/cancel`, {
      reason: "Restore",
    }).expect(200);
    expect((await folio(a.id)).remainingVnd).toBe(300003);
    expect((await folio(b.id)).remainingVnd).toBe(300003);
  });
  it("lists invoices with search filters and excludes mismatches", async () => {
    const r = await create();
    const bill = await invoice(r, 300003);
    const q = `reservationId=${r.id}&code=${bill.code}&companyId=${companyId}&paymentMethodId=${method}&status=PAID&createdBy=${userId}&arrivalFrom=2046-01-01&arrivalTo=2046-01-01`;
    expect((await get(`invoices?${q}`).expect(200)).body.total).toBe(1);
    expect(
      (await get(`invoices?${q}&groupName=missing`).expect(200)).body.total,
    ).toBe(0);
  });
  it("aggregates outstanding company-paid and debt-method invoices without double counting", async () => {
    const before = (
      await get(`debts?companyId=${companyId}`).expect(200)
    ).body.items.reduce(
      (s: number, x: { amountVnd: number }) => s + x.amountVnd,
      0,
    );
    const a = await create({ companyPaysRoom: true });
    const b = await create();
    await invoice(b, 300003, {
      payments: [{ amount: 300003, paymentMethodId: debtMethod }],
    });
    const response = await get(`debts?companyId=${companyId}`).expect(200);
    expect(response.body.items[0].amountVnd - before).toBe(600006);
    await invoice(a, 300003);
    expect(
      (await get(`debts?companyId=${companyId}`).expect(200)).body.items[0]
        .amountVnd - before,
    ).toBe(300003);
  });
  it("invoices a whole group and distributes group c?c across room folios", async () => {
    const response = await post("reservations/group", {
      bookerName: prefix,
      groupName: prefix,
      companyId,
      paymentMethodId: method,
      confirmed: true,
      arrivalAt: "2046-02-01T14:00:00+07:00",
      departureAt: "2046-02-04T12:00:00+07:00",
      lines: [{ roomClassId: classId, priceTypeId, quantity: 2 }],
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    const r = Reservation.parse(response.body);
    const d = await deposit(r, 350000);
    const f = await folio(r.id);
    expect(f.remainingVnd).toBe(250006);
    expect(f.rooms.map((r) => r.depositVnd).sort((a, b) => a - b)).toEqual([
      49997, 300003,
    ]);
    for (const room of f.rooms)
      expect((await folio(r.id, room.reservationRoomId)).remainingVnd).toBe(
        room.remainingVnd,
      );
    const bill = await invoice(r, 250006, {
      deposits: [{ depositId: d.id, appliedVnd: 350000 }],
    });
    expect(bill.lines).toHaveLength(6);
    expect((await folio(r.id)).remainingVnd).toBe(0);
    expect(
      (
        await get(`invoices?reservationId=${r.id}&groupName=${prefix}`).expect(
          200,
        )
      ).body.total,
    ).toBe(1);
  });
  it("serializes refund and deposit application without overspending credit", async () => {
    const r = await create();
    const d = await deposit(r, 100000);
    const results = await Promise.all([
      post(`deposits/${d.id}/refund`, { amount: 100000 }),
      post("invoices", {
        reservationId: r.id,
        wholeGroup: true,
        totalVnd: 200003,
        deposits: [{ depositId: d.id, appliedVnd: 100000 }],
        payments: [payment(200003)],
      }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      results[0]!.status === 200 ? 200 : 201,
      422,
    ]);
    expect((await folio(r.id)).deposits[0]!.availableVnd).toBe(0);
  });
  it("attributes debt payments to the invoice company and removes cancelled invoice debt", async () => {
    const company = await db.company.create({
      data: { code: `${prefix}-debt-company`, name: prefix },
    });
    const r = await create();
    const bill = await invoice(r, 300003, {
      companyId: company.id,
      payments: [{ amount: 300003, paymentMethodId: debtMethod }],
    });
    expect(
      (await get(`debts?companyId=${company.id}`).expect(200)).body.items,
    ).toEqual([
      { companyId: company.id, companyName: prefix, amountVnd: 300003 },
    ]);
    await post(`invoices/${bill.id}/cancel`, { reason: "Wrong debtor" }).expect(
      200,
    );
    expect(
      (await get(`debts?companyId=${company.id}`).expect(200)).body.items,
    ).toEqual([]);
  });
  it("vouchers CRUD, catalog reasons, date filters, cancellation and soft deletion preserve attribution", async () => {
    const reason = (await db.voucherReason.findFirstOrThrow()).id;
    const response = await post("payment-vouchers", {
      receiver: prefix,
      accountingDate: "2046-01-02",
      paymentMethodId: method,
      reasonId: reason,
      amount: 12345,
    }).expect(201);
    const v = PaymentVoucher.parse(response.body);
    expect(v.code).toMatch(/^\d{6}$/);
    const patched = await http()
      .patch(`/api/v1/payment-vouchers/${v.id}`)
      .set("Cookie", cookie)
      .send({ amount: 12346 })
      .expect(200);
    expect(patched.body.amount).toBe(12346);
    expect(
      (
        await get(
          `payment-vouchers?code=${v.code}&reasonId=${reason}&accountingFrom=2046-01-02&accountingTo=2046-01-02`,
        ).expect(200)
      ).body.total,
    ).toBe(1);
    await http()
      .delete(`/api/v1/payment-vouchers/${v.id}`)
      .set("Cookie", cookie)
      .send({ reason: "Duplicate" })
      .expect(200);
    expect(
      (await get(`payment-vouchers?code=${v.code}`).expect(200)).body.total,
    ).toBe(0);
    expect(
      (await get(`payment-vouchers?code=${v.code}&deleted=true`).expect(200))
        .body.items[0],
    ).toMatchObject({ deletedBy: userId, cancelReason: "Duplicate" });
    await http()
      .patch(`/api/v1/payment-vouchers/${v.id}`)
      .set("Cookie", cookie)
      .send({ amount: 1 })
      .expect(422);
    expect(
      (await get(`payment-vouchers/${v.id}`).expect(200)).body.deletedAt,
    ).toBeTruthy();
    await post("payment-vouchers", {
      receiver: prefix,
      accountingDate: "2046-01-02",
      paymentMethodId: method,
      reasonId: randomUUID(),
      amount: 1,
    }).expect(422);
    const second = await post("payment-vouchers", {
      receiver: prefix,
      accountingDate: "2046-01-02",
      paymentMethodId: method,
      reasonId: reason,
      amount: 1,
    }).expect(201);
    const cancel = await post(`payment-vouchers/${second.body.id}/cancel`, {
      reason: "Cancelled",
    }).expect(200);
    expect(cancel.body.cancelledBy).toBe(userId);
  });
  it("returns actor display names with UUIDs and only standard paging keys", async () => {
    const name = (await db.user.findUniqueOrThrow({ where: { id: userId } }))
      .fullName;
    const a = await create(),
      b = await create();
    const d = await deposit(a, 100000);
    expect(d).toMatchObject({
      createdBy: userId,
      createdByName: name,
      cashierId: userId,
      cashierName: name,
      cancelledByName: null,
      refundedByName: null,
      amountVnd: 100000,
    });
    const refund = await post(`deposits/${d.id}/refund`, {
      amount: 20000,
    }).expect(200);
    expect(refund.body).toMatchObject({
      refundedBy: userId,
      refundedByName: name,
      amountVnd: 100000,
      availableVnd: 80000,
    });
    const cancel = await post(`deposits/${d.id}/cancel`, {
      reason: "Test",
    }).expect(200);
    expect(cancel.body).toMatchObject({
      cancelledBy: userId,
      cancelledByName: name,
    });
    const bill = await invoice(a, 300003);
    expect(bill).toMatchObject({
      createdBy: userId,
      createdByName: name,
      cashierId: userId,
      cashierName: name,
      cancelledByName: null,
    });
    const cancelled = await post(`invoices/${bill.id}/cancel`, {
      reason: "Test",
    }).expect(200);
    expect(cancelled.body).toMatchObject({
      cancelledBy: userId,
      cancelledByName: name,
    });
    const transfer = await post("payment-transfers", {
      fromReservationRoomId: a.rooms[0]!.id,
      toReservationId: b.id,
      amountVnd: 100000,
    }).expect(201);
    expect(transfer.body).toMatchObject({
      createdBy: userId,
      createdByName: name,
      cancelledByName: null,
    });
    const reversed = await post(
      `payment-transfers/${transfer.body.id}/cancel`,
      { reason: "Test" },
    ).expect(200);
    expect(reversed.body).toMatchObject({
      cancelledBy: userId,
      cancelledByName: name,
    });
    expect(
      (await folio(a.id)).transfers.find((t) => t.id === transfer.body.id)
        ?.cancelledByName,
    ).toBe(name);
    const reason = (await db.voucherReason.findFirstOrThrow()).id;
    const v = await post("payment-vouchers", {
      receiver: prefix,
      accountingDate: "2046-01-02",
      paymentMethodId: method,
      reasonId: reason,
      amount: 1,
    }).expect(201);
    expect(v.body).toMatchObject({
      createdBy: userId,
      createdByName: name,
      deletedByName: null,
      cancelledByName: null,
    });
    const deleted = await http()
      .delete(`/api/v1/payment-vouchers/${v.body.id}`)
      .set("Cookie", cookie)
      .send({ reason: "Test" })
      .expect(200);
    expect(deleted.body).toMatchObject({
      deletedBy: userId,
      deletedByName: name,
    });
    const v2 = await post("payment-vouchers", {
      receiver: prefix,
      accountingDate: "2046-01-02",
      paymentMethodId: method,
      reasonId: reason,
      amount: 1,
    }).expect(201);
    expect(
      (
        await post(`payment-vouchers/${v2.body.id}/cancel`, {
          reason: "Test",
        }).expect(200)
      ).body,
    ).toMatchObject({ cancelledBy: userId, cancelledByName: name });
    for (const path of [
      `deposits?code=${d.code}`,
      `invoices?code=${bill.code}`,
      `payment-vouchers?code=${v.body.code}&deleted=true`,
    ]) {
      const response = await get(path).expect(200);
      expect(Object.keys(response.body).sort()).toEqual([
        "items",
        "page",
        "pageSize",
        "total",
      ]);
      expect(response.body.items[0].createdByName).toBe(name);
    }
  });
  it("keeps collected VND value stable when a USD deposit is refunded", async () => {
    const r = await create();
    const d = await deposit(r, 0, {
      currencyCode: "USD",
      amountUsd: "1.03",
      exchangeRate: 25001,
    });
    expect(d.amountVnd).toBe(25751);
    const refunded = await post(`deposits/${d.id}/refund`, {
      amountUsd: "0.01",
    }).expect(200);
    expect(refunded.body).toMatchObject({
      amountVnd: 25751,
      availableVnd: 25501,
    });
    expect((await folio(r.id)).deposits[0]!.amountVnd).toBe(25751);
  });
  it("legacy invoice without payments has zero remaining in print, list and folio", async () => {
    const r = await create();
    const row = await db.invoice.create({
      data: {
        code: `LEGACY-${randomUUID()}`,
        reservationId: r.id,
        cashierId: userId,
        invoiceLineInvoiceIdRecords: {
          create: {
            reservationRoomId: r.rooms[0]!.id,
            description: "Legacy room",
            amountVnd: 300003n,
          },
        },
      },
    });
    const printed = await get(`invoices/${row.id}/print`).expect(200);
    expect(printed.headers["content-type"]).toContain("text/html");
    expect(printed.text).toContain("<dt>Còn lại</dt><dd>0 ₫</dd>");
    expect(
      (await get(`invoices?reservationId=${r.id}`).expect(200)).body.items[0]
        .remainingVnd,
    ).toBe(0);
    expect((await folio(r.id)).remainingVnd).toBe(0);
    expect(
      (await get(`reservations/${r.id}`).expect(200)).body.rooms[0]
        .remainingVnd,
    ).toBe(0);
  });
  it("rejects transfer-out of incoming payable from a fully billed anchor room", async () => {
    const a = await create(),
      b = await create(),
      c = await create();
    await invoice(b, 300003);
    await post("payment-transfers", {
      fromReservationRoomId: a.rooms[0]!.id,
      toReservationId: b.id,
      amountVnd: 100000,
    }).expect(201);
    expect((await folio(b.id)).remainingVnd).toBe(100000);
    await post("payment-transfers", {
      fromReservationRoomId: b.rooms[0]!.id,
      toReservationId: c.id,
      amountVnd: 100000,
    }).expect(422);
    expect(
      await db.paymentTransfer.count({
        where: { fromReservationRoomId: b.rooms[0]!.id },
      }),
    ).toBe(0);
    const bill = await invoice(b, 100000);
    expect(bill.lines).toHaveLength(1);
    expect(bill.lines[0]!.paymentTransferId).toBeTruthy();
    expect((await folio(b.id)).remainingVnd).toBe(0);
    expect((await folio(c.id)).remainingVnd).toBe(300003);
  });
});
