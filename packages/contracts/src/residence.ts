import { z } from "zod";
import { Gender, IdDocType, IsoDate, IsoDateTime, Uuid } from "./common";

export const DeclarationStatus = z.enum(["PENDING", "EXPORTED", "DECLARED"]);
export const ResidenceListQuery = z
  .object({
    date: z.iso.date(),
    direction: z.enum(["ARRIVAL", "DEPARTURE", "IN_HOUSE"]).default("ARRIVAL"),
    status: DeclarationStatus.optional(),
    nationality: z.enum(["VN", "FOREIGN"]).optional(),
  })
  .strict();
export type ResidenceListQuery = z.infer<typeof ResidenceListQuery>;
export const ResidenceRow = z.object({
  reservationGuestId: Uuid,
  guestId: Uuid,
  reservationRoomId: Uuid,
  fullName: z.string(),
  dob: IsoDate.nullable(),
  gender: Gender.nullable(),
  nationalityIso3: z.string().nullable(),
  idType: IdDocType.nullable(),
  idNumber: z.string().nullable(),
  province: z.string().nullable(),
  ward: z.string().nullable(),
  addressLine: z.string().nullable(),
  visaType: z.string().nullable(),
  visaNumber: z.string().nullable(),
  entryDate: IsoDate.nullable(),
  entryPort: z.string().nullable(),
  entryPurpose: z.string().nullable(),
  roomNumber: z.string().nullable(),
  arrivalAt: IsoDateTime,
  departureAt: IsoDateTime,
  checkedOutAt: IsoDateTime.nullable(),
  status: DeclarationStatus,
  exportedAt: IsoDateTime.nullable(),
  batchId: Uuid.nullable(),
  declaredAt: IsoDateTime.nullable(),
  declaredBy: Uuid.nullable(),
  missingFields: z.array(z.string()),
});
export type ResidenceRow = z.infer<typeof ResidenceRow>;
export const ResidenceListResponse = z.object({ rows: z.array(ResidenceRow) });
export type ResidenceListResponse = z.infer<typeof ResidenceListResponse>;
const selection = z
  .array(Uuid)
  .min(1)
  .max(500)
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate guest IDs");
export const ResidenceExportRequest = z
  .object({
    reservationGuestIds: selection,
    force: z.boolean().default(false),
    date: z.iso.date().optional(),
  })
  .strict();
export type ResidenceExportRequest = z.infer<typeof ResidenceExportRequest>;
/** HTTP response body is binary XLSX; batch ID is in X-Residence-Batch-Id. */
export const ResidenceExportResponse = z.string().meta({
  format: "binary",
  contentMediaType:
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
});
export type ResidenceExportResponse = z.infer<typeof ResidenceExportResponse>;
export const ResidenceMarkDeclaredRequest = z
  .object({ reservationGuestIds: selection })
  .strict();
export type ResidenceMarkDeclaredRequest = z.infer<
  typeof ResidenceMarkDeclaredRequest
>;
export const ResidenceMarkDeclaredResponse = ResidenceListResponse;
export type ResidenceMarkDeclaredResponse = z.infer<
  typeof ResidenceMarkDeclaredResponse
>;
