import { Inject, Injectable } from "@nestjs/common";
import { BoardResponse, BoardStatus, type BoardQuery } from "@tpn/contracts";
import { PrismaService } from "../prisma.module";
import { serializeDateTime, serializeHotelDate } from "../common/serialize";
import {
  deriveBoardStatus,
  effectiveDeparture,
  hotelWindow,
  overlaps,
} from "./board.helpers";

@Injectable()
export class BoardService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async board(query: BoardQuery): Promise<BoardResponse> {
    const now = new Date();
    const today = serializeHotelDate(now);
    const visible = hotelWindow(query.from, query.days);
    const current = hotelWindow(today, 1);
    const range = (window: typeof visible) => ({
      arrivalAt: { lt: window.end },
      departureAt: { gt: window.start },
    });
    const [rooms, rows] = await Promise.all([
      this.db.room.findMany({
        include: {
          roomClass: { select: { code: true, name: true, sort: true } },
        },
      }),
      this.db.reservationRoom.findMany({
        where: {
          status: { not: "CANCELLED" },
          OR: [
            range(visible),
            range(current),
            { checkedInAt: { lte: now }, checkedOutAt: null },
          ],
        },
        orderBy: [{ arrivalAt: "asc" }, { id: "asc" }],
        include: {
          roomClass: { select: { code: true } },
          priceType: { select: { isFoc: true } },
          reservation: {
            select: {
              id: true,
              code: true,
              kind: true,
              groupName: true,
              bookerName: true,
              showGuestName: true,
              confirmed: true,
              otaRef: true,
              company: { select: { name: true } },
              depositReservationIdRecords: {
                where: { status: "ACTIVE", reservationRoomId: null },
                select: { id: true },
              },
            },
          },
          depositReservationRoomIdRecords: {
            where: { status: "ACTIVE" },
            select: { id: true },
          },
          reservationGuestReservationRoomIdRecords: {
            orderBy: [
              { isRepresentative: "desc" },
              { createdAt: "asc" },
              { id: "asc" },
            ],
            take: 1,
            select: {
              isRepresentative: true,
              guest: { select: { fullName: true } },
            },
          },
        },
      }),
    ]);
    const groupIds = [
      ...new Set(
        rows
          .filter((row) => row.reservation.kind === "GROUP")
          .map((row) => row.reservationId),
      ),
    ];
    const representatives = groupIds.length
      ? await this.db.reservationGuest.findMany({
          where: {
            isRepresentative: true,
            reservationRoom: { reservationId: { in: groupIds } },
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            guest: { select: { fullName: true } },
            reservationRoom: { select: { reservationId: true } },
          },
        })
      : [];
    const groupGuests = new Map<string, string>();
    for (const link of representatives) {
      if (
        link.guest.fullName.trim() &&
        !groupGuests.has(link.reservationRoom.reservationId)
      )
        groupGuests.set(
          link.reservationRoom.reservationId,
          link.guest.fullName,
        );
    }
    rooms.sort(
      (a, b) =>
        a.roomClass.sort - b.roomClass.sort ||
        a.floor - b.floor ||
        a.number.localeCompare(b.number, "en", { numeric: true }) ||
        a.id.localeCompare(b.id),
    );
    const counters = Object.fromEntries(
      BoardStatus.options.map((status) => [status, 0]),
    ) as Record<BoardStatus, number> & { EMPTY: number };
    counters.EMPTY = 0;
    const occupied = new Map<string, BoardStatus>();
    const segments: BoardResponse["segments"] = [];
    const unassigned: BoardResponse["unassigned"] = [];
    for (const row of rows) {
      const reservation = row.reservation;
      const departure = row.checkedOutAt
        ? row.departureAt
        : effectiveDeparture(row, now);
      // At hotel midnight an overdue stay still occupies today's room, even
      // though its effective end equals the half-open window's start.
      const overdue =
        row.checkedInAt && !row.checkedOutAt && row.departureAt <= now;
      const inWindow = (window: typeof visible) =>
        overlaps(row.arrivalAt, departure, window) ||
        (overdue && window.start <= now && now < window.end);
      const status = deriveBoardStatus(
        {
          ...row,
          isFoc: row.priceType.isFoc,
          confirmed: reservation.confirmed,
          hasDeposit:
            reservation.depositReservationIdRecords.length > 0 ||
            row.depositReservationRoomIdRecords.length > 0,
        },
        today,
      );
      if (row.roomId && inWindow(current)) {
        // Count each room once; on turnover days use the latest arrival.
        occupied.set(row.roomId, status);
      }
      if (!inWindow(visible)) continue;
      const fallback =
        reservation.company?.name ?? reservation.bookerName ?? reservation.code;
      const roomGuest = row.reservationGuestReservationRoomIdRecords[0];
      const groupLabel = [
        reservation.groupName,
        roomGuest?.guest.fullName,
        groupGuests.get(reservation.id),
        reservation.bookerName,
        reservation.code,
      ].find((name) => name?.trim());
      const segment = {
        reservationRoomId: row.id,
        reservationId: reservation.id,
        reservationCode: reservation.code,
        kind: reservation.kind,
        arrivalAt: serializeDateTime(row.arrivalAt),
        departureAt: serializeDateTime(departure),
        status,
        label:
          reservation.kind === "GROUP"
            ? groupLabel!
            : reservation.showGuestName
              ? roomGuest?.isRepresentative
                ? roomGuest.guest.fullName
                : fallback
              : fallback,
        groupName: reservation.groupName,
        companyName: reservation.company?.name ?? null,
        otaRef: reservation.otaRef,
        adults: row.adults,
        children: row.children,
      };
      if (row.roomId) segments.push({ ...segment, roomId: row.roomId });
      else unassigned.push({ ...segment, roomClassCode: row.roomClass.code });
    }
    const visibleRoomIds = new Set(segments.map((segment) => segment.roomId));
    for (const room of rooms) {
      if (room.hidden) continue;
      if (["OUT_OF_ORDER", "REPAIR", "LOCKED"].includes(room.hkStatus))
        counters.LOCK++;
      else {
        const status = occupied.get(room.id);
        if (status) counters[status]++;
        else counters.EMPTY++;
      }
    }
    return BoardResponse.parse({
      ...query,
      rooms: rooms
        .filter((room) => !room.hidden || visibleRoomIds.has(room.id))
        .map((room) => ({
          roomId: room.id,
          number: room.number,
          roomClassCode: room.roomClass.code,
          roomClassName: room.roomClass.name,
          floor: room.floor,
          isVirtual: room.isVirtual,
          hkStatus: room.hkStatus,
        })),
      segments,
      counters,
      unassigned,
    });
  }
}
