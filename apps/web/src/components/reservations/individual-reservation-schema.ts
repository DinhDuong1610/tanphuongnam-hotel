import {
  type CatalogResponse,
  CreateIndividualReservationRequest,
  Gender,
  IdDocType,
  Uuid,
} from '@tpn/contracts';
import { addDaysIso, todayHotelIso, toHotelDayjs, toHotelIsoDateTime } from '@tpn/ui';
import type { FieldErrors } from 'react-hook-form';
import { z } from 'zod';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const USD_NONNEGATIVE_RE = /^\d{1,10}(\.\d{1,2})?$/;

export interface GuestFormRow {
  id?: string;
  isRepresentative: boolean;
  fullName: string;
  isAdult: boolean;
  gender: 'MALE' | 'FEMALE' | null;
  dob: string | null;
  nationalityIso3: string | null;
  idType: 'CCCD' | 'CMND' | 'PASSPORT' | 'OTHER' | null;
  idNumber: string;
  phone: string;
  email: string;
  addressLine: string;
  ward: string;
  province: string;
  visaType: string;
  visaNumber: string;
  entryDate: string | null;
  entryPort: string;
  entryPurpose: string;
  note: string;
}

export interface IndividualReservationFormValues {
  marketId: string | null;
  companyId: string | null;
  contactId: string | null;
  customerTypeId: string | null;
  provinceId: string | null;
  salePlaceId: string | null;
  groupName: string;
  groupCode: string;
  otaRef: string;
  bookerName: string;
  bookerPhone: string;
  bookerEmail: string;
  fax: string;
  note: string;

  arrivalDate: string | null;
  arrivalTime: string;
  departureDate: string | null;
  departureTime: string;
  roomClassId: string;
  roomId: string | null;
  adults: number;
  children: number;
  breakfast: number;

  guests: GuestFormRow[];

  paymentMethodId: string;
  currency: 'VND' | 'USD';
  exchangeRate: number;
  priceTypeId: string;
  fixedPrice: boolean;
  priceVnd: number | null;
  priceUsd: string;
  discountPercent: number;
  discountAmountVnd: number;

  companyPaysRoom: boolean;
  companyPaysService: boolean;
  hidePriceOnInvoice: boolean;
  confirmed: boolean;
  checkInNow: boolean;
  showGuestName: boolean;
}

export function createEmptyGuestRow(options?: {
  isRepresentative?: boolean;
  nationalityIso3?: string | null;
}): GuestFormRow {
  return {
    isRepresentative: options?.isRepresentative ?? false,
    fullName: '',
    isAdult: true,
    gender: null,
    dob: null,
    nationalityIso3: options?.nationalityIso3 ?? 'VNM',
    idType: 'CCCD',
    idNumber: '',
    phone: '',
    email: '',
    addressLine: '',
    ward: '',
    province: '',
    visaType: '',
    visaNumber: '',
    entryDate: null,
    entryPort: '',
    entryPurpose: '',
    note: '',
  };
}

export function isValidIsoCalendarDate(value: string | null | undefined): value is string {
  if (!value || !ISO_DATE_RE.test(value)) return false;
  const parsed = toHotelDayjs(value);
  return Boolean(parsed && parsed.format('YYYY-MM-DD') === value);
}

function diffHotelDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map((n) => Number.parseInt(n, 10));
  const [ty, tm, td] = toIso.split('-').map((n) => Number.parseInt(n, 10));
  const fromMs = Date.UTC(fy!, fm! - 1, fd!);
  const toMs = Date.UTC(ty!, tm! - 1, td!);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Compute stay nights in Asia/Ho_Chi_Minh.
 * Day use (departureDate === arrivalDate) counts as 1 night.
 * Returns 0 if dates are invalid or departure precedes arrival.
 */
export function computeStayNights(
  arrivalDate: string | null | undefined,
  departureDate: string | null | undefined,
): number {
  if (!isValidIsoCalendarDate(arrivalDate) || !isValidIsoCalendarDate(departureDate)) {
    return 0;
  }
  const diff = diffHotelDays(arrivalDate, departureDate);
  if (diff < 0) {
    return 0;
  }
  return Math.max(1, diff);
}

export function isDayUseStay(
  arrivalDate: string | null | undefined,
  departureDate: string | null | undefined,
): boolean {
  return Boolean(
    isValidIsoCalendarDate(arrivalDate) &&
      isValidIsoCalendarDate(departureDate) &&
      arrivalDate === departureDate,
  );
}

export interface ReservationPricingSummary {
  subtotalVnd: number;
  percentDiscountVnd: number;
  amountDiscountVnd: number;
  totalDiscountVnd: number;
  totalVnd: number;
  remainingVnd: number;
}

/**
 * Compute reservation totals using integer BigInt half-up math matching backend PricingService.
 */
export function computeReservationPricingSummary(input: {
  quoteTotalVnd: number;
  isFoc: boolean;
  discountPercent: number;
  discountAmountVnd: number;
  depositVnd?: number;
}): ReservationPricingSummary {
  if (input.isFoc) {
    return {
      subtotalVnd: 0,
      percentDiscountVnd: 0,
      amountDiscountVnd: 0,
      totalDiscountVnd: 0,
      totalVnd: 0,
      remainingVnd: 0,
    };
  }

  const subtotal = BigInt(Math.max(0, Math.trunc(input.quoteTotalVnd || 0)));
  const clampedPercent = Math.max(0, Math.min(100, Math.trunc(input.discountPercent || 0)));
  const percentDiscount = (subtotal * BigInt(clampedPercent) + BigInt(50)) / BigInt(100);
  const amountDiscount = BigInt(Math.max(0, Math.trunc(input.discountAmountVnd || 0)));
  const rawAfter = subtotal - percentDiscount - amountDiscount;
  const zero = BigInt(0);
  const total = rawAfter > zero ? rawAfter : zero;
  const totalDiscount = subtotal - total;
  const deposit = BigInt(Math.max(0, Math.trunc(input.depositVnd ?? 0)));
  const remaining = total > deposit ? total - deposit : zero;

  return {
    subtotalVnd: Number(subtotal),
    percentDiscountVnd: Number(percentDiscount),
    amountDiscountVnd: Number(amountDiscount),
    totalDiscountVnd: Number(totalDiscount),
    totalVnd: Number(total),
    remainingVnd: Number(remaining),
  };
}

export interface ReservationPrefillQuery {
  arrivalDate: string;
  departureDate: string;
  roomId: string | null;
  roomClassId: string;
}

export function parseReservationPrefillQuery(
  params: {
    roomId?: string | null;
    from?: string | null;
    to?: string | null;
  },
  catalog?: CatalogResponse,
): ReservationPrefillQuery {
  const today = todayHotelIso();
  const arrivalDate = isValidIsoCalendarDate(params.from) ? params.from : today;
  const departureDate =
    isValidIsoCalendarDate(params.to) && params.to >= arrivalDate
      ? params.to
      : addDaysIso(arrivalDate, 1);

  const rawRoomId = params.roomId?.trim() || null;
  const validRoomId = rawRoomId && Uuid.safeParse(rawRoomId).success ? rawRoomId : null;
  const matchedRoom = validRoomId
    ? catalog?.rooms.find((room) => room.id === validRoomId) ?? null
    : null;

  return {
    arrivalDate,
    departureDate,
    roomId: validRoomId,
    roomClassId: matchedRoom?.roomClassId ?? '',
  };
}

export function createInitialIndividualFormValues(
  prefill: ReservationPrefillQuery,
): IndividualReservationFormValues {
  return {
    marketId: null,
    companyId: null,
    contactId: null,
    customerTypeId: null,
    provinceId: null,
    salePlaceId: null,
    groupName: '',
    groupCode: '',
    otaRef: '',
    bookerName: '',
    bookerPhone: '',
    bookerEmail: '',
    fax: '',
    note: '',

    arrivalDate: prefill.arrivalDate,
    arrivalTime: '14:00',
    departureDate: prefill.departureDate,
    departureTime: '12:00',
    roomClassId: prefill.roomClassId,
    roomId: prefill.roomId,
    adults: 2,
    children: 0,
    breakfast: 0,

    guests: [],

    paymentMethodId: '',
    currency: 'VND',
    exchangeRate: 1,
    priceTypeId: '',
    fixedPrice: false,
    priceVnd: null,
    priceUsd: '',
    discountPercent: 0,
    discountAmountVnd: 0,

    companyPaysRoom: false,
    companyPaysService: false,
    hidePriceOnInvoice: false,
    confirmed: false,
    checkInNow: false,
    showGuestName: true,
  };
}

export interface IndividualFormValidationMessages {
  arrivalDateRequired: string;
  departureDateRequired: string;
  departureBeforeArrival: string;
  departureTimeBeforeArrival: string;
  invalidTime: string;
  roomClassRequired: string;
  paymentMethodRequired: string;
  priceTypeRequired: string;
  exchangeRateMin: string;
  fixedPriceRequired: string;
  invalidUsd: string;
  discountPercentRange: string;
  discountAmountMin: string;
  checkInRequiresRoom: string;
  guestsRequired: string;
  representativeRequired: string;
  guestFullNameRequired: string;
  invalidEmail: string;
  invalidDate: string;
}

function nullableTrimmed(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed.length > 0 ? trimmed : null;
}

function combineDateAndTime(isoDate: string | null, timeHm: string): string {
  const match = TIME_HM_RE.exec(timeHm.trim());
  const hours = match ? Number.parseInt(match[1]!, 10) : 12;
  const minutes = match ? Number.parseInt(match[2]!, 10) : 0;
  return (
    toHotelIsoDateTime(isoDate ?? todayHotelIso(), hours, minutes) ??
    `${isoDate ?? todayHotelIso()}T12:00:00+07:00`
  );
}

export function buildIndividualFormSchema(
  messages: IndividualFormValidationMessages,
  isFocPriceType: (priceTypeId: string) => boolean,
) {
  const guestRowSchema = z.object({
    id: Uuid.optional(),
    isRepresentative: z.boolean(),
    fullName: z.string().trim().min(1, messages.guestFullNameRequired).max(150),
    isAdult: z.boolean(),
    gender: Gender.nullable(),
    dob: z
      .string()
      .nullable()
      .refine((v) => !v || isValidIsoCalendarDate(v), messages.invalidDate),
    nationalityIso3: z.string().length(3).nullable(),
    idType: IdDocType.nullable(),
    idNumber: z.string().max(32),
    phone: z.string().max(32),
    email: z
      .string()
      .trim()
      .refine((v) => !v || z.string().email().safeParse(v).success, messages.invalidEmail),
    addressLine: z.string().max(300),
    ward: z.string().max(120),
    province: z.string().max(120),
    visaType: z.string().max(32),
    visaNumber: z.string().max(32),
    entryDate: z
      .string()
      .nullable()
      .refine((v) => !v || isValidIsoCalendarDate(v), messages.invalidDate),
    entryPort: z.string().max(120),
    entryPurpose: z.string().max(120),
    note: z.string().max(500),
  });

  return z
    .object({
      marketId: Uuid.nullable(),
      companyId: Uuid.nullable(),
      contactId: Uuid.nullable(),
      customerTypeId: Uuid.nullable(),
      provinceId: Uuid.nullable(),
      salePlaceId: Uuid.nullable(),
      groupName: z.string().max(200),
      groupCode: z.string().max(64),
      otaRef: z.string().max(64),
      bookerName: z.string().max(150),
      bookerPhone: z.string().max(32),
      bookerEmail: z
        .string()
        .trim()
        .refine((v) => !v || z.string().email().safeParse(v).success, messages.invalidEmail),
      fax: z.string().max(32),
      note: z.string().max(2000),

      arrivalDate: z
        .string()
        .nullable()
        .refine((v) => isValidIsoCalendarDate(v), messages.arrivalDateRequired),
      arrivalTime: z.string().regex(TIME_HM_RE, messages.invalidTime),
      departureDate: z
        .string()
        .nullable()
        .refine((v) => isValidIsoCalendarDate(v), messages.departureDateRequired),
      departureTime: z.string().regex(TIME_HM_RE, messages.invalidTime),
      roomClassId: z.string().uuid(messages.roomClassRequired),
      roomId: Uuid.nullable(),
      adults: z.number().int().min(0).max(20),
      children: z.number().int().min(0).max(20),
      breakfast: z.number().int().min(0).max(40),

      guests: z.array(guestRowSchema),

      paymentMethodId: z.string().uuid(messages.paymentMethodRequired),
      currency: z.enum(['VND', 'USD']),
      exchangeRate: z.number().int().min(1, messages.exchangeRateMin),
      priceTypeId: z.string().uuid(messages.priceTypeRequired),
      fixedPrice: z.boolean(),
      priceVnd: z.number().int().min(0).nullable(),
      priceUsd: z
        .string()
        .trim()
        .refine((v) => !v || USD_NONNEGATIVE_RE.test(v), messages.invalidUsd),
      discountPercent: z
        .number()
        .int()
        .min(0, messages.discountPercentRange)
        .max(100, messages.discountPercentRange),
      discountAmountVnd: z.number().int().min(0, messages.discountAmountMin),

      companyPaysRoom: z.boolean(),
      companyPaysService: z.boolean(),
      hidePriceOnInvoice: z.boolean(),
      confirmed: z.boolean(),
      checkInNow: z.boolean(),
      showGuestName: z.boolean(),
    })
    .superRefine((vals, ctx) => {
      if (
        isValidIsoCalendarDate(vals.arrivalDate) &&
        isValidIsoCalendarDate(vals.departureDate)
      ) {
        if (vals.departureDate < vals.arrivalDate) {
          ctx.addIssue({
            code: 'custom',
            path: ['departureDate'],
            message: messages.departureBeforeArrival,
          });
        } else if (
          vals.departureDate === vals.arrivalDate &&
          TIME_HM_RE.test(vals.arrivalTime) &&
          TIME_HM_RE.test(vals.departureTime) &&
          vals.departureTime < vals.arrivalTime
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['departureTime'],
            message: messages.departureTimeBeforeArrival,
          });
        }
      }

      if (vals.checkInNow && !vals.roomId) {
        ctx.addIssue({
          code: 'custom',
          path: ['roomId'],
          message: messages.checkInRequiresRoom,
        });
      }

      if (vals.guests.length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: ['guests'],
          message: messages.guestsRequired,
        });
      } else {
        const repCount = vals.guests.filter((g) => g.isRepresentative).length;
        if (repCount !== 1) {
          ctx.addIssue({
            code: 'custom',
            path: ['guests'],
            message: messages.representativeRequired,
          });
        }
      }

      const isFoc = isFocPriceType(vals.priceTypeId);
      if (!isFoc && vals.fixedPrice && (vals.priceVnd === null || vals.priceVnd < 0)) {
        ctx.addIssue({
          code: 'custom',
          path: ['priceVnd'],
          message: messages.fixedPriceRequired,
        });
      }
    });
}

export function toCreateIndividualPayload(
  values: IndividualReservationFormValues,
  options: { isFoc: boolean },
): CreateIndividualReservationRequest {
  const fixedPrice = options.isFoc ? false : values.fixedPrice;
  const priceVnd = fixedPrice ? values.priceVnd : null;
  const trimmedUsd = values.priceUsd.trim();
  const priceUsd = fixedPrice && trimmedUsd.length > 0 ? trimmedUsd : null;

  return CreateIndividualReservationRequest.parse({
    marketId: values.marketId,
    companyId: values.companyId,
    contactId: values.companyId ? values.contactId : null,
    customerTypeId: values.customerTypeId,
    provinceId: values.provinceId,
    salePlaceId: values.salePlaceId,
    groupName: nullableTrimmed(values.groupName),
    groupCode: nullableTrimmed(values.groupCode),
    otaRef: nullableTrimmed(values.otaRef),
    bookerName: nullableTrimmed(values.bookerName),
    bookerPhone: nullableTrimmed(values.bookerPhone),
    bookerEmail: nullableTrimmed(values.bookerEmail),
    fax: nullableTrimmed(values.fax),
    note: nullableTrimmed(values.note),

    paymentMethodId: values.paymentMethodId,
    currency: values.currency,
    exchangeRate: values.exchangeRate,
    companyPaysRoom: values.companyId ? values.companyPaysRoom : false,
    companyPaysService: values.companyId ? values.companyPaysService : false,
    hidePriceOnInvoice: values.hidePriceOnInvoice,
    showGuestName: values.showGuestName,
    confirmed: values.checkInNow ? true : values.confirmed,
    checkInNow: values.checkInNow,

    room: {
      roomClassId: values.roomClassId,
      roomId: values.roomId,
      arrivalAt: combineDateAndTime(values.arrivalDate, values.arrivalTime),
      departureAt: combineDateAndTime(values.departureDate, values.departureTime),
      adults: values.adults,
      children: values.children,
      breakfast: values.breakfast,
      priceTypeId: values.priceTypeId,
      fixedPrice,
      priceVnd,
      priceUsd,
      discountPercent: options.isFoc ? 0 : values.discountPercent,
      discountAmountVnd: options.isFoc ? 0 : values.discountAmountVnd,
      guests: values.guests.map((row) => ({
        isRepresentative: row.isRepresentative,
        guest: {
          ...(row.id ? { id: row.id } : {}),
          fullName: row.fullName.trim(),
          gender: row.gender,
          isAdult: row.isAdult,
          dob: row.dob && isValidIsoCalendarDate(row.dob) ? row.dob : null,
          nationalityIso3: row.nationalityIso3,
          idType: row.idType,
          idNumber: nullableTrimmed(row.idNumber),
          phone: nullableTrimmed(row.phone),
          email: nullableTrimmed(row.email),
          addressLine: nullableTrimmed(row.addressLine),
          ward: nullableTrimmed(row.ward),
          province: nullableTrimmed(row.province),
          visaType: nullableTrimmed(row.visaType),
          visaNumber: nullableTrimmed(row.visaNumber),
          entryDate: row.entryDate && isValidIsoCalendarDate(row.entryDate) ? row.entryDate : null,
          entryPort: nullableTrimmed(row.entryPort),
          entryPurpose: nullableTrimmed(row.entryPurpose),
          note: nullableTrimmed(row.note),
        },
      })),
    },
  });
}

export type IndividualTabKey = 'info' | 'guests' | 'pricing';

const INFO_FIELDS: ReadonlyArray<keyof IndividualReservationFormValues> = [
  'marketId',
  'companyId',
  'contactId',
  'customerTypeId',
  'provinceId',
  'salePlaceId',
  'groupName',
  'groupCode',
  'otaRef',
  'bookerName',
  'bookerPhone',
  'bookerEmail',
  'fax',
  'note',
  'arrivalDate',
  'arrivalTime',
  'departureDate',
  'departureTime',
  'roomClassId',
  'roomId',
  'adults',
  'children',
  'breakfast',
];

const PRICING_FIELDS: ReadonlyArray<keyof IndividualReservationFormValues> = [
  'paymentMethodId',
  'currency',
  'exchangeRate',
  'priceTypeId',
  'fixedPrice',
  'priceVnd',
  'priceUsd',
  'discountPercent',
  'discountAmountVnd',
];

export function countTabErrors(
  errors: FieldErrors<IndividualReservationFormValues>,
): Record<IndividualTabKey, number> {
  const infoCount = INFO_FIELDS.reduce((acc, field) => (errors[field] ? acc + 1 : acc), 0);
  const pricingCount = PRICING_FIELDS.reduce((acc, field) => (errors[field] ? acc + 1 : acc), 0);

  let guestsCount = 0;
  if (errors.guests) {
    if (errors.guests.message || errors.guests.root?.message) {
      guestsCount += 1;
    }
    if (Array.isArray(errors.guests)) {
      for (const rowErr of errors.guests) {
        if (rowErr && typeof rowErr === 'object') {
          guestsCount += Object.keys(rowErr).length;
        }
      }
    }
  }

  return { info: infoCount, guests: guestsCount, pricing: pricingCount };
}

export function guestToFormRow(
  guest: {
    id: string;
    fullName: string;
    gender: 'MALE' | 'FEMALE' | null;
    isAdult: boolean;
    dob: string | null;
    nationalityIso3: string | null;
    idType: 'CCCD' | 'CMND' | 'PASSPORT' | 'OTHER' | null;
    idNumber: string | null;
    phone: string | null;
    email: string | null;
    addressLine: string | null;
    ward: string | null;
    province: string | null;
    visaType: string | null;
    visaNumber: string | null;
    entryDate: string | null;
    entryPort: string | null;
    entryPurpose: string | null;
    note: string | null;
  },
  isRepresentative: boolean,
): GuestFormRow {
  return {
    id: guest.id,
    isRepresentative,
    fullName: guest.fullName,
    isAdult: guest.isAdult,
    gender: guest.gender,
    dob: guest.dob,
    nationalityIso3: guest.nationalityIso3 ?? 'VNM',
    idType: guest.idType ?? 'CCCD',
    idNumber: guest.idNumber ?? '',
    phone: guest.phone ?? '',
    email: guest.email ?? '',
    addressLine: guest.addressLine ?? '',
    ward: guest.ward ?? '',
    province: guest.province ?? '',
    visaType: guest.visaType ?? '',
    visaNumber: guest.visaNumber ?? '',
    entryDate: guest.entryDate,
    entryPort: guest.entryPort ?? '',
    entryPurpose: guest.entryPurpose ?? '',
    note: guest.note ?? '',
  };
}

export function formatStayDateRangeText(
  arrivalDate: string | null,
  departureDate: string | null,
): string {
  const from = isValidIsoCalendarDate(arrivalDate)
    ? toHotelDayjs(arrivalDate)?.format('DD/MM/YYYY') ?? ''
    : '';
  const to = isValidIsoCalendarDate(departureDate)
    ? toHotelDayjs(departureDate)?.format('DD/MM/YYYY') ?? ''
    : '';
  if (!from && !to) return '';
  return `${from} – ${to}`;
}

export function getFirstErrorTab(
  counts: Record<IndividualTabKey, number>,
  currentTab: IndividualTabKey,
): IndividualTabKey {
  if (counts[currentTab] > 0) return currentTab;
  if (counts.info > 0) return 'info';
  if (counts.guests > 0) return 'guests';
  if (counts.pricing > 0) return 'pricing';
  return currentTab;
}

export function getNationsSorted(
  nations: CatalogResponse['nations'],
  locale: 'vi' | 'en',
): CatalogResponse['nations'] {
  return [...nations].sort((a, b) => {
    if (a.iso3 === 'VNM') return -1;
    if (b.iso3 === 'VNM') return 1;
    const labelA = locale === 'en' ? a.nameEn : a.nameVi;
    const labelB = locale === 'en' ? b.nameEn : b.nameVi;
    return labelA.localeCompare(labelB, locale === 'en' ? 'en' : 'vi');
  });
}
