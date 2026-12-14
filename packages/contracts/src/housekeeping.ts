import { z } from "zod";
import { HousekeepingStatus, IsoDate, IsoDateTime, Uuid } from "./common";

export const HousekeepingBoardQuery = z
  .object({
    floor: z.coerce.number().int().min(0).max(999).optional(),
    status: HousekeepingStatus.optional(),
  })
  .strict();
export type HousekeepingBoardQuery = z.infer<typeof HousekeepingBoardQuery>;
export const HousekeepingRoom = z.object({
  roomId: Uuid,
  number: z.string(),
  floor: z.number().int(),
  roomClassCode: z.string(),
  roomClassName: z.string(),
  isVirtual: z.boolean(),
  hkStatus: HousekeepingStatus,
  note: z.string().nullable(),
  occupancy: z.enum(["VACANT", "IN_HOUSE", "ARRIVAL", "DEPARTURE"]),
  guestName: z.string().nullable(),
  hkUpdatedAt: IsoDateTime.nullable(),
  hkUpdatedBy: z.string().nullable(),
});
export const HousekeepingBoardResponse = z.object({
  date: IsoDate,
  rooms: z.array(HousekeepingRoom),
});
export type HousekeepingBoardResponse = z.infer<
  typeof HousekeepingBoardResponse
>;
export const SetHkStatusRequest = z
  .object({
    status: HousekeepingStatus,
    note: z.string().trim().max(2000).optional(),
  })
  .strict();
export type SetHkStatusRequest = z.infer<typeof SetHkStatusRequest>;
export const BulkHkStatusRequest = z
  .object({
    roomIds: z
      .array(Uuid)
      .min(1)
      .max(500)
      .refine((v) => new Set(v).size === v.length, "Duplicate room IDs"),
    status: HousekeepingStatus,
  })
  .strict();
export type BulkHkStatusRequest = z.infer<typeof BulkHkStatusRequest>;
export const CleanFloorResponse = z.object({
  floor: z.number().int(),
  count: z.number().int().nonnegative(),
  roomIds: z.array(Uuid),
});
export type CleanFloorResponse = z.infer<typeof CleanFloorResponse>;

const printBoolean = z
  .enum(["", "true", "false", "1", "0"])
  .transform((v) => ["", "true", "1"].includes(v));
export const InvoicePrintQuery = z
  .object({
    hidePrice: printBoolean.optional(),
    groupByPrice: printBoolean.optional(),
    currency: z.enum(["VND", "USD", "BOTH"]).optional(),
    combined: printBoolean.optional(),
  })
  .strict();
export type InvoicePrintQuery = z.infer<typeof InvoicePrintQuery>;
