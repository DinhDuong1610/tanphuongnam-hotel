import { z } from 'zod';
import { BoardStatus, HousekeepingStatus, IsoDate, IsoDateTime, ReservationKind, Uuid } from './common';

/** GET /frontdesk/board?from=YYYY-MM-DD&days=14|21|31 */
export const BoardQuery = z.object({
  from: IsoDate,
  days: z.coerce.number().int().refine((d) => [14, 21, 31].includes(d), 'days must be 14, 21 or 31'),
});
export type BoardQuery = z.infer<typeof BoardQuery>;

export const BoardRoom = z.object({
  roomId: Uuid,
  number: z.string(),
  roomClassCode: z.string(),
  roomClassName: z.string(),
  floor: z.number().int(),
  isVirtual: z.boolean(),
  hkStatus: HousekeepingStatus,
});

/** One booked room drawn as a bar. Clipped to the visible window by the UI, not the API. */
export const BoardSegment = z.object({
  reservationRoomId: Uuid,
  reservationId: Uuid,
  reservationCode: z.string(), // W032127 / B000002
  kind: ReservationKind,
  roomId: Uuid,
  arrivalAt: IsoDateTime,
  departureAt: IsoDateTime,
  status: BoardStatus,
  label: z.string(), // guest name or group name (respects showGuestName flag)
  groupName: z.string().nullable(),
  companyName: z.string().nullable(),
  otaRef: z.string().nullable(),
  adults: z.number().int(),
  children: z.number().int(),
});
export type BoardSegment = z.infer<typeof BoardSegment>;

export const BoardResponse = z.object({
  from: IsoDate,
  days: z.number().int(),
  rooms: z.array(BoardRoom),
  segments: z.array(BoardSegment),
  /** Counters for the legend, computed for "today" in hotel timezone. */
  counters: z.record(BoardStatus, z.number().int()).and(z.object({ EMPTY: z.number().int() })),
  /** Reservations without an assigned room in the window (shown in a side list). */
  unassigned: z.array(BoardSegment.omit({ roomId: true }).extend({ roomClassCode: z.string() })),
});
export type BoardResponse = z.infer<typeof BoardResponse>;
