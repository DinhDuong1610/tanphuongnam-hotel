import {
  AssignRoomRequest,
  IsoDate,
  ReservationRoom,
  UpdateReservationRoomRequest,
  Uuid,
} from '@tpn/contracts';
import { z } from 'zod';

// Mirrored from apps/api/src/reservations/stay.schemas.ts until promoted to @tpn/contracts.

function isValidIsoCalendarDate(value: string): boolean {
  const [yRaw, mRaw, dRaw] = value.split('-');
  const y = Number(yRaw);
  const m = Number(mRaw);
  const d = Number(dRaw);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const StaySelectionSchema = z
  .object({
    reservationRoomIds: z.array(Uuid).min(1).max(100).optional(),
    reservationId: Uuid.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.reservationId) !== Boolean(v.reservationRoomIds), {
    message: 'Supply either reservationId or reservationRoomIds',
  });
export type StaySelectionInput = z.infer<typeof StaySelectionSchema>;

export const StayItemsResponseSchema = z.object({
  items: z.array(ReservationRoom),
});
export type StayItemsResponse = z.infer<typeof StayItemsResponseSchema>;

export const MoveRoomRequestSchema = AssignRoomRequest.extend({
  reason: z.string().trim().min(1).max(500),
  allowDifferentClass: z.boolean().default(false),
}).strict();
export type MoveRoomInput = z.input<typeof MoveRoomRequestSchema>;

export const StayRoomUpdateSchema = UpdateReservationRoomRequest.extend({
  priceFromDate: IsoDate.refine(isValidIsoCalendarDate, 'Invalid calendar date').optional(),
}).strict();
export type StayRoomUpdateInput = z.input<typeof StayRoomUpdateSchema>;

export type StayAction = 'check-in' | 'check-out' | 'restore-check-in' | 'revert-check-in';
