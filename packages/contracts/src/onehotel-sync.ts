import { z } from 'zod';
import { IsoDate, IsoDateTime, Uuid } from './common';

/**
 * One Hotel (legacy PMS, gialinh.onehotelonline.com) future-booking sync — docs/design/06-sync-onehotel.md.
 * Flow: web page -> Chrome extension (fetches + parses One Hotel HTML with the user's own cookie session)
 * -> web page -> these endpoints. Only bookings arriving on/after the sync date are imported;
 * KBTT (portal) data always wins on conflicts.
 */

/** One room assignment of a booking, merged from RoomState grid cells (contiguous nights). */
export const OneHotelAssignment = z.object({
  cellId: z.string().min(1), // grid `id`/`resid` of the first cell (room-level key for groups)
  roomNumber: z.string().min(1), // grid data-code
  from: IsoDate, // first night (data-date-string)
  nights: z.number().int().min(1), // sum of colspans
  statusClass: z.string(), // raw grid CSS class, e.g. 'bg-purple' (mapped by the API)
  resStatus: z.string().nullable(), // raw `res-status` attribute
});
export type OneHotelAssignment = z.infer<typeof OneHotelAssignment>;

/** One row of BookingHistory joined with its grid assignments. Money in VND (integer đồng). */
export const OneHotelBooking = z.object({
  reservationId: z.string().min(1), // row attribute `reservationid`
  code: z.string().min(1), // RSV, e.g. W031448 / G003021
  groupCode: z.string().nullable(),
  createdDate: IsoDate.nullable(),
  createdBy: z.string().nullable(),
  company: z.string().nullable(),
  guestName: z.string().nullable(),
  bookerName: z.string().nullable(),
  arrivalDate: IsoDate,
  departureDate: IsoDate,
  roomCount: z.number().int().min(0),
  nights: z.number().int().min(0),
  rate: z.number().int().nullable(), // "Giá phòng" per night, VND
  amount: z.number().int().nullable(), // "Tiền phòng", VND
  status: z.string(), // e.g. "Đã xếp phòng", "Chưa xếp phòng"
  hasDeposit: z.boolean(),
  currency: z.string(),
  roomClassName: z.string().nullable(),
  note: z.string().nullable(),
  assignments: z.array(OneHotelAssignment),
});
export type OneHotelBooking = z.infer<typeof OneHotelBooking>;

export const OneHotelSyncRunStatus = z.enum(['RUNNING', 'SUCCESS', 'FAILED']);

/** POST /onehotel-sync/runs */
export const OneHotelSyncRunStartRequest = z
  .object({ trigger: z.enum(['AUTO', 'MANUAL']), syncFrom: IsoDate })
  .strict();
export type OneHotelSyncRunStartRequest = z.infer<typeof OneHotelSyncRunStartRequest>;

export const OneHotelSyncRun = z.object({
  id: Uuid,
  trigger: z.enum(['AUTO', 'MANUAL']),
  status: OneHotelSyncRunStatus,
  syncFrom: IsoDate,
  startedAt: IsoDateTime,
  finishedAt: IsoDateTime.nullable(),
  startedByName: z.string().nullable(),
  received: z.number().int(),
  created: z.number().int(),
  updated: z.number().int(),
  cancelled: z.number().int(), // OH-imported reservations no longer present in One Hotel
  skipped: z.number().int(),
  error: z.string().nullable(),
});
export type OneHotelSyncRun = z.infer<typeof OneHotelSyncRun>;

/** POST /onehotel-sync/runs/:id/batches — max 200 bookings per call. */
export const OneHotelSyncBatchRequest = z
  .object({ bookings: z.array(OneHotelBooking).max(200) })
  .strict();
export type OneHotelSyncBatchRequest = z.infer<typeof OneHotelSyncBatchRequest>;
export const OneHotelSkipReason = z.enum([
  'KBTT_CONFLICT', // room/night already held by a portal (KBTT) stay — KBTT wins
  'ROOM_CONFLICT', // held by a manually created stay
  'UNKNOWN_ROOM',
  'NO_ASSIGNMENT', // booking has no room assigned in One Hotel
  'BEFORE_SYNC_FROM',
  'INVALID',
]);
export const OneHotelSyncBatchResponse = z.object({
  received: z.number().int(),
  created: z.number().int(),
  updated: z.number().int(),
  skipped: z.array(z.object({ code: z.string(), roomNumber: z.string().nullable(), reason: OneHotelSkipReason })),
});
export type OneHotelSyncBatchResponse = z.infer<typeof OneHotelSyncBatchResponse>;

/** POST /onehotel-sync/runs/:id/finish — `complete` = every booking from syncFrom was sent (enables cancellation of missing ones). */
export const OneHotelSyncFinishRequest = z
  .object({ status: z.enum(['SUCCESS', 'FAILED']), complete: z.boolean().default(false), error: z.string().max(500).optional() })
  .strict();
export type OneHotelSyncFinishRequest = z.infer<typeof OneHotelSyncFinishRequest>;

/** GET /onehotel-sync/status */
export const OneHotelSyncStatus = z.object({
  lastRun: OneHotelSyncRun.nullable(),
  lastSuccessAt: IsoDateTime.nullable(),
  /** Business date (Asia/Ho_Chi_Minh) of "today": bookings arriving on/after it are imported. */
  syncFrom: IsoDate,
  intervalMinutes: z.number().int(), // 60
  activeImported: z.number().int(), // OH reservations currently active
});
export type OneHotelSyncStatus = z.infer<typeof OneHotelSyncStatus>;

/** Extension bridge additions (same postMessage channel as KBTT; see portal-sync.ts). */
export const OneHotelExtRequest = z.discriminatedUnion('type', [
  z.object({ type: z.literal('OH_PING') }),
  /** Returns every booking with arrival in [dateFrom, dateTo], joined with grid assignments. */
  z.object({ type: z.literal('OH_FETCH'), dateFrom: IsoDate, dateTo: IsoDate }),
  z.object({ type: z.literal('OH_OPEN_LOGIN') }),
]);
export type OneHotelExtRequest = z.infer<typeof OneHotelExtRequest>;
export const OneHotelExtResponse = z.union([
  z.object({ ok: z.literal(true), loggedIn: z.boolean() }),
  z.object({ ok: z.literal(true), bookings: z.array(OneHotelBooking) }),
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.enum(['NOT_LOGGED_IN', 'PORTAL_ERROR', 'PARSE_ERROR', 'TIMEOUT']), message: z.string().optional() }),
]);
export type OneHotelExtResponse = z.infer<typeof OneHotelExtResponse>;
