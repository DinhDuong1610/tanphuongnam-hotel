import type {
  CatalogResponse,
  HousekeepingStatus,
  Reservation,
  ReservationRoom,
  ReservationRoomStatus,
} from '@tpn/contracts';
import { todayHotelIso, toHotelDayjs } from '@tpn/ui';
import {
  type ApiErrorContext,
  type CheckOutDebtDetails,
  type KnownApiErrorKey,
  type ReservationSearchData,
  type StayListData,
  formatApiErrorMessage,
  parseCheckOutDebtDetails,
} from '@/lib/api';
import {
  type ParsedStayMissingDetails,
  parseStayMissingDetails,
} from '@/components/reservations/reservation-detail-helpers';

export interface EnrichedStayRow {
  reservationId: string;
  reservationRoomId: string;
  code: string;
  kind: Reservation['kind'];
  groupCode: string | null;
  groupName: string | null;
  companyName: string | null;
  guestName: string | null;
  roomId: string | null;
  roomNumber: string | null;
  roomClassCode: string;
  hkStatus: HousekeepingStatus | null;
  arrivalAt: string;
  departureAt: string;
  nights: number;
  nightlyRateVnd: number | null;
  totalVnd: number;
  depositVnd: number;
  paidVnd: number;
  remainingVnd: number;
  currency: Reservation['currency'];
  status: ReservationRoomStatus;
  note: string | null;
}

export interface RepriceNightPreview {
  stayDate: string;
  oldPriceVnd: number;
  newPriceVnd: number;
  oldPriceUsd: string;
  newPriceUsd: string;
  oldSource: 'RACK' | 'MANUAL';
  newSource: 'RACK' | 'MANUAL';
  updated: boolean;
}

export interface RepricePreviewSummary {
  nights: RepriceNightPreview[];
  oldSubtotalVnd: number;
  newSubtotalVnd: number;
  oldTotalVnd: number;
  newTotalVnd: number;
  deltaVnd: number;
}

export interface StayErrorBannerModel {
  message: string;
  missing: ParsedStayMissingDetails | null;
  debt: CheckOutDebtDetails | null;
  reservationId?: string;
  reservationRoomId?: string;
  roomLabel?: string;
  reservationCode?: string;
}

export function isSameHotelDay(
  isoDateTime: string | null | undefined,
  referenceTodayIso?: string,
): boolean {
  if (!isoDateTime) return false;
  const hotelDay = toHotelDayjs(isoDateTime)?.format('YYYY-MM-DD');
  if (!hotelDay) return false;
  return hotelDay === (referenceTodayIso ?? todayHotelIso());
}

export function extractStayHotelDate(isoDateTime: string): string {
  return toHotelDayjs(isoDateTime)?.format('YYYY-MM-DD') ?? isoDateTime.slice(0, 10);
}

export function calculateRoomTotalBigInt(
  nights: readonly { priceVnd: number }[],
  discountPercent: number,
  discountAmountVnd: number,
  isFoc: boolean,
): { subtotalVnd: number; totalVnd: number } {
  if (isFoc) {
    return { subtotalVnd: 0, totalVnd: 0 };
  }
  const subtotal = nights.reduce((acc, night) => acc + BigInt(night.priceVnd), BigInt(0));
  const pctDisc = (subtotal * BigInt(discountPercent) + BigInt(50)) / BigInt(100);
  const net = subtotal - pctDisc - BigInt(discountAmountVnd);
  const total = net > BigInt(0) ? net : BigInt(0);
  return {
    subtotalVnd: Number(subtotal),
    totalVnd: Number(total),
  };
}

export function calculateRepricePreview(params: {
  slot: ReservationRoom;
  priceFromDate: string;
  priceTypeId: string;
  fixedPrice: boolean;
  manualPriceVnd: number | null;
  manualPriceUsd: string | null;
  catalog: CatalogResponse;
}): RepricePreviewSummary {
  const { slot, priceFromDate, priceTypeId, fixedPrice, manualPriceVnd, manualPriceUsd, catalog } =
    params;

  const roomClass = catalog.roomClasses.find((rc) => rc.id === slot.roomClassId);
  const priceType = catalog.priceTypes.find((pt) => pt.id === priceTypeId);
  const oldPriceType = catalog.priceTypes.find((pt) => pt.id === slot.priceTypeId);

  const isFoc = Boolean(priceType?.isFoc);
  const wasFoc = Boolean(oldPriceType?.isFoc);
  const effectiveFixed = !isFoc && fixedPrice;

  const targetPriceVnd = isFoc
    ? 0
    : effectiveFixed
      ? Math.max(0, Math.trunc(manualPriceVnd ?? 0))
      : (roomClass?.rackRateVnd ?? 0);

  const trimmedUsd = manualPriceUsd?.trim() ?? '';
  const targetPriceUsd = isFoc
    ? '0.00'
    : effectiveFixed && trimmedUsd
      ? trimmedUsd
      : (roomClass?.rackRateUsd ?? '0.00');

  const targetSource: 'RACK' | 'MANUAL' = effectiveFixed ? 'MANUAL' : 'RACK';

  const nights: RepriceNightPreview[] = slot.roomNights.map((night) => {
    const affected = Boolean(priceFromDate && night.stayDate >= priceFromDate);
    return {
      stayDate: night.stayDate,
      oldPriceVnd: night.priceVnd,
      newPriceVnd: affected ? targetPriceVnd : night.priceVnd,
      oldPriceUsd: night.priceUsd,
      newPriceUsd: affected ? targetPriceUsd : night.priceUsd,
      oldSource: night.source,
      newSource: affected ? targetSource : night.source,
      updated: affected,
    };
  });

  const oldTotals = calculateRoomTotalBigInt(
    nights.map((n) => ({ priceVnd: n.oldPriceVnd })),
    slot.discountPercent,
    slot.discountAmountVnd,
    wasFoc,
  );
  const newTotals = calculateRoomTotalBigInt(
    nights.map((n) => ({ priceVnd: n.newPriceVnd })),
    isFoc ? 0 : slot.discountPercent,
    isFoc ? 0 : slot.discountAmountVnd,
    isFoc,
  );

  return {
    nights,
    oldSubtotalVnd: oldTotals.subtotalVnd,
    newSubtotalVnd: newTotals.subtotalVnd,
    oldTotalVnd: oldTotals.totalVnd,
    newTotalVnd: newTotals.totalVnd,
    deltaVnd: newTotals.totalVnd - oldTotals.totalVnd,
  };
}

export function buildStayRoomRows(feed: StayListData | undefined): EnrichedStayRow[] {
  if (!feed) return [];

  return feed.items.map((item) => ({
    reservationId: item.reservationId,
    reservationRoomId: item.reservationRoomId,
    code: item.code,
    kind: item.kind,
    groupCode: null,
    groupName: item.groupName,
    companyName: item.companyName,
    guestName: item.guestName,
    roomId: item.roomId,
    roomNumber: item.roomNumber,
    roomClassCode: item.roomClassCode,
    hkStatus: item.hkStatus,
    arrivalAt: item.arrivalAt,
    departureAt: item.departureAt,
    nights: item.nights,
    nightlyRateVnd: item.nights > 0 ? Math.round(item.totalVnd / item.nights) : item.totalVnd,
    totalVnd: item.totalVnd,
    depositVnd: item.depositVnd,
    paidVnd: item.paidVnd,
    remainingVnd: item.remainingVnd,
    currency: item.currency,
    status: item.status,
    note: item.note,
  }));
}

export function buildCheckedOutStayRows(
  search: ReservationSearchData | undefined,
): EnrichedStayRow[] {
  if (!search) return [];

  return search.items.map((item) => ({
    reservationId: item.reservationId,
    reservationRoomId: item.reservationRoomId,
    code: item.code,
    kind: item.groupCode ? 'GROUP' : 'INDIVIDUAL',
    groupCode: item.groupCode,
    groupName: null,
    companyName: item.companyName,
    guestName: item.guestName,
    roomId: null,
    roomNumber: item.roomNumber,
    roomClassCode: item.roomClassCode,
    hkStatus: null,
    arrivalAt: item.arrivalAt,
    departureAt: item.departureAt,
    nights: item.nights,
    nightlyRateVnd: item.priceVnd,
    totalVnd: item.totalVnd,
    depositVnd: 0,
    paidVnd: item.totalVnd,
    remainingVnd: 0,
    currency: item.currency,
    status: item.status,
    note: item.note,
  }));
}

export function buildStayErrorModel(params: {
  error: unknown;
  tErrors: (key: KnownApiErrorKey) => string;
  context?: ApiErrorContext;
  locale?: 'vi' | 'en';
  fallbackReservationId?: string;
  fallbackReservationRoomId?: string;
  fallbackRoomLabel?: string;
  fallbackReservationCode?: string;
  rowsLookup?: readonly EnrichedStayRow[];
}): StayErrorBannerModel {
  const { error, tErrors, context = 'stay', locale = 'vi', rowsLookup } = params;
  const message = formatApiErrorMessage(error, tErrors, { context, locale });

  const rawDetails =
    error && typeof error === 'object' && 'details' in error
      ? (error as { details?: unknown }).details
      : undefined;

  const missing = parseStayMissingDetails(rawDetails);
  const debt = parseCheckOutDebtDetails(rawDetails);

  const targetRid =
    missing?.reservationRoomId ?? debt?.reservationRoomId ?? params.fallbackReservationRoomId;
  const matchedRow =
    targetRid && rowsLookup
      ? rowsLookup.find((r) => r.reservationRoomId === targetRid)
      : undefined;

  return {
    message,
    missing,
    debt,
    reservationId: matchedRow?.reservationId ?? params.fallbackReservationId,
    reservationRoomId: targetRid,
    roomLabel: matchedRow?.roomNumber ?? matchedRow?.roomClassCode ?? params.fallbackRoomLabel,
    reservationCode: matchedRow?.code ?? params.fallbackReservationCode,
  };
}

export const STICKY_ACTION_HEADER_CLASS =
  'sticky -right-px z-[21] px-2 bg-[var(--color-surface-muted)] shadow-[inset_1px_0_0_var(--color-border),inset_0_-1px_0_var(--color-border)]';
export const STICKY_ACTION_CELL_CLASS =
  'sticky -right-px z-10 px-2 bg-[var(--color-surface)] [tr:hover_&]:bg-[var(--color-surface-hover)] [tr[data-selected=true]_&]:bg-[var(--color-brand-50)] shadow-[inset_1px_0_0_var(--color-border)]';

export function normalizeFilterText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}
