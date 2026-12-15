import { NotFoundException } from "@nestjs/common";
import { Prisma, type Deposit as DepositRow } from "@prisma/client";
import { Deposit, Folio, PaymentTransfer } from "@tpn/contracts";
import {
  serializeDateTime,
  serializeUsd,
  serializeVnd,
} from "../common/serialize";
import { discountedTotal } from "../reservations/reservation.helpers";

export type Tx = Prisma.TransactionClient;
export const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);
export const cents = (value: string) =>
  BigInt(serializeUsd(value).replace(".", ""));
export function moneyVnd(value: {
  currencyCode: string;
  amount: number | bigint;
  amountUsd: string | Prisma.Decimal;
  exchangeRate: number | bigint;
}) {
  return value.currencyCode === "USD"
    ? (cents(String(value.amountUsd)) * BigInt(value.exchangeRate) + 50n) / 100n
    : BigInt(value.amount);
}
const userName = { select: { fullName: true } } as const;
export const actorInclude = {
  createdByUser: userName,
  cancelledByUser: userName,
} as const;
export const transferInclude = actorInclude;
export const voucherInclude = {
  ...actorInclude,
  deletedByUser: userName,
} as const;
export function actorNames(row: {
  createdByUser: { fullName: string } | null;
  cancelledByUser: { fullName: string } | null;
}) {
  return {
    createdByName: row.createdByUser?.fullName ?? null,
    cancelledByName: row.cancelledByUser?.fullName ?? null,
  };
}
export const depositInclude = {
  ...actorInclude,
  cashier: userName,
  refundedByUser: userName,
  invoiceDepositDepositIdRecords: {
    where: { invoice: { status: "PAID" as const } },
  },
};
export type Credit = Prisma.DepositGetPayload<{
  include: typeof depositInclude;
}>;
export function availableDeposit(row: Credit) {
  if (row.status === "CANCELLED") return 0n;
  return (
    moneyVnd({
      ...row,
      amount: row.amount - row.refundAmount,
      amountUsd: row.amountUsd.minus(row.refundAmountUsd),
    }) - sum(row.invoiceDepositDepositIdRecords.map((x) => x.appliedVnd))
  );
}
export function depositJson(row: Credit) {
  return Deposit.parse({
    ...row,
    ...actorNames(row),
    cashierName: row.cashier.fullName,
    refundedByName: row.refundedByUser?.fullName ?? null,
    amountVnd: serializeVnd(moneyVnd(row)),
    amount: serializeVnd(row.amount),
    amountUsd: serializeUsd(row.amountUsd),
    exchangeRate: serializeVnd(row.exchangeRate),
    refundAmount: serializeVnd(row.refundAmount),
    refundAmountUsd: serializeUsd(row.refundAmountUsd),
    availableVnd: serializeVnd(availableDeposit(row)),
    createdAt: serializeDateTime(row.createdAt),
    receivedAt: serializeDateTime(row.receivedAt),
    refundedAt: row.refundedAt && serializeDateTime(row.refundedAt),
    cancelledAt: row.cancelledAt && serializeDateTime(row.cancelledAt),
  });
}
export function transferJson(
  row: Prisma.PaymentTransferGetPayload<{ include: typeof transferInclude }>,
) {
  return PaymentTransfer.parse({
    ...row,
    ...actorNames(row),
    amountVnd: serializeVnd(row.amountVnd),
    createdAt: serializeDateTime(row.createdAt),
    cancelledAt: row.cancelledAt && serializeDateTime(row.cancelledAt),
  });
}
/** Cumulative proportional allocation preserves every dong across partial invoices. */
export function nightAmounts(
  nights: { id: string; priceVnd: bigint }[],
  percent: number,
  discount: bigint,
) {
  const gross = sum(nights.map((n) => n.priceVnd));
  const net = discountedTotal(gross, percent, discount);
  let cumulative = 0n,
    allocated = 0n;
  return nights.map((n) => {
    cumulative += n.priceVnd;
    const upto = gross ? (cumulative * net) / gross : 0n;
    const amount = upto - allocated;
    allocated = upto;
    return { ...n, amountVnd: amount, discountVnd: n.priceVnd - amount };
  });
}
export const invoiceInclude = {
  ...actorInclude,
  cashier: userName,
  invoiceLineInvoiceIdRecords: true,
  invoicePaymentInvoiceIdRecords: true,
  invoiceDepositInvoiceIdRecords: true,
};
/** Net credit, including deficits of invoices settled using earlier credit.
 * Legacy invoices without payments or recorded credit remain fully settled.
 */
export function invoiceCredit(
  row: Prisma.InvoiceGetPayload<{
    include: typeof invoiceInclude;
  }>,
) {
  return row.invoicePaymentInvoiceIdRecords.length || row.creditAppliedVnd > 0n
    ? sum(row.invoicePaymentInvoiceIdRecords.map((p) => p.amountVnd)) +
        sum(row.invoiceDepositInvoiceIdRecords.map((d) => d.appliedVnd)) -
        sum(row.invoiceLineInvoiceIdRecords.map((l) => l.amountVnd))
    : 0n;
}
/** Load complete bookings together so credits include hidden sibling rooms. */
export async function loadBalances(tx: Tx, reservationIds: string[]) {
  const headers = await tx.reservation.findMany({
    where: { id: { in: reservationIds } },
  });
  const allRooms = await tx.reservationRoom.findMany({
    where: { reservationId: { in: reservationIds } },
    include: {
      room: true,
      roomNightReservationRoomIdRecords: {
        orderBy: [{ stayDate: "asc" }, { id: "asc" }],
      },
    },
    orderBy: { id: "asc" },
  });
  const deposits = await tx.deposit.findMany({
    where: { reservationId: { in: reservationIds } },
    include: depositInclude,
    orderBy: { id: "asc" },
  });
  const invoices = await tx.invoice.findMany({
    where: { reservationId: { in: reservationIds }, status: "PAID" },
    include: invoiceInclude,
  });
  const transfers = await tx.paymentTransfer.findMany({
    include: {
      ...transferInclude,
      fromReservationRoom: { select: { reservationId: true } },
    },
    where: {
      OR: [
        { toReservationId: { in: reservationIds } },
        { fromReservationRoom: { reservationId: { in: reservationIds } } },
      ],
    },
  });
  return { headers, allRooms, deposits, invoices, transfers };
}
type BalanceData = Awaited<ReturnType<typeof loadBalances>>;
/** One source of truth for folio, reservation response and checkout. Reads use a snapshot. */
export async function balance(
  tx: Tx,
  reservationId: string,
  roomFilter?: string,
  preloaded?: BalanceData,
): Promise<Folio> {
  const data = preloaded ?? (await loadBalances(tx, [reservationId]));
  if (!data.headers.some((h) => h.id === reservationId))
    throw new NotFoundException();
  const allRooms = data.allRooms.filter(
    (r) => r.reservationId === reservationId,
  );
  if (roomFilter && !allRooms.some((r) => r.id === roomFilter))
    throw new NotFoundException();
  const deposits = data.deposits.filter(
    (d) => d.reservationId === reservationId,
  );
  const invoices = data.invoices.filter(
    (i) => i.reservationId === reservationId,
  );
  const transfers = data.transfers.filter(
    (t) =>
      t.toReservationId === reservationId ||
      t.fromReservationRoom.reservationId === reservationId,
  );
  const activeTransfers = transfers.filter((t) => t.status === "ACTIVE");
  const lines: Folio["lines"] = [];
  const rooms = allRooms.map((r) => {
    const nights = nightAmounts(
      ["CANCELLED", "NO_SHOW"].includes(r.status)
        ? []
        : r.roomNightReservationRoomIdRecords,
      r.discountPercent,
      r.discountAmount,
    );
    for (const n of nights)
      lines.push({
        reservationRoomId: r.id,
        roomNightId: n.id,
        stayDate: r.roomNightReservationRoomIdRecords
          .find((x) => x.id === n.id)!
          .stayDate.toISOString()
          .slice(0, 10),
        priceVnd: serializeVnd(n.priceVnd),
        discountVnd: serializeVnd(n.discountVnd),
        amountVnd: serializeVnd(n.amountVnd),
        invoiced: invoices.some((i) =>
          i.invoiceLineInvoiceIdRecords.some(
            (l) =>
              !l.paymentTransferId &&
              l.reservationRoomId === r.id &&
              (!l.roomNightId || l.roomNightId === n.id),
          ),
        ),
      });
    const paid = sum(
      invoices.flatMap((i) =>
        i.invoiceLineInvoiceIdRecords
          .filter((l) => !l.paymentTransferId && l.reservationRoomId === r.id)
          .map((l) => l.amountVnd),
      ),
    );
    const out = sum(
      activeTransfers
        .filter((t) => t.fromReservationRoomId === r.id)
        .map((t) => t.amountVnd),
    );
    return {
      reservationRoomId: r.id,
      roomNumber: r.room?.number ?? null,
      totalVnd: serializeVnd(sum(nights.map((n) => n.priceVnd))),
      discountVnd: serializeVnd(sum(nights.map((n) => n.discountVnd))),
      paidVnd: serializeVnd(paid),
      depositVnd: 0,
      transfersInVnd: 0,
      transfersOutVnd: serializeVnd(out),
      remainingVnd: 0,
    };
  });
  // Reservation-wide credits and transferred charges belong to its first active room.
  const anchor =
    rooms.find(
      (r) =>
        !["CANCELLED", "NO_SHOW"].includes(
          allRooms.find((a) => a.id === r.reservationRoomId)!.status,
        ),
    ) ?? rooms[0];
  if (anchor) {
    anchor.transfersInVnd = serializeVnd(
      sum(
        activeTransfers
          .filter((t) => t.toReservationId === reservationId)
          .map((t) => t.amountVnd),
      ),
    );
    anchor.paidVnd += serializeVnd(
      sum(
        invoices.map((i) => {
          const transferred = sum(
            i.invoiceLineInvoiceIdRecords
              .filter((l) => l.paymentTransferId)
              .map((l) => l.amountVnd),
          );
          return transferred + invoiceCredit(i);
        }),
      ),
    );
  }
  // Scoped deposit stays with its room. Group deposit covers outstanding rooms in ID order;
  // excess remains on the first active room so group totals retain refund credit.
  for (const d of deposits.filter((d) => d.reservationRoomId)) {
    const owner = rooms.find(
      (r) => r.reservationRoomId === d.reservationRoomId,
    );
    if (owner) owner.depositVnd += serializeVnd(availableDeposit(d));
  }
  let groupCredit = sum(
    deposits.filter((d) => !d.reservationRoomId).map(availableDeposit),
  );
  for (const r of rooms.filter(
    (r) =>
      !["CANCELLED", "NO_SHOW"].includes(
        allRooms.find((a) => a.id === r.reservationRoomId)!.status,
      ),
  )) {
    const outstanding = BigInt(
      r.totalVnd -
        r.discountVnd -
        r.paidVnd -
        r.depositVnd +
        r.transfersInVnd -
        r.transfersOutVnd,
    );
    const assigned =
      outstanding <= 0n
        ? 0n
        : outstanding < groupCredit
          ? outstanding
          : groupCredit;
    r.depositVnd += serializeVnd(assigned);
    groupCredit -= assigned;
  }
  if (anchor) anchor.depositVnd += serializeVnd(groupCredit);
  for (const r of rooms)
    r.remainingVnd =
      r.totalVnd -
      r.discountVnd -
      r.depositVnd -
      r.paidVnd +
      r.transfersInVnd -
      r.transfersOutVnd;
  const selected = roomFilter
    ? rooms.filter((r) => r.reservationRoomId === roomFilter)
    : rooms;
  const totals = {
    totalVnd: 0,
    discountVnd: 0,
    depositVnd: 0,
    paidVnd: 0,
    transfersInVnd: 0,
    transfersOutVnd: 0,
    remainingVnd: 0,
  };
  for (const r of selected)
    for (const key of Object.keys(totals) as (keyof typeof totals)[])
      totals[key] += r[key];
  return Folio.parse({
    reservationId,
    ...totals,
    rooms: selected,
    lines: lines.filter(
      (l) => !roomFilter || l.reservationRoomId === roomFilter,
    ),
    deposits: deposits
      .filter(
        (d) =>
          !roomFilter ||
          d.reservationRoomId === roomFilter ||
          !d.reservationRoomId,
      )
      .map(depositJson),
    transfers: transfers
      .filter(
        (t) =>
          !roomFilter ||
          t.fromReservationRoomId === roomFilter ||
          t.toReservationId === reservationId,
      )
      .map(transferJson),
  });
}
export async function lockParents(tx: Tx, ids: string[]) {
  for (const id of [...new Set(ids)].sort()) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM reservation WHERE id=${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException();
  }
}
export function refundData(row: DepositRow, amount: bigint) {
  return row.currencyCode === "USD"
    ? {
        refundAmountUsd: new Prisma.Decimal(
          serializeUsd(row.refundAmountUsd),
        ).plus(new Prisma.Decimal(amount.toString()).div(100)),
      }
    : { refundAmount: row.refundAmount + amount };
}
