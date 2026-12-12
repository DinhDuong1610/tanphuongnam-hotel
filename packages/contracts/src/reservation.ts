import { z } from 'zod';
import {
  CurrencyCode,
  Gender,
  IdDocType,
  IsoDate,
  IsoDateTime,
  ReservationKind,
  ReservationRoomStatus,
  Usd,
  Uuid,
  Vnd,
  page,
} from './common';

/* ---------- Guests (SRS F3 + F12 residence-declaration fields) ---------- */
export const GuestInput = z.object({
  id: Uuid.optional(), // reuse an existing guest profile
  fullName: z.string().min(1).max(150),
  gender: Gender.nullable().default(null),
  isAdult: z.boolean().default(true),
  dob: IsoDate.nullable().default(null),
  nationalityIso3: z.string().length(3).nullable().default(null),
  idType: IdDocType.nullable().default(null),
  idNumber: z.string().max(32).nullable().default(null),
  phone: z.string().max(32).nullable().default(null),
  email: z.string().email().nullable().default(null),
  // residence declaration — Vietnamese citizens
  addressLine: z.string().max(300).nullable().default(null),
  ward: z.string().max(120).nullable().default(null),
  province: z.string().max(120).nullable().default(null),
  // residence declaration — foreigners
  visaType: z.string().max(32).nullable().default(null),
  visaNumber: z.string().max(32).nullable().default(null),
  entryDate: IsoDate.nullable().default(null),
  entryPort: z.string().max(120).nullable().default(null),
  entryPurpose: z.string().max(120).nullable().default(null),
  note: z.string().max(500).nullable().default(null),
});
export type GuestInput = z.infer<typeof GuestInput>;
export const Guest = GuestInput.required({ id: true });
export type Guest = z.infer<typeof Guest>;

export const RoomGuestInput = z.object({ guest: GuestInput, isRepresentative: z.boolean().default(false) });

/** GET /guests?q= — search by name / id number / phone (max 20) */
export const GuestSearchResponse = z.object({ items: z.array(Guest) });

/* ---------- Shared header fields ---------- */
const ReservationHeader = z.object({
  companyId: Uuid.nullable().default(null),
  contactId: Uuid.nullable().default(null),
  customerTypeId: Uuid.nullable().default(null),
  marketId: Uuid.nullable().default(null),
  provinceId: Uuid.nullable().default(null),
  salePlaceId: Uuid.nullable().default(null),
  bookerName: z.string().max(150).nullable().default(null),
  bookerPhone: z.string().max(32).nullable().default(null),
  bookerEmail: z.string().email().nullable().default(null),
  fax: z.string().max(32).nullable().default(null),
  groupCode: z.string().max(64).nullable().default(null),
  groupName: z.string().max(200).nullable().default(null),
  otaRef: z.string().max(64).nullable().default(null),
  paymentMethodId: Uuid,
  currency: CurrencyCode.default('VND'),
  exchangeRate: Vnd.min(1).default(1), // VND per 1 unit of currency
  companyPaysRoom: z.boolean().default(false),
  companyPaysService: z.boolean().default(false),
  hidePriceOnInvoice: z.boolean().default(false),
  showGuestName: z.boolean().default(true),
  confirmed: z.boolean().default(false),
  note: z.string().max(2000).nullable().default(null),
});

/** Per-room pricing: priceVnd overrides the room-class rack rate for every night when fixedPrice=true. */
const RoomPricing = z.object({
  priceTypeId: Uuid,
  fixedPrice: z.boolean().default(false),
  priceVnd: Vnd.min(0).nullable().default(null),
  priceUsd: Usd.nullable().default(null),
  discountPercent: z.number().int().min(0).max(100).default(0),
  discountAmountVnd: Vnd.min(0).default(0),
});

/* ---------- Individual reservation (POST /reservations/individual) ---------- */
export const CreateIndividualReservationRequest = ReservationHeader.extend({
  room: RoomPricing.extend({
    roomClassId: Uuid,
    roomId: Uuid.nullable().default(null),
    arrivalAt: IsoDateTime,
    departureAt: IsoDateTime,
    adults: z.number().int().min(0).max(20).default(2),
    children: z.number().int().min(0).max(20).default(0),
    breakfast: z.number().int().min(0).max(40).default(0),
    guests: z.array(RoomGuestInput).default([]),
  }),
  checkInNow: z.boolean().default(false),
});
export type CreateIndividualReservationRequest = z.infer<typeof CreateIndividualReservationRequest>;

/* ---------- Group reservation (POST /reservations/group) ---------- */
export const CreateGroupReservationRequest = ReservationHeader.extend({
  groupName: z.string().min(1).max(200),
  arrivalAt: IsoDateTime,
  departureAt: IsoDateTime,
  lines: z
    .array(
      RoomPricing.extend({
        roomClassId: Uuid,
        quantity: z.number().int().min(1).max(50),
        personsPerRoom: z.number().int().min(1).max(10).default(2),
      }),
    )
    .min(1),
});
export type CreateGroupReservationRequest = z.infer<typeof CreateGroupReservationRequest>;

/* ---------- Read models ---------- */
export const RoomNight = z.object({ id: Uuid, stayDate: IsoDate, priceVnd: Vnd, priceUsd: Usd, source: z.enum(['RACK', 'MANUAL']) });

export const ReservationRoom = z.object({
  id: Uuid,
  roomClassId: Uuid,
  roomClassCode: z.string(),
  roomId: Uuid.nullable(),
  roomNumber: z.string().nullable(),
  arrivalAt: IsoDateTime,
  departureAt: IsoDateTime,
  nights: z.number().int(),
  adults: z.number().int(),
  children: z.number().int(),
  breakfast: z.number().int(),
  priceTypeId: Uuid,
  fixedPrice: z.boolean(),
  discountPercent: z.number().int(),
  discountAmountVnd: Vnd,
  status: ReservationRoomStatus,
  checkedInAt: IsoDateTime.nullable(),
  checkedOutAt: IsoDateTime.nullable(),
  roomNights: z.array(RoomNight),
  totalVnd: Vnd, // sum(nights) - discount
  depositVnd: Vnd, // active deposits allocated to this room
  paidVnd: Vnd,
  remainingVnd: Vnd,
  guests: z.array(z.object({ guest: Guest, isRepresentative: z.boolean() })),
});
export type ReservationRoom = z.infer<typeof ReservationRoom>;

export const Reservation = ReservationHeader.extend({
  id: Uuid,
  code: z.string(),
  kind: ReservationKind,
  createdAt: IsoDateTime,
  createdBy: z.string(),
  rooms: z.array(ReservationRoom),
});
export type Reservation = z.infer<typeof Reservation>;

/** PATCH /reservations/:id — header fields only; rooms via dedicated endpoints. */
export const UpdateReservationRequest = ReservationHeader.partial();

/** PATCH /reservation-rooms/:rid — dates, class, occupancy, pricing, guests. 409 ROOM_OVERLAP on conflict. */
export const UpdateReservationRoomRequest = RoomPricing.partial().extend({
  roomClassId: Uuid.optional(),
  arrivalAt: IsoDateTime.optional(),
  departureAt: IsoDateTime.optional(),
  adults: z.number().int().min(0).optional(),
  children: z.number().int().min(0).optional(),
  breakfast: z.number().int().min(0).optional(),
  guests: z.array(RoomGuestInput).optional(),
});

/** POST /reservations/:id/rooms/:rid/assign  { roomId } ; POST /reservations/:id/auto-assign → Reservation */
export const AssignRoomRequest = z.object({ roomId: Uuid });

/** POST /reservation-rooms/:rid/cancel, POST /reservations/:id/cancel */
export const CancelRequest = z.object({ reason: z.string().max(500).optional() });

/* ---------- Search (GET /reservations) — SRS F5 ---------- */
export const ReservationSearchQuery = z.object({
  arrivalFrom: IsoDate.optional(),
  arrivalTo: IsoDate.optional(),
  departureFrom: IsoDate.optional(),
  departureTo: IsoDate.optional(),
  createdFrom: IsoDate.optional(),
  createdTo: IsoDate.optional(),
  code: z.string().optional(),
  groupCode: z.string().optional(),
  groupName: z.string().optional(),
  guestName: z.string().optional(),
  bookerName: z.string().optional(),
  state: z.array(z.enum(['UNASSIGNED', 'ASSIGNED', 'CANCELLED', 'CHECKED_OUT'])).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
});
export const ReservationSearchRow = z.object({
  reservationId: Uuid,
  reservationRoomId: Uuid,
  code: z.string(),
  groupCode: z.string().nullable(),
  createdAt: IsoDateTime,
  createdBy: z.string(),
  companyName: z.string().nullable(),
  guestName: z.string().nullable(),
  bookerName: z.string().nullable(),
  arrivalAt: IsoDateTime,
  departureAt: IsoDateTime,
  roomNumber: z.string().nullable(),
  nights: z.number().int(),
  priceVnd: Vnd,
  totalVnd: Vnd,
  status: ReservationRoomStatus,
  hasDeposit: z.boolean(),
  currency: CurrencyCode,
  roomClassCode: z.string(),
  note: z.string().nullable(),
});
export const ReservationSearchResponse = page(ReservationSearchRow);

/* ---------- Availability & pricing (SRS F6, F10) ---------- */
/** GET /availability?from=YYYY-MM-DD&to=YYYY-MM-DD[&roomClassId] (to = departure date, exclusive) */
export const AvailabilityQuery = z.object({ from: IsoDate, to: IsoDate, roomClassId: Uuid.optional() });
export const AvailabilityResponse = z.object({
  byClass: z.array(
    z.object({ roomClassId: Uuid, code: z.string(), name: z.string(), total: z.number().int(), free: z.number().int(), rackRateVnd: Vnd }),
  ),
  freeRooms: z.array(z.object({ roomId: Uuid, number: z.string(), roomClassCode: z.string(), floor: z.number().int() })),
});

/** GET /pricing/quote?roomClassId&from&to[&priceTypeId] — nightly prices from current rack rate (FOC → 0). */
export const PriceQuoteResponse = z.object({
  nights: z.array(z.object({ stayDate: IsoDate, priceVnd: Vnd, priceUsd: Usd })),
  totalVnd: Vnd,
});
