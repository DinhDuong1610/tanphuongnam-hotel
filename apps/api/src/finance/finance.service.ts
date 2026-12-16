import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  CreateDeposit,
  RefundDeposit,
  DepositSearchQuery,
  CreateInvoice,
  Invoice,
  InvoiceSearchQuery,
  CreatePaymentTransfer,
  CreatePaymentVoucher,
  UpdatePaymentVoucher,
  PaymentVoucher,
  PaymentVoucherSearchQuery,
} from "@tpn/contracts";
import { PrismaService } from "../prisma.module";
import { CodeSequenceService } from "../code-sequence.service";
import { BusinessRuleException } from "../common/errors";
import {
  serializeDateTime,
  serializeUsd,
  serializeVnd,
} from "../common/serialize";
import { dayStart, DAY } from "../reservations/reservation.helpers";
import {
  actorNames,
  transferInclude,
  voucherInclude,
  availableDeposit,
  balance,
  cents,
  depositInclude,
  depositJson,
  invoiceInclude,
  invoiceCredit,
  loadBalances,
  lockParents,
  moneyVnd,
  refundData,
  sum,
  transferJson,
  type Tx,
} from "./finance.helpers";

function range(from?: string, to?: string) {
  if (from && to && from > to)
    throw new BusinessRuleException("Khoảng ngày không hợp lệ.");
  return {
    ...(from && { gte: dayStart(from) }),
    ...(to && { lt: new Date(dayStart(to).getTime() + DAY) }),
  };
}
const contains = (value?: string) =>
  value ? { contains: value, mode: "insensitive" as const } : undefined;
const pagination = (q: { page: number; pageSize: number }) => ({
  skip: (q.page - 1) * q.pageSize,
  take: q.pageSize,
});
function fail(message: string): never {
  throw new BusinessRuleException(message);
}
type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;
function invoiceJson(row: InvoiceRow) {
  const lines = row.invoiceLineInvoiceIdRecords.map((l) => ({
    ...l,
    amountVnd: serializeVnd(l.amountVnd),
  }));
  const payments = row.invoicePaymentInvoiceIdRecords.map((p) => ({
    ...p,
    amount: serializeVnd(p.amount),
    amountUsd: serializeUsd(p.amountUsd),
    exchangeRate: serializeVnd(p.exchangeRate),
    amountVnd: serializeVnd(p.amountVnd),
  }));
  const deposits = row.invoiceDepositInvoiceIdRecords.map((d) => ({
    ...d,
    appliedVnd: serializeVnd(d.appliedVnd),
  }));
  const total =
    sum(row.invoiceLineInvoiceIdRecords.map((l) => l.amountVnd)) -
    sum(row.invoiceDepositInvoiceIdRecords.map((d) => d.appliedVnd));
  const paid = sum(row.invoicePaymentInvoiceIdRecords.map((p) => p.amountVnd));
  return Invoice.parse({
    ...row,
    ...actorNames(row),
    cashierName: row.cashier.fullName,
    createdAt: serializeDateTime(row.createdAt),
    paidAt: serializeDateTime(row.paidAt),
    cancelledAt: row.cancelledAt && serializeDateTime(row.cancelledAt),
    lines,
    payments,
    deposits,
    totalVnd: serializeVnd(total),
    paidVnd: serializeVnd(paid),
    remainingVnd: serializeVnd(-invoiceCredit(row) - row.creditAppliedVnd),
    creditAppliedVnd: serializeVnd(row.creditAppliedVnd),
  });
}
function voucherJson(
  row: Prisma.PaymentVoucherGetPayload<{ include: typeof voucherInclude }>,
) {
  return PaymentVoucher.parse({
    ...row,
    ...actorNames(row),
    deletedByName: row.deletedByUser?.fullName ?? null,
    amount: serializeVnd(row.amount),
    accountingDate: row.accountingDate.toISOString().slice(0, 10),
    createdAt: serializeDateTime(row.createdAt),
    deletedAt: row.deletedAt && serializeDateTime(row.deletedAt),
    cancelledAt: row.cancelledAt && serializeDateTime(row.cancelledAt),
  });
}
@Injectable()
export class FinanceService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(CodeSequenceService) private readonly codes: CodeSequenceService,
  ) {}
  /** Retain immutable financial lines, but retire obsolete, derived pricing snapshots. */
  async retirePortalNights(tx: Tx, stayId: string, dates: Date[]) {
    const obsolete = await tx.roomNight.findMany({
      where: { reservationRoomId: stayId, stayDate: { notIn: dates } },
      select: { id: true },
    });
    const ids = obsolete.map((n) => n.id);
    if (!ids.length) return;
    if (
      await tx.invoiceLine.count({
        where: {
          roomNightId: { in: ids },
          OR: [
            { legacyCode: null },
            { NOT: { legacyCode: { startsWith: "KBTT:" } } },
          ],
        },
      })
    )
      throw new ConflictException("Night has a manual financial allocation");
    await tx.invoiceLine.updateMany({
      where: { roomNightId: { in: ids } },
      data: { amountVnd: 0, roomNightId: null },
    });
    await tx.roomNight.deleteMany({ where: { id: { in: ids } } });
  }
  /** Portal-owned settlement, inside the stay transaction. Uses the normal folio/payment model. */
  async settlePortal(
    tx: Tx,
    stay: { id: string; reservationId: string },
    paidAt: Date | null,
    user: string,
    method: string,
  ) {
    await lockParents(tx, [stay.reservationId]);
    const legacyCode = `KBTT:${stay.id}`;
    const existing = await tx.invoice.findUnique({ where: { legacyCode } });
    if (!paidAt) {
      if (existing?.status === "PAID")
        await tx.invoice.update({
          where: { id: existing.id },
          data: {
            status: "CANCELLED",
            cancelledAt: new Date(),
            cancelledBy: user,
            cancelReason: "KBTT departure removed",
          },
        });
      return;
    }
    await this.method(tx, method);
    const nights = await tx.roomNight.findMany({
      where: { reservationRoomId: stay.id },
      orderBy: { stayDate: "asc" },
    });
    const amount = sum(nights.map((n) => n.priceVnd));
    const invoice = existing
      ? await tx.invoice.update({
          where: { id: existing.id },
          data: {
            status: "PAID",
            paidAt,
            cancelledAt: null,
            cancelledBy: null,
            cancelReason: null,
          },
        })
      : await tx.invoice.create({
          data: {
            legacyCode,
            code: await this.codes.next("P", tx),
            reservationId: stay.reservationId,
            cashierId: user,
            createdBy: user,
            paidAt,
          },
        });
    for (const night of nights) {
      const key = `KBTT:${night.id}`;
      await tx.invoiceLine.upsert({
        where: { legacyCode: key },
        create: {
          legacyCode: key,
          invoiceId: invoice.id,
          reservationRoomId: stay.id,
          roomNightId: night.id,
          description: "KBTT",
          amountVnd: night.priceVnd,
          createdBy: user,
        },
        update: { amountVnd: night.priceVnd },
      });
    }
    const payment = {
      amount,
      amountVnd: moneyVnd({
        currencyCode: "VND",
        amount,
        amountUsd: "0.00",
        exchangeRate: 1n,
      }),
    };
    await tx.invoicePayment.upsert({
      where: { legacyCode },
      create: {
        legacyCode,
        note: "KBTT",
        invoiceId: invoice.id,
        paymentMethodId: method,
        currencyCode: "VND",
        createdBy: user,
        ...payment,
      },
      update: payment,
    });
    const folio = await balance(tx, stay.reservationId);
    if (folio.remainingVnd !== 0)
      throw new ConflictException("KBTT folio is not settled");
  }
  folio(id: string, rid?: string) {
    return this.db.$transaction((tx) => balance(tx, id, rid), {
      isolationLevel: "RepeatableRead",
    });
  }
  private async method(tx: Tx, id: string) {
    if (!(await tx.paymentMethod.findUnique({ where: { id } })))
      fail("Phương thức thanh toán không tồn tại.");
  }
  private async credit(tx: Tx, id: string) {
    const row = await tx.deposit.findUnique({
      where: { id },
      include: depositInclude,
    });
    if (!row) throw new NotFoundException();
    return row;
  }
  async createDeposit(input: CreateDeposit, user: string) {
    const code = await this.codes.next("C");
    return this.db.$transaction(async (tx) => {
      await lockParents(tx, [input.reservationId]);
      await this.method(tx, input.paymentMethodId);
      if (
        input.reservationRoomId &&
        !(await tx.reservationRoom.findFirst({
          where: {
            id: input.reservationRoomId,
            reservationId: input.reservationId,
            status: { notIn: ["CANCELLED", "NO_SHOW"] },
          },
        }))
      )
        fail("Phòng không thuộc đặt phòng hoặc đã hủy.");
      const row = await tx.deposit.create({
        data: {
          ...input,
          code,
          amount: BigInt(input.amount),
          exchangeRate: BigInt(input.exchangeRate),
          cashierId: user,
          createdBy: user,
        },
        include: depositInclude,
      });
      return depositJson(row);
    });
  }
  async refund(id: string, input: RefundDeposit, user: string) {
    return this.db.$transaction(async (tx) => {
      const initial = await this.credit(tx, id);
      await lockParents(tx, [initial.reservationId]);
      const row = await this.credit(tx, id);
      const amount =
        row.currencyCode === "USD"
          ? cents(input.amountUsd)
          : BigInt(input.amount);
      if (
        amount <= 0n ||
        (row.currencyCode === "USD"
          ? input.amount !== 0
          : cents(input.amountUsd) !== 0n)
      )
        fail("Số tiền hoàn không hợp lệ.");
      const data = refundData(row, amount);
      const updated = { ...row, ...data };
      const nativeRemaining =
        row.currencyCode === "USD"
          ? cents(row.amountUsd.toString()) -
            cents(updated.refundAmountUsd.toString())
          : row.amount - updated.refundAmount;
      if (
        row.status === "CANCELLED" ||
        nativeRemaining < 0n ||
        availableDeposit(updated) < 0n
      )
        fail("Không đủ cọc để hoàn.");
      return depositJson(
        await tx.deposit.update({
          where: { id },
          data: {
            ...data,
            refundedAt: input.refundedAt
              ? new Date(input.refundedAt)
              : new Date(),
            refundedBy: user,
            status:
              nativeRemaining === 0n
                ? "REFUNDED"
                : availableDeposit(updated) === 0n
                  ? "APPLIED"
                  : "ACTIVE",
          },
          include: depositInclude,
        }),
      );
    });
  }
  async cancelDeposit(id: string, reason: string, user: string) {
    return this.db.$transaction(async (tx) => {
      const initial = await this.credit(tx, id);
      await lockParents(tx, [initial.reservationId]);
      const row = await this.credit(tx, id);
      if (row.status === "CANCELLED") throw new ConflictException();
      if (row.invoiceDepositDepositIdRecords.length)
        fail("Hủy hóa đơn sử dụng cọc trước.");
      return depositJson(
        await tx.deposit.update({
          where: { id },
          data: {
            status: "CANCELLED",
            cancelReason: reason,
            cancelledAt: new Date(),
            cancelledBy: user,
          },
          include: depositInclude,
        }),
      );
    });
  }
  deposits(q: DepositSearchQuery) {
    return this.db.$transaction(
      async (tx) => {
        const where: Prisma.DepositWhereInput = {
          code: contains(q.code),
          reservationId: q.reservationId,
          reservation: { code: contains(q.reservationCode) },
          status:
            q.status ??
            (q.cancelled === undefined
              ? undefined
              : q.cancelled
                ? "CANCELLED"
                : { not: "CANCELLED" }),
          createdAt: range(q.createdFrom, q.createdTo),
          receivedAt: range(q.receivedFrom, q.receivedTo),
          ...(q.invoiceCode && {
            invoiceDepositDepositIdRecords: {
              some: { invoice: { code: contains(q.invoiceCode) } },
            },
          }),
        };
        const rows = await tx.deposit.findMany({
          where,
          include: depositInclude,
          ...pagination(q),
          orderBy: [{ receivedAt: "desc" }, { id: "asc" }],
        });
        return {
          page: q.page,
          pageSize: q.pageSize,
          items: rows.map(depositJson),
          total: await tx.deposit.count({ where }),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async invoice(input: CreateInvoice, user: string) {
    const code = await this.codes.next("P");
    return this.db.$transaction(
      async (tx) => {
        await lockParents(tx, [input.reservationId]);
        const header = await tx.reservation.findUniqueOrThrow({
          where: { id: input.reservationId },
        });
        if (
          input.companyId &&
          !(await tx.company.findUnique({ where: { id: input.companyId } }))
        )
          fail("Công ty không tồn tại.");
        const balances = await loadBalances(tx, [input.reservationId]);
        const folio = await balance(
          tx,
          input.reservationId,
          undefined,
          balances,
        );
        const netCredit = sum(balances.invoices.map(invoiceCredit));
        const availableCredit = netCredit > 0n ? netCredit : 0n;
        const ids = new Set<string>();
        for (const selection of input.lines) {
          const room = folio.rooms.find(
            (r) => r.reservationRoomId === selection.reservationRoomId,
          );
          if (!room) fail("Phòng không thuộc đặt phòng.");
          const nights = folio.lines.filter(
            (l) => l.reservationRoomId === selection.reservationRoomId,
          );
          if (
            !selection.roomNightIds &&
            nights.length &&
            nights.every((n) => n.invoiced)
          )
            throw new ConflictException();
          for (const id of selection.roomNightIds ??
            nights.filter((n) => !n.invoiced).map((n) => n.roomNightId)) {
            if (ids.has(id)) fail("Đêm bị chọn hai lần.");
            const night = nights.find((n) => n.roomNightId === id);
            if (!night) fail("Đêm không thuộc phòng.");
            if (night.invoiced) throw new ConflictException();
            ids.add(id);
          }
        }
        if (input.wholeGroup)
          for (const l of folio.lines.filter((l) => !l.invoiced))
            ids.add(l.roomNightId);
        const selected = folio.lines.filter((l) => ids.has(l.roomNightId));
        const invalid = await tx.reservationRoom.count({
          where: {
            id: { in: selected.map((l) => l.reservationRoomId) },
            status: { in: ["CANCELLED", "NO_SHOW"] },
          },
        });
        if (invalid) fail("Không lập hóa đơn phòng đã hủy.");
        const lines: Prisma.InvoiceLineUncheckedCreateWithoutInvoiceInput[] =
          [];
        // Transfers reduce the source's unbilled nights, preserving previous allocations.
        for (const room of folio.rooms) {
          const nights = folio.lines.filter(
            (l) => l.reservationRoomId === room.reservationRoomId,
          );
          const previous = await tx.invoiceLine.findMany({
            where: {
              reservationRoomId: room.reservationRoomId,
              paymentTransferId: null,
              invoice: { reservationId: input.reservationId, status: "PAID" },
            },
          });
          const discountAlreadyTransferred = sum(
            previous.map(
              (l) =>
                BigInt(
                  nights.find((n) => n.roomNightId === l.roomNightId)
                    ?.amountVnd ?? Number(l.amountVnd),
                ) - l.amountVnd,
            ),
          );
          const requestedOffset =
            BigInt(room.transfersOutVnd) - discountAlreadyTransferred;
          const unbilled = nights.filter((l) => !l.invoiced);
          const gross = sum(unbilled.map((l) => BigInt(l.amountVnd)));
          const offset = requestedOffset > gross ? gross : requestedOffset;
          if (offset < 0n)
            fail("Hủy chuyển thanh toán hoặc hóa đơn trước khi lập lại.");
          let accum = 0n,
            allocated = 0n;
          for (const n of unbilled) {
            accum += BigInt(n.amountVnd);
            const upto = gross ? (accum * offset) / gross : 0n;
            const transferPart = upto - allocated;
            allocated = upto;
            if (ids.has(n.roomNightId))
              lines.push({
                reservationRoomId: n.reservationRoomId,
                roomNightId: n.roomNightId,
                description: `Room night ${n.stayDate}`,
                amountVnd: BigInt(n.amountVnd) - transferPart,
                createdBy: user,
              });
          }
        }
        const transferIds = new Set(input.transferIds);
        if (transferIds.size !== input.transferIds.length)
          fail("Khoản chuyển bị lặp.");
        if (input.wholeGroup)
          for (const t of folio.transfers.filter(
            (t) =>
              t.toReservationId === input.reservationId &&
              t.status === "ACTIVE",
          )) {
            if (
              !(await tx.invoiceLine.count({
                where: { paymentTransferId: t.id, invoice: { status: "PAID" } },
              }))
            )
              transferIds.add(t.id);
          }
        for (const id of transferIds) {
          const t = folio.transfers.find(
            (t) =>
              t.id === id &&
              t.toReservationId === input.reservationId &&
              t.status === "ACTIVE",
          );
          if (!t) fail("Khoản chuyển không hợp lệ.");
          if (
            await tx.invoiceLine.count({
              where: { paymentTransferId: id, invoice: { status: "PAID" } },
            })
          )
            throw new ConflictException();
          lines.push({
            paymentTransferId: id,
            reservationRoomId: t.fromReservationRoomId,
            description: "Transferred payable",
            amountVnd: BigInt(t.amountVnd),
            createdBy: user,
          });
        }
        if (!lines.length)
          fail("Không có đêm hoặc khoản chuyển cần thanh toán.");
        const depositIds = new Set<string>();
        for (const d of input.deposits) {
          if (depositIds.has(d.depositId)) fail("Cọc bị lặp.");
          depositIds.add(d.depositId);
          const credit = await this.credit(tx, d.depositId);
          if (
            credit.reservationId !== input.reservationId ||
            availableDeposit(credit) < BigInt(d.appliedVnd) ||
            credit.status === "CANCELLED"
          )
            fail("Cọc không đủ hoặc không thuộc đặt phòng.");
          if (
            credit.reservationRoomId &&
            !selected.some(
              (l) => l.reservationRoomId === credit.reservationRoomId,
            )
          )
            fail("Cọc phòng chỉ áp dụng cho phòng đó.");
        }
        const total =
          sum(lines.map((l) => BigInt(l.amountVnd))) -
          sum(input.deposits.map((d) => BigInt(d.appliedVnd)));
        if (total < 0n || total !== BigInt(input.totalVnd))
          fail("Tổng hóa đơn phải bằng tiền dòng trừ cọc, sai lệch 0 đồng.");
        const payments = [];
        for (const p of input.payments) {
          await this.method(tx, p.paymentMethodId);
          payments.push({
            ...p,
            amount: BigInt(p.amount),
            exchangeRate: BigInt(p.exchangeRate),
            amountVnd: moneyVnd(p),
            createdBy: user,
          });
        }
        const paid = sum(payments.map((p) => p.amountVnd));
        if (paid + availableCredit < total)
          fail("Thanh toán chưa đủ tổng hóa đơn.");
        const creditAppliedVnd = paid < total ? total - paid : 0n;
        const row = await tx.invoice.create({
          data: {
            code,
            creditAppliedVnd,
            reservationId: input.reservationId,
            receiptType: input.receiptType,
            customerName: input.customerName,
            companyId: input.companyId ?? header.companyId,
            taxCode: input.taxCode,
            address: input.address,
            printFlags: input.printFlags,
            cashierId: user,
            createdBy: user,
            invoiceLineInvoiceIdRecords: { create: lines },
            invoicePaymentInvoiceIdRecords: { create: payments },
            invoiceDepositInvoiceIdRecords: {
              create: input.deposits.map((d) => ({
                ...d,
                appliedVnd: BigInt(d.appliedVnd),
                createdBy: user,
              })),
            },
          },
          include: invoiceInclude,
        });
        for (const id of depositIds) {
          const d = await this.credit(tx, id);
          await tx.deposit.update({
            where: { id },
            data: { status: availableDeposit(d) === 0n ? "APPLIED" : "ACTIVE" },
          });
        }
        return invoiceJson(row);
      },
      { timeout: 30000 },
    );
  }
  async cancelInvoice(id: string, reason: string, user: string) {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.invoice.findUnique({ where: { id } });
      if (!initial) throw new NotFoundException();
      await lockParents(tx, [initial.reservationId]);
      const row = await tx.invoice.findUniqueOrThrow({
        where: { id },
        include: invoiceInclude,
      });
      if (row.status !== "PAID") throw new ConflictException();
      const result = await tx.invoice.update({
        where: { id },
        data: {
          status: "CANCELLED",
          cancelReason: reason,
          cancelledAt: new Date(),
          cancelledBy: user,
        },
        include: invoiceInclude,
      });
      for (const d of row.invoiceDepositInvoiceIdRecords) {
        const credit = await this.credit(tx, d.depositId);
        await tx.deposit.update({
          where: { id: d.depositId },
          data: {
            status: availableDeposit(credit) > 0n ? "ACTIVE" : "REFUNDED",
          },
        });
      }
      return invoiceJson(result);
    });
  }
  invoices(q: InvoiceSearchQuery) {
    return this.db.$transaction(
      async (tx) => {
        const room: Prisma.ReservationRoomWhereInput = {
          roomId: q.roomId,
          arrivalAt: range(q.arrivalFrom, q.arrivalTo),
          departureAt: range(q.departureFrom, q.departureTo),
          ...(q.guestName && {
            reservationGuestReservationRoomIdRecords: {
              some: { guest: { fullName: contains(q.guestName) } },
            },
          }),
        };
        const where: Prisma.InvoiceWhereInput = {
          code: contains(q.code),
          reservationId: q.reservationId,
          companyId: q.companyId,
          status: q.status,
          createdBy: q.createdBy,
          createdAt: range(q.createdFrom, q.createdTo),
          paidAt: range(q.paidFrom, q.paidTo),
          reservation: {
            code: contains(q.reservationCode),
            groupName: contains(q.groupName),
          },
          invoiceLineInvoiceIdRecords: { some: { reservationRoom: room } },
          ...(q.paymentMethodId && {
            invoicePaymentInvoiceIdRecords: {
              some: { paymentMethodId: q.paymentMethodId },
            },
          }),
        };
        const rows = await tx.invoice.findMany({
          where,
          include: invoiceInclude,
          ...pagination(q),
          orderBy: [{ paidAt: "desc" }, { id: "asc" }],
        });
        return {
          page: q.page,
          pageSize: q.pageSize,
          items: rows.map(invoiceJson),
          total: await tx.invoice.count({ where }),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async invoiceById(id: string) {
    const row = await this.db.invoice.findUnique({
      where: { id },
      include: invoiceInclude,
    });
    if (!row) throw new NotFoundException();
    return invoiceJson(row);
  }
  async transfer(input: CreatePaymentTransfer, user: string) {
    return this.db.$transaction(async (tx) => {
      const room = await tx.reservationRoom.findUnique({
        where: { id: input.fromReservationRoomId },
      });
      if (!room) throw new NotFoundException();
      if (room.reservationId === input.toReservationId)
        fail("Chọn đặt phòng nhận khác.");
      await lockParents(tx, [room.reservationId, input.toReservationId]);
      const current = await tx.reservationRoom.findUniqueOrThrow({
        where: { id: room.id },
      });
      const folio = await balance(tx, room.reservationId, room.id);
      const unbilledGross = sum(
        folio.lines.filter((n) => !n.invoiced).map((n) => BigInt(n.amountVnd)),
      );
      const previous = await tx.invoiceLine.findMany({
        where: {
          reservationRoomId: room.id,
          paymentTransferId: null,
          invoice: { reservationId: room.reservationId, status: "PAID" },
        },
      });
      const allocated = sum(
        previous.map(
          (l) =>
            BigInt(
              folio.lines.find((n) => n.roomNightId === l.roomNightId)
                ?.amountVnd ?? Number(l.amountVnd),
            ) - l.amountVnd,
        ),
      );
      const outstandingOffset = BigInt(folio.transfersOutVnd) - allocated;
      if (
        BigInt(input.amountVnd) >
        unbilledGross - (outstandingOffset > 0n ? outstandingOffset : 0n)
      )
        fail("Transfer exceeds unbilled room nights.");

      if (
        BigInt(input.amountVnd) > BigInt(folio.remainingVnd) ||
        ["CANCELLED", "NO_SHOW"].includes(current.status)
      )
        fail("Khoản chuyển vượt số phải trả.");
      if (
        !(await tx.reservationRoom.count({
          where: {
            reservationId: input.toReservationId,
            status: { notIn: ["CANCELLED", "NO_SHOW"] },
          },
        }))
      )
        fail("Đặt phòng nhận không còn phòng hợp lệ.");
      return transferJson(
        await tx.paymentTransfer.create({
          include: transferInclude,
          data: {
            ...input,
            amountVnd: BigInt(input.amountVnd),
            createdBy: user,
          },
        }),
      );
    });
  }
  async cancelTransfer(id: string, reason: string, user: string) {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.paymentTransfer.findUnique({
        where: { id },
        include: { fromReservationRoom: true },
      });
      if (!initial) throw new NotFoundException();
      await lockParents(tx, [
        initial.fromReservationRoom.reservationId,
        initial.toReservationId,
      ]);
      const row = await tx.paymentTransfer.findUniqueOrThrow({ where: { id } });
      if (row.status !== "ACTIVE") throw new ConflictException();
      if (
        await tx.invoiceLine.count({
          where: {
            invoice: { status: "PAID" },
            OR: [
              { paymentTransferId: id },
              {
                reservationRoomId: row.fromReservationRoomId,
                invoice: {
                  reservationId: initial.fromReservationRoom.reservationId,
                },
              },
            ],
          },
        })
      )
        fail("Hủy hóa đơn liên quan trước khi hủy chuyển thanh toán.");
      return transferJson(
        await tx.paymentTransfer.update({
          include: transferInclude,
          where: { id },
          data: {
            status: "CANCELLED",
            cancelReason: reason,
            cancelledAt: new Date(),
            cancelledBy: user,
          },
        }),
      );
    });
  }
  private async voucherCatalog(tx: Tx, method: string, reason: string) {
    await this.method(tx, method);
    if (!(await tx.voucherReason.findUnique({ where: { id: reason } })))
      fail("Lý do chi không thuộc danh mục.");
  }
  async createVoucher(input: CreatePaymentVoucher, user: string) {
    const code = await this.codes.next("PC");
    return this.db.$transaction(async (tx) => {
      await this.voucherCatalog(tx, input.paymentMethodId, input.reasonId);
      return voucherJson(
        await tx.paymentVoucher.create({
          include: voucherInclude,
          data: {
            ...input,
            code,
            amount: BigInt(input.amount),
            accountingDate: new Date(`${input.accountingDate}T00:00:00Z`),
            createdBy: user,
          },
        }),
      );
    });
  }
  async updateVoucher(id: string, input: UpdatePaymentVoucher) {
    return this.db.$transaction(async (tx) => {
      await this.lockVoucher(tx, id);
      const row = await tx.paymentVoucher.findUniqueOrThrow({ where: { id } });
      if (row.deletedAt || row.cancelledAt) fail("Phiếu đã hủy/xóa.");
      await this.voucherCatalog(
        tx,
        input.paymentMethodId ?? row.paymentMethodId,
        input.reasonId ?? row.reasonId,
      );
      return voucherJson(
        await tx.paymentVoucher.update({
          include: voucherInclude,
          where: { id },
          data: {
            ...input,
            amount:
              input.amount === undefined ? undefined : BigInt(input.amount),
            accountingDate: input.accountingDate
              ? new Date(`${input.accountingDate}T00:00:00Z`)
              : undefined,
          },
        }),
      );
    });
  }
  private async lockVoucher(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM payment_voucher WHERE id=${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException();
  }
  async removeVoucher(
    id: string,
    reason: string,
    user: string,
    cancel = false,
  ) {
    return this.db.$transaction(async (tx) => {
      await this.lockVoucher(tx, id);
      const row = await tx.paymentVoucher.findUniqueOrThrow({ where: { id } });
      if (row.deletedAt || row.cancelledAt) throw new ConflictException();
      return voucherJson(
        await tx.paymentVoucher.update({
          include: voucherInclude,
          where: { id },
          data: {
            cancelReason: reason,
            ...(cancel
              ? { cancelledAt: new Date(), cancelledBy: user }
              : { deletedAt: new Date(), deletedBy: user }),
          },
        }),
      );
    });
  }
  vouchers(q: PaymentVoucherSearchQuery) {
    return this.db.$transaction(
      async (tx) => {
        const where: Prisma.PaymentVoucherWhereInput = {
          code: contains(q.code),
          createdAt: range(q.createdFrom, q.createdTo),
          accountingDate: {
            ...(q.accountingFrom && {
              gte: new Date(`${q.accountingFrom}T00:00:00Z`),
            }),
            ...(q.accountingTo && {
              lte: new Date(`${q.accountingTo}T00:00:00Z`),
            }),
          },
          reasonId: q.reasonId,
          deletedAt: q.deleted ? { not: null } : null,
        };
        range(q.accountingFrom, q.accountingTo);
        const rows = await tx.paymentVoucher.findMany({
          include: voucherInclude,
          where,
          ...pagination(q),
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        });
        return {
          page: q.page,
          pageSize: q.pageSize,
          items: rows.map(voucherJson),
          total: await tx.paymentVoucher.count({ where }),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async voucher(id: string) {
    const row = await this.db.paymentVoucher.findUnique({
      include: voucherInclude,
      where: { id },
    });
    if (!row) throw new NotFoundException();
    return voucherJson(row);
  }
  debts(companyId?: string) {
    return this.db.$transaction(
      async (tx) => {
        const totals = new Map<
          string,
          {
            companyId: string | null;
            companyName: string | null;
            amount: bigint;
          }
        >();
        const add = (
          id: string | null,
          name: string | null,
          amount: bigint,
        ) => {
          if (amount <= 0n) return;
          const item = totals.get(id ?? "") ?? {
            companyId: id,
            companyName: name,
            amount: 0n,
          };
          item.amount += amount;
          totals.set(id ?? "", item);
        };
        const headers = await tx.reservation.findMany({
          where: {
            companyId,
            OR: [
              { companyPaysRoom: true },
              { paymentMethod: { isDebt: true } },
            ],
          },
          include: { company: true },
        });
        for (const h of headers)
          add(
            h.companyId,
            h.company?.name ?? null,
            BigInt((await balance(tx, h.id)).remainingVnd),
          );
        // Invoiced debt belongs to the bill's company, which can differ from the booking.
        const payments = await tx.invoicePayment.findMany({
          where: {
            paymentMethod: { isDebt: true },
            invoice: { status: "PAID", companyId },
          },
          include: { invoice: { include: { company: true } } },
        });
        for (const p of payments)
          add(
            p.invoice.companyId,
            p.invoice.company?.name ?? null,
            p.amountVnd,
          );
        return {
          items: [...totals.values()].map(({ amount, ...item }) => ({
            ...item,
            amountVnd: serializeVnd(amount),
          })),
        };
      },
      { isolationLevel: "RepeatableRead", timeout: 30000 },
    );
  }
}
