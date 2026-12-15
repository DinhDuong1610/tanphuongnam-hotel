import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import {
  ResidenceRow,
  ResidenceListResponse,
  type ResidenceListQuery,
  type ResidenceExportRequest,
} from "@tpn/contracts";
import { PrismaService } from "../prisma.module";
import { BusinessRuleException } from "../common/errors";
import { serializeDateTime, serializeHotelDate } from "../common/serialize";
import { effectiveDeparture, hotelWindow } from "../board/board.helpers";
import { residenceExcel } from "./residence.export";

const include = {
  guest: true,
  reservationRoom: { include: { room: true } },
  residenceDeclarationReservationGuestIdRecords: {
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  },
} satisfies Prisma.ReservationGuestInclude;
type Link = Prisma.ReservationGuestGetPayload<{ include: typeof include }>;
const eligible: Prisma.ReservationGuestWhereInput = {
  reservationRoom: {
    status: { notIn: ["CANCELLED", "NO_SHOW"] },
    OR: [
      { roomId: null },
      { room: { number: { notIn: ["9000", "9001"] }, isVirtual: false } },
    ],
  },
};
const instant = (date: Date | null) => (date ? serializeDateTime(date) : null);
export function residenceRow(link: Link): ResidenceRow {
  const g = link.guest,
    r = link.reservationRoom;
  const declaration = link.residenceDeclarationReservationGuestIdRecords[0];
  const row: ResidenceRow = {
    reservationGuestId: link.id,
    guestId: g.id,
    reservationRoomId: r.id,
    fullName: g.fullName,
    dob: g.dob?.toISOString().slice(0, 10) ?? null,
    gender: g.gender,
    nationalityIso3: g.nationalityIso3,
    idType: g.idType,
    idNumber: g.idNumber,
    province: g.province,
    ward: g.ward,
    addressLine: g.addressLine,
    visaType: g.visaType,
    visaNumber: g.visaNumber,
    entryDate: g.entryDate?.toISOString().slice(0, 10) ?? null,
    entryPort: g.entryPort,
    entryPurpose: g.entryPurpose,
    roomNumber: r.room?.number ?? null,
    arrivalAt: serializeDateTime(r.arrivalAt),
    departureAt: serializeDateTime(r.departureAt),
    checkedOutAt: instant(r.checkedOutAt),
    status: declaration?.status ?? "PENDING",
    exportedAt: instant(declaration?.exportedAt ?? null),
    batchId: declaration?.batchId ?? null,
    declaredAt: instant(declaration?.declaredAt ?? null),
    declaredBy: declaration?.declaredBy ?? null,
    missingFields: [],
  };
  const required: (keyof ResidenceRow)[] = [
    "fullName",
    "dob",
    "gender",
    "nationalityIso3",
    "idNumber",
    "roomNumber",
    "arrivalAt",
    "departureAt",
    ...(g.nationalityIso3 === "VNM"
      ? (["province", "ward", "addressLine"] as const)
      : ([
          "visaType",
          "visaNumber",
          "entryDate",
          "entryPort",
          "entryPurpose",
        ] as const)),
  ];
  row.missingFields = required.filter(
    (key) => row[key] == null || String(row[key]).trim() === "",
  );
  if (g.nationalityIso3 !== "VNM" && g.idType !== "PASSPORT")
    row.missingFields.push("idType");
  return ResidenceRow.parse(row);
}

@Injectable()
export class ResidenceService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  async list(query: ResidenceListQuery) {
    const { start, end } = hotelWindow(query.date, 1),
      now = new Date();
    const dateWhere: Prisma.ReservationRoomWhereInput =
      query.direction === "ARRIVAL"
        ? { arrivalAt: { gte: start, lt: end } }
        : query.direction === "DEPARTURE"
          ? {
              OR: [
                { checkedOutAt: { gte: start, lt: end } },
                { checkedOutAt: null, departureAt: { gte: start, lt: end } },
              ],
            }
          : {
              checkedInAt: { not: null, lt: end },
              arrivalAt: { lt: end },
              OR: [{ checkedOutAt: null }, { checkedOutAt: { gt: start } }],
            };
    const links = await this.db.reservationGuest.findMany({
      where: {
        AND: [eligible, { reservationRoom: dateWhere }],
        ...(query.nationality
          ? {
              guest:
                query.nationality === "VN"
                  ? { nationalityIso3: "VNM" }
                  : {
                      OR: [
                        { nationalityIso3: { not: "VNM" } },
                        { nationalityIso3: null },
                      ],
                    },
            }
          : {}),
      },
      include,
      orderBy: [{ reservationRoom: { arrivalAt: "asc" } }, { id: "asc" }],
    });
    const rows = links
      .filter(
        (link) =>
          query.direction !== "IN_HOUSE" ||
          effectiveDeparture(link.reservationRoom, now) > start,
      )
      .map(residenceRow)
      .filter((row) => !query.status || row.status === query.status);
    return ResidenceListResponse.parse({ rows });
  }

  async mutate(
    ids: string[],
    userId: string,
    exportRequest?: ResidenceExportRequest,
    generatedByName = "",
  ) {
    return this.db.$transaction(
      async (tx) => {
        // Lock stable parent rows in ID order: lazy creation stays unique without a schema change.
        await tx.$queryRaw(
          Prisma.sql`SELECT id FROM reservation_guest WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`,
        );
        const links = await tx.reservationGuest.findMany({
          where: { AND: [eligible, { id: { in: ids } }] },
          include,
          orderBy: { id: "asc" },
        });
        if (links.length !== ids.length) throw new NotFoundException();
        const rows = links.map(residenceRow);
        const missing = rows
          .filter((row) => row.missingFields.length)
          .map(({ reservationGuestId, fullName, missingFields }) => ({
            reservationGuestId,
            fullName,
            missingFields,
          }));
        if (exportRequest && !exportRequest.force && missing.length)
          throw new BusinessRuleException(
            "Khách thiếu thông tin khai báo lưu trú.",
            { guests: missing },
          );
        const now = new Date(),
          batchId = exportRequest ? randomUUID() : null;
        // Build before updating so generation failures roll back the entire batch.
        const file = exportRequest
          ? await residenceExcel(rows, {
              hotelName:
                this.config.get<string>("HOTEL_NAME") || "TAN PHUONG NAM HOTEL",
              date: exportRequest.date ?? serializeHotelDate(now),
              generatedAt: serializeDateTime(now),
              generatedByName,
            })
          : null;
        const declaredIds: string[] = [],
          otherIds: string[] = [];
        const creates: Prisma.ResidenceDeclarationCreateManyInput[] = [];
        for (const link of links) {
          const previous =
            link.residenceDeclarationReservationGuestIdRecords[0];
          if (previous) {
            (previous.status === "DECLARED" ? declaredIds : otherIds).push(
              previous.id,
            );
          } else {
            creates.push({
              reservationGuestId: link.id,
              createdBy: userId,
              ...(exportRequest
                ? { status: "EXPORTED", exportedAt: now, batchId }
                : {
                    status: "DECLARED",
                    declaredAt: now,
                    declaredBy: userId,
                  }),
            });
          }
        }
        if (exportRequest) {
          if (declaredIds.length)
            await tx.residenceDeclaration.updateMany({
              where: { id: { in: declaredIds } },
              data: { exportedAt: now, batchId },
            });
          if (otherIds.length)
            await tx.residenceDeclaration.updateMany({
              where: { id: { in: otherIds } },
              data: { status: "EXPORTED", exportedAt: now, batchId },
            });
        } else if (otherIds.length) {
          await tx.residenceDeclaration.updateMany({
            where: { id: { in: otherIds } },
            data: { status: "DECLARED", declaredAt: now, declaredBy: userId },
          });
        }
        if (creates.length)
          await tx.residenceDeclaration.createMany({ data: creates });
        const updated = await tx.reservationGuest.findMany({
          where: { id: { in: ids } },
          include,
          orderBy: { id: "asc" },
        });
        return {
          ...ResidenceListResponse.parse({ rows: updated.map(residenceRow) }),
          file,
          batchId,
        };
      },
      { timeout: 30000 },
    );
  }
}
