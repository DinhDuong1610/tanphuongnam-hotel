import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  HousekeepingBoardResponse,
  type HousekeepingBoardQuery,
  type SetHkStatusRequest,
} from "@tpn/contracts";
import { PrismaService } from "../prisma.module";
import { hotelWindow } from "../board/board.helpers";
import { serializeDateTime, serializeHotelDate } from "../common/serialize";

@Injectable()
export class HousekeepingService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async board(query: HousekeepingBoardQuery) {
    const date = serializeHotelDate(new Date());
    const window = hotelWindow(date, 1);
    const rooms = await this.db.room.findMany({
      where: { floor: query.floor, hkStatus: query.status },
      include: {
        roomClass: true,
        hkUpdatedByUser: { select: { fullName: true } },
        reservationRoomRoomIdRecords: {
          where: {
            status: { in: ["TENTATIVE", "CONFIRMED", "IN_HOUSE"] },
            OR: [
              {
                arrivalAt: { lt: window.end },
                departureAt: { gt: window.start },
              },
              { status: "IN_HOUSE" },
            ],
          },
          orderBy: [{ arrivalAt: "desc" }, { id: "asc" }],
          include: {
            reservation: true,
            reservationGuestReservationRoomIdRecords: {
              orderBy: [
                { isRepresentative: "desc" },
                { createdAt: "asc" },
                { id: "asc" },
              ],
              take: 1,
              include: { guest: true },
            },
          },
        },
      },
      orderBy: [{ floor: "asc" }, { number: "asc" }],
    });
    return HousekeepingBoardResponse.parse({
      date,
      rooms: rooms.map((room) => {
        // An existing guest takes precedence over a later arrival on turnover days.
        const stay =
          room.reservationRoomRoomIdRecords.find(
            (r) => r.status === "IN_HOUSE",
          ) ?? room.reservationRoomRoomIdRecords[0];
        const occupancy = !stay
          ? "VACANT"
          : stay.status === "IN_HOUSE"
            ? serializeHotelDate(stay.departureAt) <= date
              ? "DEPARTURE"
              : "IN_HOUSE"
            : serializeHotelDate(stay.arrivalAt) === date
              ? "ARRIVAL"
              : "VACANT";
        return {
          roomId: room.id,
          number: room.number,
          floor: room.floor,
          roomClassCode: room.roomClass.code,
          roomClassName: room.roomClass.name,
          isVirtual: room.isVirtual,
          hkStatus: room.hkStatus,
          note: room.hkNote,
          occupancy,
          guestName:
            occupancy === "VACANT"
              ? null
              : (stay?.reservationGuestReservationRoomIdRecords[0]?.guest
                  .fullName ??
                stay?.reservation.bookerName ??
                null),
          hkUpdatedAt: room.hkUpdatedAt && serializeDateTime(room.hkUpdatedAt),
          hkUpdatedBy: room.hkUpdatedByUser?.fullName ?? null,
        };
      }),
    });
  }

  async set(ids: string[], input: SetHkStatusRequest, user: string) {
    return this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM room WHERE id IN (${Prisma.join([...ids].sort().map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
      if (rows.length !== ids.length) throw new NotFoundException();
      if (["LOCKED", "OUT_OF_ORDER", "REPAIR"].includes(input.status)) {
        const reservations = await tx.reservationRoom.findMany({
          where: {
            roomId: { in: ids },
            status: { in: ["TENTATIVE", "CONFIRMED", "IN_HOUSE"] },
            OR: [{ status: "IN_HOUSE" }, { departureAt: { gt: new Date() } }],
          },
          select: {
            id: true,
            roomId: true,
            reservationId: true,
            reservation: { select: { code: true } },
          },
          orderBy: { id: "asc" },
        });
        if (reservations.length)
          throw new ConflictException({
            message: "Phòng có đặt phòng đang ở hoặc sắp đến.",
            details: { reservations },
          });
      }
      await tx.room.updateMany({
        where: { id: { in: ids } },
        data: {
          hkStatus: input.status,
          hkNote: input.note,
          hkUpdatedAt: new Date(),
          hkUpdatedBy: user,
        },
      });
      return { count: ids.length, roomIds: ids };
    });
  }

  async cleanFloor(floor: number, user: string) {
    return this.db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM room WHERE floor=${floor} ORDER BY id FOR UPDATE`;
      if (!rows.length) throw new NotFoundException();
      const rooms = await tx.room.findMany({
        where: { floor, hkStatus: { in: ["DIRTY", "CLEANING"] } },
        select: { id: true },
      });
      const roomIds = rooms.map((r) => r.id);
      await tx.room.updateMany({
        where: { id: { in: roomIds } },
        data: { hkStatus: "CLEAN", hkUpdatedAt: new Date(), hkUpdatedBy: user },
      });
      return { floor, count: roomIds.length, roomIds };
    });
  }
}
