import {
  type CatalogResponse,
  CreateGroupReservationRequest,
  Gender,
  IdDocType,
  RoomGuestInput,
  Uuid,
} from '@tpn/contracts';
import { todayHotelIso, toHotelIsoDateTime } from '@tpn/ui';
import type { FieldErrors } from 'react-hook-form';
import { z } from 'zod';
import {
  type GuestFormRow,
  type ReservationPrefillQuery,
  computeReservationPricingSummary,
  isValidIsoCalendarDate,
} from './individual-reservation-schema';

const TIME_HM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const USD_NONNEGATIVE_RE = /^\d{1,10}(\.\d{1,2})?$/;

export interface GroupRoomLineFormValues {
  roomClassId: string;
  quantity: number;
  personsPerRoom: number;
  priceTypeId: string;
  fixedPrice: boolean;
  priceVnd: number | null;
  priceUsd: string;
  discountPercent: number;
  discountAmountVnd: number;
}

export interface GroupReservationFormValues {
  groupName: string;
  groupCode: string;
  companyId: string | null;
  contactId: string | null;
  customerTypeId: string | null;
  marketId: string | null;
  provinceId: string | null;
  salePlaceId: string | null;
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

  paymentMethodId: string;
  currency: 'VND' | 'USD';
  exchangeRate: number;

  lines: GroupRoomLineFormValues[];
  guests: GuestFormRow[];

  companyPaysRoom: boolean;
  companyPaysService: boolean;
  hidePriceOnInvoice: boolean;
  confirmed: boolean;
  showGuestName: boolean;
}

export function createEmptyGroupRoomLine(defaults?: {
  roomClassId?: string;
  priceTypeId?: string;
  personsPerRoom?: number;
}): GroupRoomLineFormValues {
  return {
    roomClassId: defaults?.roomClassId ?? '',
    quantity: 1,
    personsPerRoom: defaults?.personsPerRoom ?? 2,
    priceTypeId: defaults?.priceTypeId ?? '',
    fixedPrice: false,
    priceVnd: null,
    priceUsd: '',
    discountPercent: 0,
    discountAmountVnd: 0,
  };
}

export function createInitialGroupFormValues(
  prefill: ReservationPrefillQuery,
): GroupReservationFormValues {
  return {
    groupName: '',
    groupCode: '',
    companyId: null,
    contactId: null,
    customerTypeId: null,
    marketId: null,
    provinceId: null,
    salePlaceId: null,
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

    paymentMethodId: '',
    currency: 'VND',
    exchangeRate: 1,

    lines: [createEmptyGroupRoomLine({ roomClassId: prefill.roomClassId })],
    guests: [],

    companyPaysRoom: false,
    companyPaysService: false,
    hidePriceOnInvoice: false,
    confirmed: false,
    showGuestName: false,
  };
}

export interface GroupLinePricingSummary {
  unitNightVnd: number;
  perRoomSubtotalVnd: number;
  perRoomDiscountVnd: number;
  perRoomTotalVnd: number;
  lineSubtotalVnd: number;
  lineDiscountVnd: number;
  lineTotalVnd: number;
}

export function computeGroupLinePricing(
  line: GroupRoomLineFormValues,
  nights: number,
  catalog: CatalogResponse,
): GroupLinePricingSummary {
  const priceType = catalog.priceTypes.find((pt) => pt.id === line.priceTypeId);
  const isFoc = Boolean(priceType?.isFoc);
  const roomClass = catalog.roomClasses.find((rc) => rc.id === line.roomClassId);
  const qty = Math.max(0, Math.trunc(line.quantity || 0));
  const safeNights = Math.max(0, Math.trunc(nights || 0));

  if (isFoc || !roomClass || safeNights === 0) {
    return {
      unitNightVnd: 0,
      perRoomSubtotalVnd: 0,
      perRoomDiscountVnd: 0,
      perRoomTotalVnd: 0,
      lineSubtotalVnd: 0,
      lineDiscountVnd: 0,
      lineTotalVnd: 0,
    };
  }

  const unitNightVnd = line.fixedPrice
    ? Math.max(0, Math.trunc(line.priceVnd ?? roomClass.rackRateVnd))
    : roomClass.rackRateVnd;

  const quoteTotalVnd = Number(BigInt(unitNightVnd) * BigInt(safeNights));
  const perRoom = computeReservationPricingSummary({
    quoteTotalVnd,
    isFoc: false,
    discountPercent: line.discountPercent,
    discountAmountVnd: line.discountAmountVnd,
  });

  return {
    unitNightVnd,
    perRoomSubtotalVnd: perRoom.subtotalVnd,
    perRoomDiscountVnd: perRoom.totalDiscountVnd,
    perRoomTotalVnd: perRoom.totalVnd,
    lineSubtotalVnd: Number(BigInt(perRoom.subtotalVnd) * BigInt(qty)),
    lineDiscountVnd: Number(BigInt(perRoom.totalDiscountVnd) * BigInt(qty)),
    lineTotalVnd: Number(BigInt(perRoom.totalVnd) * BigInt(qty)),
  };
}

export interface GroupTotalsSummary {
  totalRooms: number;
  subtotalVnd: number;
  totalDiscountVnd: number;
  totalVnd: number;
}

export function computeGroupTotalsSummary(
  lines: readonly GroupRoomLineFormValues[],
  nights: number,
  catalog: CatalogResponse,
): GroupTotalsSummary {
  let totalRooms = 0;
  let subtotal = BigInt(0);
  let totalDiscount = BigInt(0);
  let total = BigInt(0);

  for (const line of lines) {
    totalRooms += Math.max(0, Math.trunc(line.quantity || 0));
    const lp = computeGroupLinePricing(line, nights, catalog);
    subtotal += BigInt(lp.lineSubtotalVnd);
    totalDiscount += BigInt(lp.lineDiscountVnd);
    total += BigInt(lp.lineTotalVnd);
  }

  return {
    totalRooms,
    subtotalVnd: Number(subtotal),
    totalDiscountVnd: Number(totalDiscount),
    totalVnd: Number(total),
  };
}

export interface GroupFormValidationMessages {
  groupNameRequired: string;
  arrivalDateRequired: string;
  departureDateRequired: string;
  departureBeforeArrival: string;
  departureTimeBeforeArrival: string;
  invalidTime: string;
  paymentMethodRequired: string;
  exchangeRateMin: string;
  linesRequired: string;
  lineClassRequired: string;
  lineQuantityRange: string;
  linePersonsRange: string;
  linePriceTypeRequired: string;
  lineFixedPriceRequired: string;
  invalidUsd: string;
  discountPercentRange: string;
  discountAmountMin: string;
  guestFullNameRequired: string;
  representativeMaxOne: string;
  invalidEmail: string;
  invalidDate: string;
}

export function buildGroupFormSchema(
  messages: GroupFormValidationMessages,
  isFocPriceType: (priceTypeId: string) => boolean,
) {
  const lineSchema = z
    .object({
      roomClassId: z.string().uuid(messages.lineClassRequired),
      quantity: z.number().int().min(1, messages.lineQuantityRange).max(50, messages.lineQuantityRange),
      personsPerRoom: z
        .number()
        .int()
        .min(1, messages.linePersonsRange)
        .max(10, messages.linePersonsRange),
      priceTypeId: z.string().uuid(messages.linePriceTypeRequired),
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
    })
    .superRefine((line, ctx) => {
      const isFoc = isFocPriceType(line.priceTypeId);
      if (!isFoc && line.fixedPrice && (line.priceVnd === null || line.priceVnd < 0)) {
        ctx.addIssue({
          code: 'custom',
          path: ['priceVnd'],
          message: messages.lineFixedPriceRequired,
        });
      }
    });

  const guestSchema = z.object({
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
      groupName: z.string().trim().min(1, messages.groupNameRequired).max(200),
      groupCode: z.string().max(64),
      companyId: Uuid.nullable(),
      contactId: Uuid.nullable(),
      customerTypeId: Uuid.nullable(),
      marketId: Uuid.nullable(),
      provinceId: Uuid.nullable(),
      salePlaceId: Uuid.nullable(),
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

      paymentMethodId: z.string().uuid(messages.paymentMethodRequired),
      currency: z.enum(['VND', 'USD']),
      exchangeRate: z.number().int().min(1, messages.exchangeRateMin),

      lines: z.array(lineSchema).min(1, messages.linesRequired),
      guests: z.array(guestSchema),

      companyPaysRoom: z.boolean(),
      companyPaysService: z.boolean(),
      hidePriceOnInvoice: z.boolean(),
      confirmed: z.boolean(),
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
          vals.departureTime <= vals.arrivalTime
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['departureTime'],
            message: messages.departureTimeBeforeArrival,
          });
        }
      }

      if (vals.guests.filter((g) => g.isRepresentative).length > 1) {
        ctx.addIssue({
          code: 'custom',
          path: ['guests'],
          message: messages.representativeMaxOne,
        });
      }
    });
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

export function toCreateGroupPayload(
  values: GroupReservationFormValues,
  isFocPriceType: (priceTypeId: string) => boolean,
): CreateGroupReservationRequest {
  return CreateGroupReservationRequest.parse({
    groupName: values.groupName.trim(),
    groupCode: nullableTrimmed(values.groupCode),
    companyId: values.companyId,
    contactId: values.companyId ? values.contactId : null,
    customerTypeId: values.customerTypeId,
    marketId: values.marketId,
    provinceId: values.provinceId,
    salePlaceId: values.salePlaceId,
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
    confirmed: values.confirmed,

    arrivalAt: combineDateAndTime(values.arrivalDate, values.arrivalTime),
    departureAt: combineDateAndTime(values.departureDate, values.departureTime),

    lines: values.lines.map((line) => {
      const isFoc = isFocPriceType(line.priceTypeId);
      const fixedPrice = isFoc ? false : line.fixedPrice;
      const trimmedUsd = line.priceUsd.trim();
      return {
        roomClassId: line.roomClassId,
        quantity: line.quantity,
        personsPerRoom: line.personsPerRoom,
        priceTypeId: line.priceTypeId,
        fixedPrice,
        priceVnd: fixedPrice ? line.priceVnd : null,
        priceUsd: fixedPrice && trimmedUsd.length > 0 ? trimmedUsd : null,
        discountPercent: isFoc ? 0 : line.discountPercent,
        discountAmountVnd: isFoc ? 0 : line.discountAmountVnd,
      };
    }),
  });
}

export function toRoomGuestInputs(guests: readonly GuestFormRow[]): z.input<typeof RoomGuestInput>[] {
  return guests.map((row) => ({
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
  }));
}

export type GroupTabKey = 'info' | 'rooms' | 'guests';

const GROUP_INFO_FIELDS: ReadonlyArray<keyof GroupReservationFormValues> = [
  'groupName',
  'groupCode',
  'companyId',
  'contactId',
  'customerTypeId',
  'marketId',
  'provinceId',
  'salePlaceId',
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
  'paymentMethodId',
  'currency',
  'exchangeRate',
];

export function countGroupTabErrors(
  errors: FieldErrors<GroupReservationFormValues>,
): Record<GroupTabKey, number> {
  const infoCount = GROUP_INFO_FIELDS.reduce((acc, field) => (errors[field] ? acc + 1 : acc), 0);

  let roomsCount = 0;
  if (errors.lines) {
    if (errors.lines.message || errors.lines.root?.message) {
      roomsCount += 1;
    }
    if (Array.isArray(errors.lines)) {
      for (const rowErr of errors.lines) {
        if (rowErr && typeof rowErr === 'object') {
          roomsCount += Object.keys(rowErr).length;
        }
      }
    }
  }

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

  return { info: infoCount, rooms: roomsCount, guests: guestsCount };
}

export function getFirstGroupErrorTab(
  counts: Record<GroupTabKey, number>,
  currentTab: GroupTabKey,
): GroupTabKey {
  if (counts[currentTab] > 0) return currentTab;
  if (counts.info > 0) return 'info';
  if (counts.rooms > 0) return 'rooms';
  if (counts.guests > 0) return 'guests';
  return currentTab;
}
