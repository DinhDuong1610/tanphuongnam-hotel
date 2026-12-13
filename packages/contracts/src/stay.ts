import { z } from "zod";
import {
  CurrencyCode,
  HousekeepingStatus,
  IsoDate,
  IsoDateTime,
  ReservationKind,
  ReservationRoomStatus,
  Uuid,
  Vnd,
} from "./common";
import {
  AssignRoomRequest,
  ReservationRoom,
  UpdateReservationRoomRequest,
} from "./reservation";

// Round-trip the calendar date without depending on the process timezone.
const calendarDate = IsoDate.refine(
  (value) => {
    const date = new Date(`${value}T00:00:00Z`);
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  },
  { message: "Invalid calendar date" },
);

export const StaySelection = z
  .object({
    reservationRoomIds: z.array(Uuid).min(1).max(100).optional(),
    reservationId: Uuid.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.reservationId) !== Boolean(v.reservationRoomIds), {
    message: "Supply either reservationId or reservationRoomIds",
  });
export type StaySelection = z.infer<typeof StaySelection>;
export const MoveRoomRequest = AssignRoomRequest.extend({
  reason: z.string().trim().min(1).max(500),
  allowDifferentClass: z.boolean().default(false),
}).strict();
export type MoveRoomRequest = z.infer<typeof MoveRoomRequest>;
export const StayRoomUpdate = UpdateReservationRoomRequest.extend({
  priceFromDate: calendarDate.optional(),
}).strict();
export type StayRoomUpdate = z.infer<typeof StayRoomUpdate>;
export const StayBulkResponse = z.object({ items: z.array(ReservationRoom) });
export type StayBulkResponse = z.infer<typeof StayBulkResponse>;

/** GET /stays. Date is the hotel calendar day; in-house includes every occupied room. */
export const StayListQuery = z
  .object({
    mode: z.enum(["arrivals", "departures", "in-house"]),
    date: calendarDate,
    q: z.string().trim().max(200).optional(),
    roomId: Uuid.optional(),
    reservationId: Uuid.optional(),
  })
  .strict();
export type StayListQuery = z.infer<typeof StayListQuery>;
export const StayRow = z.object({
  reservationId: Uuid,
  code: z.string(),
  kind: ReservationKind,
  groupName: z.string().nullable(),
  reservationRoomId: Uuid,
  status: ReservationRoomStatus,
  roomId: Uuid.nullable(),
  roomNumber: z.string().nullable(),
  roomClassCode: z.string(),
  hkStatus: HousekeepingStatus.nullable(),
  arrivalAt: IsoDateTime,
  departureAt: IsoDateTime,
  nights: z.number().int(),
  guestName: z.string().nullable(),
  companyName: z.string().nullable(),
  currency: CurrencyCode,
  totalVnd: Vnd,
  depositVnd: Vnd,
  paidVnd: Vnd,
  remainingVnd: Vnd,
  note: z.string().nullable(),
});
export type StayRow = z.infer<typeof StayRow>;
export const StayListResponse = z.object({ items: z.array(StayRow) });
export type StayListResponse = z.infer<typeof StayListResponse>;
