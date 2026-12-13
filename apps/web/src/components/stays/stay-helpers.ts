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
  formatApiErrorMessage,
  parseCheckOutDebtDetails,
} from '@/lib/api';
import {
  type ParsedStayMissingDetails,
  parseStayMissingDetails,
} from '@/components/reservations/reservation-detail-helpers';
import type { StayRoomsFeedData } from '@/lib/api';

export interface EnrichedStayRow {
  reservationId: string;
  reservationRoomId: string;
  code: string;
  groupCode: string | null;
  groupName: string | null;
  companyName: string | null;
  guestName: string | null;
  roomId: string | null;
  roomNumber: string | null;
  roomClassId: string;
  roomClassCode: string;
  hkStatus: HousekeepingStatus | null;
  isVirtual: boolean;
  arrivalAt: string;
  departureAt: string;
  nights: number;
  nightlyRateVnd: number;
  totalVnd: number;
  depositVnd: number;
  paidVnd: number;
  remainingVnd: number;
  currency: Reservation['currency'];
  status: ReservationRoomStatus;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  note: string | null;
  companyPaysRoom: boolean;
  isDebtPaymentMethod: boolean;
  slot: ReservationRoom;
  reservation: Reservation;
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

export function buildStayRoomRows(
  feed: StayRoomsFeedData | undefined,
  catalog: CatalogResponse | undefined,
): EnrichedStayRow[] {
  if (!feed || !catalog) return [];

  const roomById = new Map(catalog.rooms.map((r) => [r.id, r]));
  const companyById = new Map(catalog.companies.map((c) => [c.id, c]));
  const paymentById = new Map(catalog.paymentMethods.map((p) => [p.id, p]));

  const rows: EnrichedStayRow[] = [];
  for (const item of feed.search.items) {
    const res = feed.reservationsById[item.reservationId];
    if (!res) continue;
    const slot = res.rooms.find((rm) => rm.id === item.reservationRoomId);
    if (!slot) continue;

    const physicalRoom = slot.roomId ? roomById.get(slot.roomId) : undefined;
    const companyName = res.companyId ? (companyById.get(res.companyId)?.name ?? item.companyName) : null;
    const paymentMethod = paymentById.get(res.paymentMethodId);
    const repGuest =
      slot.guests.find((g) => g.isRepresentative)?.guest.fullName ??
      slot.guests[0]?.guest.fullName ??
      item.guestName;

    rows.push({
      reservationId: res.id,
      reservationRoomId: slot.id,
      code: res.code,
      groupCode: res.groupCode,
      groupName: res.groupName,
      companyName,
      guestName: repGuest,
      roomId: slot.roomId,
      roomNumber: slot.roomNumber,
      roomClassId: slot.roomClassId,
      roomClassCode: slot.roomClassCode,
      hkStatus: physicalRoom?.hkStatus ?? null,
      isVirtual: Boolean(physicalRoom?.isVirtual),
      arrivalAt: slot.arrivalAt,
      departureAt: slot.departureAt,
      nights: slot.nights,
      nightlyRateVnd: slot.roomNights[0]?.priceVnd ?? item.priceVnd,
      totalVnd: slot.totalVnd,
      depositVnd: slot.depositVnd,
      paidVnd: slot.paidVnd,
      remainingVnd: slot.remainingVnd,
      currency: res.currency,
      status: slot.status,
      checkedInAt: slot.checkedInAt,
      checkedOutAt: slot.checkedOutAt,
      note: res.note,
      companyPaysRoom: res.companyPaysRoom,
      isDebtPaymentMethod: Boolean(paymentMethod?.isDebt),
      slot,
      reservation: res,
    });
  }

  return rows;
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

export function normalizeFilterText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}
