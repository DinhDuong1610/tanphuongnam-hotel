import type {
  CatalogResponse,
  CurrencyCode,
  Deposit,
  Folio,
  Invoice,
  PaymentTransfer,
  Reservation,
} from '@tpn/contracts';
import { formatDisplayDate, formatVnd } from '@tpn/ui';
import { ApiClientError } from '@/lib/api/client';

const USD_POSITIVE_RE = /^\d{1,10}(\.\d{1,2})?$/;

export function isValidUsdInput(raw: string): boolean {
  return USD_POSITIVE_RE.test(raw.trim());
}

export function normalizeUsd2(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '0.00';
  const cents = usdCentsBigInt(trimmed);
  return formatUsdCents(cents);
}

/**
 * Exact decimal string to integer cents conversion using BigInt (no floating-point math).
 */
export function usdCentsBigInt(raw: string): bigint {
  const trimmed = raw.trim();
  if (!trimmed) return BigInt(0);
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholePart = '0', fracPart = ''] = unsigned.split('.');
  const cleanWhole = wholePart.replace(/[^\d]/g, '') || '0';
  const cleanFrac = fracPart.replace(/[^\d]/g, '').padEnd(2, '0').slice(0, 2);
  const total = BigInt(cleanWhole) * BigInt(100) + BigInt(cleanFrac);
  return negative ? -total : total;
}

export function formatUsdCents(cents: bigint): string {
  const negative = cents < BigInt(0);
  const abs = negative ? -cents : cents;
  const whole = abs / BigInt(100);
  const frac = abs % BigInt(100);
  return `${negative ? '-' : ''}${whole.toString()}.${frac.toString().padStart(2, '0')}`;
}

/**
 * Matches BE-07 `moneyVnd`: half-up rounding to integer VND.
 */
export function convertUsdToVndBigInt(amountUsd: string, exchangeRate: number): bigint {
  const cents = usdCentsBigInt(amountUsd);
  const rate = BigInt(Math.max(0, Math.trunc(exchangeRate)));
  if (cents >= BigInt(0)) {
    return (cents * rate + BigInt(50)) / BigInt(100);
  }
  return -((-cents * rate + BigInt(50)) / BigInt(100));
}

export function moneyInputToVndBigInt(input: {
  currencyCode: CurrencyCode;
  amount: number;
  amountUsd: string;
  exchangeRate: number;
}): bigint {
  if (input.currencyCode === 'USD') {
    return convertUsdToVndBigInt(input.amountUsd, input.exchangeRate);
  }
  return BigInt(Math.trunc(input.amount));
}

/**
 * Matches BE-07 `nightAmounts`: cumulative proportional discount allocation preserving every đồng.
 */
export function allocateNightAmounts(
  nights: readonly { id: string; priceVnd: number }[],
  discountPercent: number,
  discountAmountVnd: number,
  isFoc = false,
): Array<{ id: string; priceVnd: number; discountVnd: number; amountVnd: number }> {
  if (isFoc || nights.length === 0) {
    return nights.map((n) => ({
      id: n.id,
      priceVnd: 0,
      discountVnd: 0,
      amountVnd: 0,
    }));
  }

  const zero = BigInt(0);
  const gross = nights.reduce((acc, n) => acc + BigInt(n.priceVnd), zero);
  const pctDisc = (gross * BigInt(discountPercent) + BigInt(50)) / BigInt(100);
  const rawNet = gross - pctDisc - BigInt(discountAmountVnd);
  const net = rawNet > zero ? rawNet : zero;

  let cumulative = zero;
  let allocated = zero;

  return nights.map((n) => {
    const price = BigInt(n.priceVnd);
    cumulative += price;
    const upto = gross > zero ? (cumulative * net) / gross : zero;
    const amount = upto - allocated;
    allocated = upto;
    return {
      id: n.id,
      priceVnd: n.priceVnd,
      discountVnd: Number(price - amount),
      amountVnd: Number(amount),
    };
  });
}

/**
 * Matches BE-07 `finance.service.ts` transfer offset allocation across unbilled nights of a source room.
 */
export function computeRoomNightEffectiveAmounts(
  room: Folio['rooms'][number],
  allRoomLines: readonly Folio['lines'][number][],
  paidInvoices: readonly Invoice[],
): Map<string, { effectiveAmountVnd: number; transferDeductionVnd: number }> {
  const result = new Map<string, { effectiveAmountVnd: number; transferDeductionVnd: number }>();
  const zero = BigInt(0);

  const lineAmountByNightId = new Map<string, bigint>();
  for (const line of allRoomLines) {
    lineAmountByNightId.set(line.roomNightId, BigInt(line.amountVnd));
  }

  let discountAlreadyTransferred = zero;
  for (const inv of paidInvoices) {
    if (inv.status !== 'PAID') continue;
    for (const invLine of inv.lines) {
      if (
        invLine.paymentTransferId === null &&
        invLine.reservationRoomId === room.reservationRoomId
      ) {
        const original =
          invLine.roomNightId && lineAmountByNightId.has(invLine.roomNightId)
            ? lineAmountByNightId.get(invLine.roomNightId)!
            : BigInt(invLine.amountVnd);
        discountAlreadyTransferred += original - BigInt(invLine.amountVnd);
      }
    }
  }

  const requestedOffset = BigInt(room.transfersOutVnd) - discountAlreadyTransferred;
  if (requestedOffset < zero) {
    throw new ApiClientError(422, {
      code: 'BUSINESS_RULE',
      message: 'Hủy chuyển thanh toán hoặc hóa đơn trước khi lập lại.',
    });
  }
  const unbilled = allRoomLines.filter((l) => !l.invoiced);
  const gross = unbilled.reduce((acc, l) => acc + BigInt(l.amountVnd), zero);
  const clampedOffset = requestedOffset > gross ? gross : requestedOffset;

  let accum = zero;
  let allocated = zero;

  for (const line of allRoomLines) {
    if (line.invoiced) {
      result.set(line.roomNightId, {
        effectiveAmountVnd: line.amountVnd,
        transferDeductionVnd: 0,
      });
      continue;
    }

    const netNight = BigInt(line.amountVnd);
    accum += netNight;
    const upto = gross > zero ? (accum * clampedOffset) / gross : zero;
    const transferPart = upto - allocated;
    allocated = upto;

    result.set(line.roomNightId, {
      effectiveAmountVnd: Number(netNight - transferPart),
      transferDeductionVnd: Number(transferPart),
    });
  }

  return result;
}

export function computeMaxTransferableVnd(
  room: Folio['rooms'][number],
  allRoomLines: readonly Folio['lines'][number][],
  paidInvoices: readonly Invoice[],
): number {
  const effectiveMap = computeRoomNightEffectiveAmounts(room, allRoomLines, paidInvoices);
  let availableUnbilled = BigInt(0);
  for (const line of allRoomLines) {
    if (!line.invoiced) {
      availableUnbilled += BigInt(
        effectiveMap.get(line.roomNightId)?.effectiveAmountVnd ?? line.amountVnd,
      );
    }
  }
  const remaining = BigInt(room.remainingVnd);
  if (remaining <= BigInt(0) || availableUnbilled <= BigInt(0)) {
    return 0;
  }
  return Number(availableUnbilled < remaining ? availableUnbilled : remaining);
}

/**
 * Computes the net balance offset carried over from previously issued invoices
 * (negative when prior payments exceeded invoiced totals; positive when underpaid).
 * Uses `folio.remainingVnd` as the single authoritative source.
 */
export function computePriorInvoiceBalanceOffsetVnd(params: {
  folio: Folio;
  effectiveNightMap: ReadonlyMap<string, { effectiveAmountVnd: number; transferDeductionVnd: number }>;
  paidInvoices: readonly Invoice[];
  hasTransferOffsetError: boolean;
}): number {
  const { folio, effectiveNightMap, paidInvoices, hasTransferOffsetError } = params;
  if (hasTransferOffsetError) {
    return paidInvoices.reduce((acc, inv) => acc + inv.remainingVnd, 0);
  }

  let unbilledNightsVnd = BigInt(0);
  for (const line of folio.lines) {
    if (!line.invoiced) {
      const eff = effectiveNightMap.get(line.roomNightId)?.effectiveAmountVnd ?? line.amountVnd;
      unbilledNightsVnd += BigInt(eff);
    }
  }

  const paidTransferIds = new Set<string>();
  for (const inv of paidInvoices) {
    for (const l of inv.lines) {
      if (l.paymentTransferId) paidTransferIds.add(l.paymentTransferId);
    }
  }

  let unbilledTransfersInVnd = BigInt(0);
  for (const tr of folio.transfers) {
    if (
      tr.toReservationId === folio.reservationId &&
      tr.status === 'ACTIVE' &&
      !paidTransferIds.has(tr.id)
    ) {
      unbilledTransfersInVnd += BigInt(tr.amountVnd);
    }
  }

  const unbilledTotalVnd = unbilledNightsVnd + unbilledTransfersInVnd;
  const expectedRemainingWithoutPriorInvoices = unbilledTotalVnd - BigInt(folio.depositVnd);
  return Number(BigInt(folio.remainingVnd) - expectedRemainingWithoutPriorInvoices);
}

export function isDepositApplicableToSelection(
  deposit: Deposit,
  selectedRoomIds: ReadonlySet<string>,
  wholeGroup: boolean,
  activeRoomIds: ReadonlySet<string>,
): boolean {
  if (deposit.status === 'CANCELLED' || deposit.availableVnd <= 0) {
    return false;
  }
  if (!deposit.reservationRoomId) {
    return wholeGroup ? activeRoomIds.size > 0 : selectedRoomIds.size > 0;
  }
  if (wholeGroup) {
    return activeRoomIds.has(deposit.reservationRoomId);
  }
  return selectedRoomIds.has(deposit.reservationRoomId);
}

export function getDepositStatusBadgeVariant(
  status: Deposit['status'],
): 'success' | 'info' | 'warning' | 'danger' {
  switch (status) {
    case 'ACTIVE':
      return 'success';
    case 'APPLIED':
      return 'info';
    case 'REFUNDED':
      return 'warning';
    case 'CANCELLED':
      return 'danger';
  }
}

export function getInvoiceStatusBadgeVariant(
  status: Invoice['status'],
): 'success' | 'danger' {
  return status === 'PAID' ? 'success' : 'danger';
}

export function getTransferStatusBadgeVariant(
  status: PaymentTransfer['status'],
): 'info' | 'danger' {
  return status === 'ACTIVE' ? 'info' : 'danger';
}

export function formatSignedVnd(amount: number): string {
  if (amount > 0) return `+${formatVnd(amount)} ₫`;
  if (amount < 0) return `${formatVnd(amount)} ₫`;
  return '0 ₫';
}

export function formatVndAsUsdApprox(amountVnd: number, usdRate: number): string {
  if (usdRate <= 0) return '$0.00';
  const negative = amountVnd < 0;
  const absVnd = BigInt(Math.abs(Math.trunc(amountVnd)));
  const rate = BigInt(Math.trunc(usdRate));
  const cents = (absVnd * BigInt(100) + rate / BigInt(2)) / rate;
  return `${negative ? '-' : ''}$${formatUsdCents(cents)}`;
}

export interface PrintableInvoiceRow {
  key: string;
  description: string;
  quantity: number;
  unitPriceVnd: number | null;
  amountVnd: number;
  isTransfer: boolean;
}

export function buildPrintableInvoiceRows(params: {
  invoice: Invoice;
  flags: Invoice['printFlags'];
  reservation?: Reservation | null;
  catalog?: CatalogResponse;
  labels: {
    roomPrefix: string;
    combinedRoomCharges: string;
    groupRoomSummary: string;
    transferredCharge: string;
    nightUnit: string;
  };
}): PrintableInvoiceRow[] {
  const { invoice, flags, reservation, catalog, labels } = params;

  const roomById = new Map<string, Reservation['rooms'][number]>();
  const nightDateById = new Map<string, string>();
  if (reservation) {
    for (const room of reservation.rooms) {
      roomById.set(room.id, room);
      for (const n of room.roomNights) {
        nightDateById.set(n.id, n.stayDate);
      }
    }
  }
  const classNameById = new Map(
    (catalog?.roomClasses ?? []).map((rc) => [rc.id, `${rc.code} (${rc.name})`]),
  );

  const roomLines = invoice.lines.filter((l) => !l.paymentTransferId);
  const transferLines = invoice.lines.filter((l) => Boolean(l.paymentTransferId));

  let outputRows: PrintableInvoiceRow[] = [];

  if (flags.combineRooms || flags.wholeGroup) {
    const totalRoomAmount = roomLines.reduce(
      (sum, l) => sum + BigInt(l.amountVnd),
      BigInt(0),
    );
    if (roomLines.length > 0) {
      const uniqueRoomIds = new Set(roomLines.map((l) => l.reservationRoomId));
      const desc =
        flags.wholeGroup && reservation?.groupName
          ? `${labels.groupRoomSummary}: ${reservation.groupName} (${uniqueRoomIds.size} P · ${roomLines.length} ${labels.nightUnit})`
          : `${labels.combinedRoomCharges} (${uniqueRoomIds.size} P · ${roomLines.length} ${labels.nightUnit})`;
      outputRows.push({
        key: 'combined-rooms',
        description: desc,
        quantity: roomLines.length,
        unitPriceVnd: null,
        amountVnd: Number(totalRoomAmount),
        isTransfer: false,
      });
    }
  } else if (flags.groupByPrice) {
    const groups = new Map<
      string,
      { unitPrice: number; count: number; total: bigint; roomLabel: string }
    >();
    for (const l of roomLines) {
      const room = roomById.get(l.reservationRoomId);
      const roomLabel = room?.roomNumber
        ? `${labels.roomPrefix} ${room.roomNumber}`
        : room
          ? classNameById.get(room.roomClassId) ?? room.roomClassCode
          : labels.roomPrefix;
      const groupKey = `${roomLabel}::${l.amountVnd}`;
      const existing = groups.get(groupKey);
      if (existing) {
        existing.count += 1;
        existing.total += BigInt(l.amountVnd);
      } else {
        groups.set(groupKey, {
          unitPrice: l.amountVnd,
          count: 1,
          total: BigInt(l.amountVnd),
          roomLabel,
        });
      }
    }
    outputRows = Array.from(groups.entries()).map(([key, item]) => ({
      key,
      description: `${item.roomLabel} (${item.count} ${labels.nightUnit})`,
      quantity: item.count,
      unitPriceVnd: flags.hidePrice ? null : item.unitPrice,
      amountVnd: Number(item.total),
      isTransfer: false,
    }));
  } else {
    outputRows = roomLines.map((l) => {
      const room = roomById.get(l.reservationRoomId);
      const roomTag = room?.roomNumber
        ? `${labels.roomPrefix} ${room.roomNumber}`
        : room
          ? room.roomClassCode
          : '';
      const dateStr = l.roomNightId ? nightDateById.get(l.roomNightId) : null;
      const displayDate = dateStr ? formatDisplayDate(dateStr) : l.description;
      return {
        key: l.id,
        description: roomTag ? `${roomTag} — ${displayDate}` : displayDate,
        quantity: 1,
        unitPriceVnd: flags.hidePrice ? null : l.amountVnd,
        amountVnd: l.amountVnd,
        isTransfer: false,
      };
    });
  }

  for (const t of transferLines) {
    outputRows.push({
      key: t.id,
      description: `${labels.transferredCharge} (${t.description})`,
      quantity: 1,
      unitPriceVnd: flags.hidePrice ? null : t.amountVnd,
      amountVnd: t.amountVnd,
      isTransfer: true,
    });
  }

  return outputRows;
}
