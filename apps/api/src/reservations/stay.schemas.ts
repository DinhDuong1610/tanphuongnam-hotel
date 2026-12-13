import {
  AssignRoomRequest,
  IsoDate,
  Uuid,
  UpdateReservationRoomRequest,
} from "@tpn/contracts";
import { z } from "zod";
import { validDate } from "./reservation.helpers";

// API-local extensions until the shared contracts acquire stay mutation payloads.
export const StaySelection = z
  .object({
    reservationRoomIds: z.array(Uuid).min(1).max(100).optional(),
    reservationId: Uuid.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.reservationId) !== Boolean(v.reservationRoomIds), {
    message: "Supply either reservationId or reservationRoomIds",
  });
export const MoveRoomRequest = AssignRoomRequest.extend({
  reason: z.string().trim().min(1).max(500),
  allowDifferentClass: z.boolean().default(false),
}).strict();
export const StayRoomUpdate = UpdateReservationRoomRequest.extend({
  priceFromDate: IsoDate.refine(validDate).optional(),
}).strict();
export type StayAction =
  "check-in" | "check-out" | "restore-check-in" | "revert-check-in";
