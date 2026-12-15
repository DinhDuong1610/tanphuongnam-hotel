import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import {
  reportDefinitions,
  type ReportName,
  type ReportQuery,
  type ReportHeader,
  CashierReportResponse,
  type CashierRow,
  GuestsInHouseReportQuery,
  CompanyDebtReportResponse,
} from "@tpn/contracts";
import { z } from "zod";
import { PrismaService } from "../prisma.module";
import { effectiveDeparture, hotelWindow } from "../board/board.helpers";
import {
  serializeDateTime as instant,
  serializeHotelDate as day,
  serializeVnd as vnd,
  serializeUsd,
} from "../common/serialize";
import {
  balance,
  loadBalances,
  moneyVnd,
  nightAmounts,
  sum,
  type Tx,
} from "../finance/finance.helpers";

export const titles: Record<ReportName, string> = {
  cashier: "Báo cáo thu ngân",
  "room-status-daily": "Tình trạng phòng trong ngày",
  "monthly-bookings-by-company": "Đặt phòng tháng theo công ty",
  "front-desk-room-revenue": "Bảng kê tiền phòng tại lễ tân",
  "daily-revenue": "Doanh thu hằng ngày",
  "stay-list": "Danh sách đặt phòng",
  "guests-in-house": "Khách lưu trú",
  occupancy: "Công suất phòng và ADR RevPAR",
  "company-debt": "Công nợ theo công ty",
};
const DAY = 86400000;
export const WALK_IN = "Khách lẻ";
type SourceRow = { source: string; roomRevenueVnd: number; totalVnd: number };
/** Daily revenue subtotal per source (nguồn), sorted by source name. */
export function sourceTotals(rows: SourceRow[]) {
  const totals = new Map<
    string,
    {
      source: string;
      roomNights: number;
      roomRevenueVnd: number;
      totalVnd: number;
    }
  >();
  for (const r of rows) {
    const t = totals.get(r.source) ?? {
      source: r.source,
      roomNights: 0,
      roomRevenueVnd: 0,
      totalVnd: 0,
    };
    t.roomNights++;
    t.roomRevenueVnd += r.roomRevenueVnd;
    t.totalVnd += r.totalVnd;
    totals.set(r.source, t);
  }
  return [...totals.values()].sort((a, b) => a.source.localeCompare(b.source));
}
export function period(q: ReportQuery) {
  if ("date" in q) return { from: q.date, to: q.date };
  if ("month" in q) {
    const start = new Date(`${q.month}-01T00:00:00Z`);
    start.setUTCMonth(start.getUTCMonth() + 1);
    return {
      from: `${q.month}-01`,
      to: new Date(+start - DAY).toISOString().slice(0, 10),
    };
  }
  return { from: q.from, to: q.to };
}
export function dates(from: string, to: string) {
  const result: string[] = [];
  for (let d = Date.parse(from); d <= Date.parse(to); d += DAY)
    result.push(new Date(d).toISOString().slice(0, 10));
  return result;
}
const active = (status: string) => !["CANCELLED", "NO_SHOW"].includes(status);
const locked = (status: string) =>
  ["LOCKED", "OUT_OF_ORDER", "REPAIR"].includes(status);
const roomInclude = {
  room: true,
  roomClass: true,
  reservation: {
    include: {
      company: true,
      customerType: true,
      market: true,
      paymentMethod: true,
    },
  },
  roomNightReservationRoomIdRecords: {
    orderBy: [{ stayDate: "asc" }, { id: "asc" }],
  },
  reservationGuestReservationRoomIdRecords: {
    include: { guest: true },
    orderBy: { id: "asc" },
  },
} satisfies Prisma.ReservationRoomInclude;
type Room = Prisma.ReservationRoomGetPayload<{ include: typeof roomInclude }>;
const base = (r: Room) => ({
  bookingCode: r.reservation.code,
  reservationRoomId: r.id,
  companyName: r.reservation.company?.name ?? "",
  guestName:
    r.reservationGuestReservationRoomIdRecords
      .map((g) => g.guest.fullName)
      .join(", ") ||
    r.reservation.groupName ||
    r.reservation.bookerName ||
    "",
  room: r.room?.number ?? "",
  arrivalAt: instant(r.arrivalAt),
  departureAt: instant(r.departureAt),
  status: r.status,
});
const occupied = (r: Room, date: string, now: Date) => {
  if (!active(r.status) || !r.checkedInAt) return false;
  const arrival = day(r.checkedInAt),
    departure = day(effectiveDeparture(r, now));
  // Same-day stays consume one room-night; late checkout does not invent a second night.
  return (
    arrival <= date &&
    (date < departure ||
      (date === departure && !r.checkedOutAt && r.departureAt <= now) ||
      (arrival === departure && date === arrival))
  );
};

@Injectable()
export class ReportsService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  async generate(name: ReportName, q: ReportQuery, generatedByName: string) {
    const p = period(q);
    const now = new Date();
    const header: ReportHeader = {
      hotelName:
        this.config.get<string>("HOTEL_NAME") || "TAN PHUONG NAM HOTEL",
      address:
        this.config.get<string>("HOTEL_ADDRESS") ||
        "494A Đường 2/9, P. Hòa Cường Nam, Q. Hải Châu, TP Đà Nẵng",
      title: titles[name],
      period: p,
      generatedAt: instant(now),
      generatedByName,
    };
    return this.db.$transaction(
      async (tx) => {
        const result =
          name === "cashier"
            ? await this.cashier(tx, header)
            : await this.rooms(tx, name, q, header, now);
        return reportDefinitions[name].response.parse(result);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 20000,
      },
    );
  }

  private async cashier(tx: Tx, header: ReportHeader) {
    const { start, end } = hotelWindow(header.period.from, 1);
    const context = {
      include: {
        company: true,
        paymentMethod: true,
        reservationRoomReservationIdRecords: {
          include: {
            room: true,
            reservationGuestReservationRoomIdRecords: {
              include: { guest: true },
            },
          },
          orderBy: { id: "asc" as const },
        },
      },
    };
    const [invoices, deposits, vouchers] = await Promise.all([
      tx.invoice.findMany({
        where: { status: "PAID", paidAt: { gte: start, lt: end } },
        include: {
          reservation: context,
          company: true,
          cashier: true,
          invoicePaymentInvoiceIdRecords: {
            include: { paymentMethod: true },
            orderBy: { id: "asc" },
          },
          invoiceDepositInvoiceIdRecords: {
            include: { deposit: { include: { paymentMethod: true } } },
          },
          invoiceLineInvoiceIdRecords: true,
        },
        orderBy: [{ paidAt: "asc" }, { code: "asc" }],
      }),
      tx.deposit.findMany({
        where: {
          status: { not: "CANCELLED" },
          OR: [
            { receivedAt: { gte: start, lt: end } },
            { refundedAt: { gte: start, lt: end } },
          ],
        },
        include: {
          reservation: context,
          cashier: true,
          paymentMethod: true,
          invoiceDepositDepositIdRecords: {
            where: { invoice: { status: "PAID" } },
            include: { invoice: true },
          },
        },
        orderBy: [{ receivedAt: "asc" }, { code: "asc" }],
      }),
      tx.paymentVoucher.findMany({
        where: {
          deletedAt: null,
          cancelledAt: null,
          accountingDate: new Date(`${header.period.from}T00:00:00Z`),
        },
        include: { paymentMethod: true, createdByUser: true },
        orderBy: { code: "asc" },
      }),
    ]);
    const rows: z.infer<typeof CashierRow>[] = [];
    const booking = (r: (typeof invoices)[number]["reservation"]) => {
      const rooms = r.reservationRoomReservationIdRecords;
      return {
        bookingCode: r.code,
        rooms: rooms
          .map((x) => x.room?.number ?? "")
          .filter(Boolean)
          .join(", "),
        companyName: r.company?.name ?? "",
        guestName:
          rooms
            .flatMap((r) =>
              r.reservationGuestReservationRoomIdRecords.map(
                (g) => g.guest.fullName,
              ),
            )
            .join(", ") ||
          r.groupName ||
          r.bookerName ||
          "",
        arrivalDate: rooms.length
          ? day(new Date(Math.min(...rooms.map((x) => +x.arrivalAt))))
          : "",
        departureDate: rooms.length
          ? day(new Date(Math.max(...rooms.map((x) => +x.departureAt))))
          : "",
      };
    };
    for (const i of invoices) {
      const total = vnd(
        sum(i.invoiceLineInvoiceIdRecords.map((l) => l.amountVnd)),
      );
      const deposit = vnd(
        sum(i.invoiceDepositInvoiceIdRecords.map((d) => d.appliedVnd)),
      );
      i.invoicePaymentInvoiceIdRecords.forEach((p, index) =>
        rows.push({
          ...booking(i.reservation),
          section: "payments",
          methodId: p.paymentMethodId,
          methodName: p.paymentMethod.name,
          code: i.code,
          coBill: i.code,
          staffName: i.cashier.fullName,
          guestName: i.customerName ?? booking(i.reservation).guestName,
          documentDate: instant(i.paidAt),
          currencyCode: p.currencyCode,
          amountUsd: serializeUsd(p.amountUsd),
          totalVnd: index ? 0 : total,
          depositVnd: index ? 0 : deposit,
          paidVnd: vnd(p.amountVnd),
          refundVnd: 0,
          amountVnd: vnd(p.amountVnd),
          status: i.status,
        }),
      );
      // Deposit/credit-funded bills remain visible, but reused funds are not new receipts.
      if (!i.invoicePaymentInvoiceIdRecords.length) {
        const method =
          i.invoiceDepositInvoiceIdRecords[0]?.deposit.paymentMethod ??
          i.reservation.paymentMethod;
        rows.push({
          ...booking(i.reservation),
          section: "payments",
          methodId: method.id,
          methodName: method.name,
          code: i.code,
          coBill: i.code,
          staffName: i.cashier.fullName,
          documentDate: instant(i.paidAt),
          currencyCode: "VND",
          amountUsd: "0.00",
          totalVnd: total,
          depositVnd: deposit,
          paidVnd: total - deposit - vnd(i.creditAppliedVnd),
          refundVnd: 0,
          amountVnd: total - deposit - vnd(i.creditAppliedVnd),
          status: i.status,
        });
      }
    }
    for (const d of deposits) {
      const received = d.receivedAt >= start && d.receivedAt < end;
      const refunded =
        d.refundedAt && d.refundedAt >= start && d.refundedAt < end;
      const refund = refunded
        ? moneyVnd({
            ...d,
            amount: d.refundAmount,
            amountUsd: d.refundAmountUsd,
          })
        : 0n;
      const amount = received ? moneyVnd(d) : 0n;
      rows.push({
        ...booking(d.reservation),
        section: "deposits",
        methodId: d.paymentMethodId,
        methodName: d.paymentMethod.name,
        code: d.code,
        coBill: d.invoiceDepositDepositIdRecords
          .map((a) => a.invoice.code)
          .join(", "),
        staffName: d.cashier.fullName,
        documentDate: instant(received ? d.receivedAt : d.refundedAt!),
        currencyCode: d.currencyCode,
        amountUsd: serializeUsd(received ? d.amountUsd : d.refundAmountUsd),
        totalVnd: 0,
        depositVnd: vnd(amount),
        paidVnd: 0,
        refundVnd: vnd(refund),
        refundDate: refunded ? instant(d.refundedAt!) : null,
        amountVnd: vnd(amount - refund),
        status: d.status,
      });
    }
    for (const v of vouchers)
      rows.push({
        section: "vouchers",
        methodId: v.paymentMethodId,
        methodName: v.paymentMethod.name,
        code: v.code,
        bookingCode: "",
        coBill: "",
        rooms: "",
        companyName: "",
        guestName: v.receiver,
        arrivalDate: "",
        departureDate: "",
        staffName: v.createdByUser?.fullName ?? "",
        documentDate: header.period.from,
        currencyCode: "VND",
        amountUsd: "0.00",
        totalVnd: 0,
        depositVnd: 0,
        paidVnd: vnd(v.amount),
        refundVnd: 0,
        amountVnd: vnd(v.amount),
        status: "ACTIVE",
      });
    rows.sort(
      (a, b) =>
        ["payments", "deposits", "vouchers"].indexOf(a.section) -
          ["payments", "deposits", "vouchers"].indexOf(b.section) ||
        a.methodName.localeCompare(b.methodName) ||
        a.documentDate.localeCompare(b.documentDate) ||
        a.code.localeCompare(b.code),
    );
    const groups = new Map<
      string,
      z.infer<typeof CashierReportResponse>["groups"][number]
    >();
    for (const r of rows) {
      const key = `${r.section}:${r.methodId}`;
      const group = groups.get(key) ?? {
        section: r.section,
        methodId: r.methodId,
        methodName: r.methodName,
        amountVnd: 0,
        amountUsd: "0.00",
        totalVnd: 0,
        depositVnd: 0,
        paidVnd: 0,
        refundVnd: 0,
      };
      for (const key of [
        "amountVnd",
        "totalVnd",
        "depositVnd",
        "paidVnd",
        "refundVnd",
      ] as const)
        group[key] += r[key];
      const cents =
        BigInt(group.amountUsd.replace(".", "")) +
        BigInt(r.amountUsd.replace(".", ""));
      const abs = cents < 0n ? -cents : cents;
      group.amountUsd = `${cents < 0n ? "-" : ""}${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
      groups.set(key, group);
    }
    const total = (section: string) =>
      rows
        .filter((r) => r.section === section)
        .reduce((a, r) => a + r.amountVnd, 0);
    return {
      header,
      rows,
      groups: [...groups.values()],
      totals: {
        paymentsVnd: total("payments"),
        depositsVnd: total("deposits"),
        vouchersVnd: total("vouchers"),
        refundsVnd: rows.reduce((a, r) => a + r.refundVnd, 0),
        grandTotalVnd:
          total("payments") + total("deposits") - total("vouchers"),
      },
    };
  }

  private async rooms(
    tx: Tx,
    name: Exclude<ReportName, "cashier">,
    q: ReportQuery,
    header: ReportHeader,
    now: Date,
  ) {
    const { from, to } = header.period;
    const days = dates(from, to),
      window = hotelWindow(from, days.length);
    const companyId = "companyId" in q ? q.companyId : undefined;
    const needsNights = [
      "monthly-bookings-by-company",
      "front-desk-room-revenue",
      "daily-revenue",
      "occupancy",
    ].includes(name);
    const rooms = await tx.reservationRoom.findMany({
      where: {
        reservation:
          companyId && name === "company-debt"
            ? {
                OR: [
                  { companyId },
                  {
                    invoiceReservationIdRecords: {
                      some: { companyId, status: "PAID" },
                    },
                  },
                ],
              }
            : { companyId },
        OR: [
          { arrivalAt: { lt: window.end }, departureAt: { gte: window.start } },
          {
            checkedInAt: { lt: window.end },
            checkedOutAt: { gte: window.start },
          },
          // Only extend actual, unclosed stays, and never into a future period.
          ...(window.start <= now
            ? [{ checkedInAt: { lt: window.end }, checkedOutAt: null }]
            : []),
        ],
      },
      include: {
        ...roomInclude,
        roomNightReservationRoomIdRecords: needsNights
          ? roomInclude.roomNightReservationRoomIdRecords
          : false,
      },
      orderBy: [{ arrivalAt: "asc" }, { id: "asc" }],
    });
    for (const r of rooms) r.roomNightReservationRoomIdRecords ??= [];
    const valid = rooms.filter((r) => active(r.status));
    const nightly = valid
      .flatMap((r) =>
        nightAmounts(
          r.roomNightReservationRoomIdRecords,
          r.discountPercent,
          r.discountAmount,
        ).map((n) => ({
          r,
          date: r.roomNightReservationRoomIdRecords
            .find((x) => x.id === n.id)!
            .stayDate.toISOString()
            .slice(0, 10),
          amount: vnd(n.amountVnd),
        })),
      )
      .filter((n) => n.date >= from && n.date <= to);
    if (name === "monthly-bookings-by-company") {
      const rows = rooms.map((r) => ({
        ...base(r),
        companyId: r.reservation.companyId,
        kind: r.reservation.kind,
        roomNights: r.roomNightReservationRoomIdRecords.filter(
          (n) =>
            n.stayDate.toISOString().slice(0, 10) >= from &&
            n.stayDate.toISOString().slice(0, 10) <= to,
        ).length,
      }));
      rows.sort(
        (a, b) =>
          a.companyName.localeCompare(b.companyName) ||
          a.bookingCode.localeCompare(b.bookingCode),
      );
      return {
        header,
        rows,
        totals: {
          bookings: new Set(rows.map((r) => r.bookingCode)).size,
          rooms: rows.length,
          roomNights: rows.reduce((a, r) => a + r.roomNights, 0),
        },
      };
    }
    if (name === "front-desk-room-revenue" || name === "daily-revenue") {
      const rows = nightly
        .filter((n) => occupied(n.r, n.date, now))
        .map(({ r, date, amount }) =>
          name === "daily-revenue"
            ? {
                ...base(r),
                date,
                // Catalog name of the source; a booking without one is a walk-in.
                source:
                  r.reservation.market?.name ??
                  r.reservation.company?.name ??
                  WALK_IN,
                roomRevenueVnd: amount,
                totalVnd: amount,
              }
            : {
                ...base(r),
                date,
                customerType: r.reservation.customerType?.name ?? "",
                guests: r.adults + r.children,
                sellingRateVnd: amount,
                rackRateVnd: vnd(r.roomClass.rackRateVnd),
                rateRatio: r.roomClass.rackRateVnd
                  ? amount / vnd(r.roomClass.rackRateVnd)
                  : 0,
                note: r.reservation.note ?? "",
              },
        );
      rows.sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          ("source" in a && "source" in b
            ? a.source.localeCompare(b.source)
            : a.room.localeCompare(b.room)),
      );
      return {
        header,
        rows,
        totals: {
          roomNights: rows.length,
          roomRevenueVnd: rows.reduce(
            (a, r) =>
              a + ("roomRevenueVnd" in r ? r.roomRevenueVnd : r.sellingRateVnd),
            0,
          ),
        },
        ...(name === "daily-revenue"
          ? {
              sources: sourceTotals(
                rows.filter((r) => "source" in r) as SourceRow[],
              ),
            }
          : {}),
      };
    }
    if (name === "guests-in-house") {
      const rows = valid
        .filter((r) => days.some((d) => occupied(r, d, now)))
        .flatMap((r) =>
          r.reservationGuestReservationRoomIdRecords.map(({ guest: g }) => ({
            ...base(r),
            guestName: g.fullName,
            guestId: g.id,
            dob: g.dob?.toISOString().slice(0, 10) ?? null,
            nationality: g.nationalityIso3,
          })),
        )
        .filter((r) => {
          const filter = q as z.infer<typeof GuestsInHouseReportQuery>;
          return (
            (!filter.name ||
              r.guestName
                .toLocaleLowerCase("vi")
                .includes(filter.name.toLocaleLowerCase("vi"))) &&
            (!filter.room || r.room === filter.room) &&
            (!filter.dob || r.dob === filter.dob) &&
            (!filter.arrivalDate ||
              day(new Date(r.arrivalAt)) === filter.arrivalDate) &&
            (!filter.departureDate ||
              day(new Date(r.departureAt)) === filter.departureDate)
          );
        });
      return { header, rows, totals: { guests: rows.length } };
    }
    if (name === "room-status-daily" || name === "occupancy") {
      const inventory = await tx.room.findMany({ orderBy: { number: "asc" } });
      if (name === "room-status-daily") {
        const byRoom = new Map<string, Room[]>();
        for (const r of valid)
          if (r.roomId)
            byRoom.set(r.roomId, [...(byRoom.get(r.roomId) ?? []), r]);
        const rows = days.flatMap((date) =>
          inventory.map((room) => {
            const stays = byRoom.get(room.id) ?? [];
            const arrived = stays.filter(
              (r) => r.checkedInAt && day(r.checkedInAt) === date,
            );
            const staying = stays.filter((r) => occupied(r, date, now));
            const out = stays.filter(
              (r) => r.checkedOutAt && day(r.checkedOutAt) === date,
            );
            return {
              date,
              room: room.number,
              checkIn: arrived.length,
              checkOut: out.length,
              arrival: arrived.length,
              inHouse: staying.length,
              out: out.length,
              guestInHouse: staying.reduce(
                (a, r) => a + r.adults + r.children,
                0,
              ),
              guestArrival: arrived.reduce(
                (a, r) => a + r.adults + r.children,
                0,
              ),
              expectedArrival: stays.filter(
                (r) => !r.checkedInAt && day(r.arrivalAt) === date,
              ).length,
              expectedOut: stays.filter(
                (r) =>
                  !r.checkedOutAt &&
                  r.checkedInAt &&
                  day(r.departureAt) === date,
              ).length,
            };
          }),
        );
        const totals: Record<string, number> = {};
        for (const r of rows)
          for (const [k, v] of Object.entries(r))
            if (typeof v === "number") totals[k] = (totals[k] ?? 0) + v;
        return { header, rows, totals };
      }
      const sellable = new Set(
        inventory
          .filter(
            (r) =>
              !r.isVirtual &&
              !locked(r.hkStatus) &&
              !["9000", "9001"].includes(r.number),
          )
          .map((r) => r.id),
      );
      const groups = new Map<
        string,
        {
          period: string;
          occupiedRoomNights: number;
          sellableRoomNights: number;
          roomRevenueVnd: number;
        }
      >();
      const revenue = new Map<string, number>();
      for (const n of nightly)
        if (
          n.r.roomId &&
          sellable.has(n.r.roomId) &&
          occupied(n.r, n.date, now)
        )
          revenue.set(n.date, (revenue.get(n.date) ?? 0) + n.amount);
      for (const date of days) {
        const key =
          "groupBy" in q && q.groupBy === "month" ? date.slice(0, 7) : date;
        const g = groups.get(key) ?? {
          period: key,
          occupiedRoomNights: 0,
          sellableRoomNights: 0,
          roomRevenueVnd: 0,
        };
        g.occupiedRoomNights += new Set(
          valid
            .filter(
              (r) =>
                r.roomId && sellable.has(r.roomId) && occupied(r, date, now),
            )
            .map((r) => r.roomId),
        ).size;
        g.sellableRoomNights += sellable.size;
        g.roomRevenueVnd += revenue.get(date) ?? 0;
        groups.set(key, g);
      }
      const metrics = (g: {
        occupiedRoomNights: number;
        sellableRoomNights: number;
        roomRevenueVnd: number;
      }) => ({
        ...g,
        occupancy: g.sellableRoomNights
          ? g.occupiedRoomNights / g.sellableRoomNights
          : 0,
        adrVnd: g.occupiedRoomNights
          ? vnd(BigInt(g.roomRevenueVnd) / BigInt(g.occupiedRoomNights))
          : 0,
        revparVnd: g.sellableRoomNights
          ? vnd(BigInt(g.roomRevenueVnd) / BigInt(g.sellableRoomNights))
          : 0,
      });
      const rows = [...groups.values()].map((g) => ({
        period: g.period,
        ...metrics(g),
      }));
      return {
        header,
        rows,
        totals: metrics(
          rows.reduce(
            (a, r) => ({
              occupiedRoomNights: a.occupiedRoomNights + r.occupiedRoomNights,
              sellableRoomNights: a.sellableRoomNights + r.sellableRoomNights,
              roomRevenueVnd: a.roomRevenueVnd + r.roomRevenueVnd,
            }),
            { occupiedRoomNights: 0, sellableRoomNights: 0, roomRevenueVnd: 0 },
          ),
        ),
      };
    }
    const ids = [...new Set(rooms.map((r) => r.reservationId))];
    const data = await loadBalances(tx, ids);
    // Partition preloaded rows once; balance() then only scans each booking's own children.
    const headers = new Map(data.headers.map((h) => [h.id, h]));
    const partitions = new Map(
      ids.map((id) => [
        id,
        {
          headers: headers.has(id) ? [headers.get(id)!] : [],
          allRooms: [] as typeof data.allRooms,
          deposits: [] as typeof data.deposits,
          invoices: [] as typeof data.invoices,
          transfers: [] as typeof data.transfers,
        },
      ]),
    );
    for (const r of data.allRooms)
      partitions.get(r.reservationId)?.allRooms.push(r);
    for (const r of data.deposits)
      partitions.get(r.reservationId)?.deposits.push(r);
    for (const r of data.invoices)
      partitions.get(r.reservationId)?.invoices.push(r);
    for (const r of data.transfers) {
      partitions.get(r.toReservationId)?.transfers.push(r);
      if (r.toReservationId !== r.fromReservationRoom.reservationId)
        partitions.get(r.fromReservationRoom.reservationId)?.transfers.push(r);
    }
    const folios = new Map(
      await Promise.all(
        ids.map(
          async (id) =>
            [id, await balance(tx, id, undefined, partitions.get(id))] as const,
        ),
      ),
    );
    if (name === "stay-list") {
      const rows = rooms.map((r) => ({
        ...base(r),
        guests: r.adults + r.children,
        ...folios
          .get(r.reservationId)!
          .rooms.find((x) => x.reservationRoomId === r.id)!,
      }));
      return {
        header,
        rows,
        totals: {
          rooms: rows.length,
          remainingVnd: rows.reduce((a, r) => a + r.remainingVnd, 0),
        },
      };
    }
    const methods = await tx.paymentMethod.findMany({
      where: { isDebt: true },
      select: { id: true },
    });
    const debtMethods = new Set(methods.map((m) => m.id));
    const byId = new Map(rooms.map((r) => [r.reservationId, r.reservation]));
    const companies = new Map(
      (
        await tx.company.findMany({
          where: {
            id: {
              in: [
                ...new Set(
                  data.invoices.flatMap((i) =>
                    i.companyId ? [i.companyId] : [],
                  ),
                ),
              ],
            },
          },
        })
      ).map((c) => [c.id, c.name]),
    );
    const debtRows = new Map<
      string,
      z.infer<typeof CompanyDebtReportResponse>["rows"][number]
    >();
    for (const id of ids) {
      const r = byId.get(id)!;
      const add = (
        target: string | null,
        name: string,
        remaining: number,
        paidDebt: number,
      ) => {
        if ((companyId && target !== companyId) || remaining + paidDebt <= 0)
          return;
        const key = `${id}:${target ?? ""}`;
        const row = debtRows.get(key) ?? {
          companyId: target,
          companyName: name,
          bookingCode: r.code,
          remainingVnd: 0,
          debtPaymentsVnd: 0,
          debtVnd: 0,
          confirmation: "[cần xác nhận]",
        };
        row.remainingVnd += remaining;
        row.debtPaymentsVnd += paidDebt;
        row.debtVnd += remaining + paidDebt;
        debtRows.set(key, row);
      };
      if (r.companyPaysRoom || debtMethods.has(r.paymentMethodId))
        add(
          r.companyId,
          r.company?.name ?? "Chưa xác định",
          Math.max(0, folios.get(id)!.remainingVnd),
          0,
        );
      for (const i of partitions.get(id)!.invoices) {
        const debtPayments = sum(
          i.invoicePaymentInvoiceIdRecords
            .filter((p) => debtMethods.has(p.paymentMethodId))
            .map((p) => p.amountVnd),
        );
        add(
          i.companyId,
          i.companyId ? (companies.get(i.companyId) ?? "") : "Chưa xác định",
          0,
          vnd(debtPayments),
        );
      }
    }
    const rows = [...debtRows.values()].sort(
      (a, b) =>
        a.companyName.localeCompare(b.companyName) ||
        a.bookingCode.localeCompare(b.bookingCode),
    );
    return {
      header,
      rows,
      totals: { debtVnd: rows.reduce((a, r) => a + r.debtVnd, 0) },
    };
  }
}
