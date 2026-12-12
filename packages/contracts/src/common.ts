import { z } from 'zod';

/** API base path. All endpoints below are relative to this. */
export const API_PREFIX = '/api/v1';

/** Money in VND: integer number of đồng (never float). */
export const Vnd = z.number().int().min(-1_000_000_000_000).max(1_000_000_000_000);
/** Money in USD: decimal string with up to 2 fraction digits, e.g. "45.50". */
export const Usd = z.string().regex(/^-?\d{1,10}(\.\d{1,2})?$/);
/** Calendar date in hotel timezone (Asia/Ho_Chi_Minh), ISO "YYYY-MM-DD". */
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** Timestamp, ISO 8601 with offset, e.g. "2026-12-13T14:00:00+07:00". */
export const IsoDateTime = z.string().datetime({ offset: true });
export const Uuid = z.string().uuid();

export const CurrencyCode = z.enum(['VND', 'USD']);
export type CurrencyCode = z.infer<typeof CurrencyCode>;

/** Persisted lifecycle status of one booked room (SRS §6). */
export const ReservationRoomStatus = z.enum([
  'TENTATIVE',
  'CONFIRMED',
  'IN_HOUSE',
  'CHECKED_OUT',
  'CANCELLED',
  'NO_SHOW',
]);
export type ReservationRoomStatus = z.infer<typeof ReservationRoomStatus>;

/**
 * Display status on the front-desk board (legacy legend). Derived, never stored:
 * DEPOSITED = confirmed + active deposit; EXP_ARRIVAL = arrival today, not checked in;
 * EXP_DEPARTURE = in house, departure today; LATE_CHECKED_OUT = checked out after standard time;
 * FOC = price type is free of charge; LOCK = room locked/out of order.
 */
export const BoardStatus = z.enum([
  'CONFIRMED',
  'TENTATIVE',
  'DEPOSITED',
  'EXP_ARRIVAL',
  'NO_SHOW',
  'FOC',
  'IN_HOUSE',
  'EXP_DEPARTURE',
  'CHECKED_OUT',
  'LATE_CHECKED_OUT',
  'LOCK',
]);
export type BoardStatus = z.infer<typeof BoardStatus>;

export const HousekeepingStatus = z.enum(['CLEAN', 'DIRTY', 'CLEANING', 'OUT_OF_ORDER', 'REPAIR', 'LOCKED']);
export type HousekeepingStatus = z.infer<typeof HousekeepingStatus>;

export const ReservationKind = z.enum(['INDIVIDUAL', 'GROUP']);
export type ReservationKind = z.infer<typeof ReservationKind>;

export const Gender = z.enum(['MALE', 'FEMALE']);
export const IdDocType = z.enum(['CCCD', 'CMND', 'PASSPORT', 'OTHER']);

/** Standard error body for every non-2xx response. */
export const ApiError = z.object({
  code: z.string(), // e.g. ROOM_OVERLAP, VALIDATION_ERROR, NOT_FOUND, UNAUTHENTICATED, BUSINESS_RULE
  message: z.string(), // human readable (vi)
  details: z.unknown().optional(),
});
export type ApiError = z.infer<typeof ApiError>;

export const PageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
});
export const page = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ items: z.array(item), total: z.number().int(), page: z.number().int(), pageSize: z.number().int() });
