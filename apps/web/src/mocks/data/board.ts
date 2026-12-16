import {
  BoardResponse,
  BoardRoom,
  BoardSegment,
  BoardStatus,
  type HousekeepingStatus,
  type Reservation,
} from '@tpn/contracts';
import { addDaysIso, toHotelDayjs, todayHotelIso } from '@tpn/ui';
import type { z } from 'zod';
import { mockCatalog } from './catalog';

type BoardRoomType = z.infer<typeof BoardRoom>;
type BoardUnassignedItem = BoardResponse['unassigned'][number];

function boardUuid(group: number, index: number): string {
  const gHex = group.toString(16).padStart(4, '0');
  const iHex = index.toString(16).padStart(12, '0');
  return `00000000-${gHex}-4000-8000-${iHex}`;
}

function isoDateTimeAt(isoDate: string, time = '14:00:00'): string {
  return `${isoDate}T${time}+07:00`;
}

function toHotelDate(isoDateTime: string): string {
  return toHotelDayjs(isoDateTime)?.format('YYYY-MM-DD') ?? isoDateTime.slice(0, 10);
}

function segmentCoversDate(seg: BoardSegment, targetIso: string): boolean {
  const arrivalDate = toHotelDate(seg.arrivalAt);
  const departureDate = toHotelDate(seg.departureAt);
  if (departureDate <= arrivalDate) {
    return arrivalDate === targetIso;
  }
  return arrivalDate <= targetIso && targetIso < departureDate;
}

function segmentOverlapsWindow(
  seg: BoardSegment,
  windowStartIso: string,
  windowEndExclusiveIso: string,
): boolean {
  const arrivalDate = toHotelDate(seg.arrivalAt);
  const departureDate = toHotelDate(seg.departureAt);
  const effectiveEnd = departureDate <= arrivalDate ? addDaysIso(arrivalDate, 1) : departureDate;
  return effectiveEnd > windowStartIso && arrivalDate < windowEndExclusiveIso;
}

const roomClassByCode = new Map(mockCatalog.roomClasses.map((rc) => [rc.code, rc]));
const roomByNumber = new Map(mockCatalog.rooms.map((room) => [room.number, room]));

function getRoomId(roomNumber: string): string {
  const room = roomByNumber.get(roomNumber);
  if (!room) {
    throw new Error(`Missing mock room ${roomNumber}`);
  }
  return room.id;
}

export const MOCK_BOARD_ROOMS: BoardRoomType[] = mockCatalog.rooms.map((room) => {
  const rc = roomClassByCode.get(room.roomClassCode);
  return {
    roomId: room.id,
    number: room.number,
    roomClassCode: room.roomClassCode,
    roomClassName: rc?.name ?? room.roomClassCode,
    floor: room.floor,
    isVirtual: room.isVirtual,
    hkStatus: room.hkStatus,
  };
});

export function buildSeedSegments(todayIso: string): BoardSegment[] {
  const d = (offset: number) => addDaysIso(todayIso, offset);

  return [
    // Room 201 left open from today..(today+8) for effortless drag-select on row 1
    {
      reservationRoomId: boardUuid(0x101, 1),
      reservationId: boardUuid(0x201, 1),
      reservationCode: 'W032115',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('201'),
      arrivalAt: isoDateTimeAt(d(9), '14:00:00'),
      departureAt: isoDateTimeAt(d(12), '12:00:00'),
      status: 'CONFIRMED',
      label: 'Đặng Minh Khôi',
      groupName: null,
      companyName: 'BOOKING',
      otaRef: 'BDC-882410',
      adults: 2,
      children: 0,
    },
    // Left-edge clipped IN_HOUSE
    {
      reservationRoomId: boardUuid(0x101, 2),
      reservationId: boardUuid(0x201, 2),
      reservationCode: 'W032101',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('202'),
      arrivalAt: isoDateTimeAt(d(-2), '14:00:00'),
      departureAt: isoDateTimeAt(d(3), '12:00:00'),
      status: 'IN_HOUSE',
      label: 'Nguyễn Văn An',
      groupName: null,
      companyName: 'WALKIN',
      otaRef: null,
      adults: 2,
      children: 1,
    },
    // EXP_DEPARTURE (early arrival / day departure today)
    {
      reservationRoomId: boardUuid(0x101, 3),
      reservationId: boardUuid(0x201, 3),
      reservationCode: 'W032102',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('203'),
      arrivalAt: isoDateTimeAt(d(0), '06:00:00'),
      departureAt: isoDateTimeAt(d(0), '12:00:00'),
      status: 'EXP_DEPARTURE',
      label: 'Trần Minh Tuấn',
      groupName: null,
      companyName: 'AGODA',
      otaRef: 'AGD-310992',
      adults: 1,
      children: 0,
    },
    // EXP_ARRIVAL
    {
      reservationRoomId: boardUuid(0x101, 4),
      reservationId: boardUuid(0x201, 4),
      reservationCode: 'W032103',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('204'),
      arrivalAt: isoDateTimeAt(d(0), '14:00:00'),
      departureAt: isoDateTimeAt(d(3), '12:00:00'),
      status: 'EXP_ARRIVAL',
      label: 'Lê Thị Hương',
      groupName: null,
      companyName: 'BOOKING',
      otaRef: 'BDC-992014',
      adults: 2,
      children: 0,
    },
    // CONFIRMED today
    {
      reservationRoomId: boardUuid(0x101, 5),
      reservationId: boardUuid(0x201, 5),
      reservationCode: 'W032104',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('205'),
      arrivalAt: isoDateTimeAt(d(0), '15:00:00'),
      departureAt: isoDateTimeAt(d(2), '12:00:00'),
      status: 'CONFIRMED',
      label: 'Phạm Quốc Bảo',
      groupName: null,
      companyName: 'TRAVELOKA',
      otaRef: 'TVK-55102',
      adults: 2,
      children: 2,
    },
    // LOCK (left-edge clipped maintenance block on repair room 206)
    {
      reservationRoomId: boardUuid(0x101, 6),
      reservationId: boardUuid(0x201, 6),
      reservationCode: 'LOCK-206',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('206'),
      arrivalAt: isoDateTimeAt(d(-1), '08:00:00'),
      departureAt: isoDateTimeAt(d(5), '18:00:00'),
      status: 'LOCK',
      label: 'Khóa bảo trì điều hòa',
      groupName: null,
      companyName: null,
      otaRef: null,
      adults: 0,
      children: 0,
    },
    // TENTATIVE today
    {
      reservationRoomId: boardUuid(0x101, 7),
      reservationId: boardUuid(0x201, 7),
      reservationCode: 'W032105',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('207'),
      arrivalAt: isoDateTimeAt(d(0), '14:00:00'),
      departureAt: isoDateTimeAt(d(2), '12:00:00'),
      status: 'TENTATIVE',
      label: 'Hoàng Gia Huy',
      groupName: null,
      companyName: 'KHACHQUEN',
      otaRef: null,
      adults: 2,
      children: 0,
    },
    // Right-edge clipped in 14-day view
    {
      reservationRoomId: boardUuid(0x101, 8),
      reservationId: boardUuid(0x201, 8),
      reservationCode: 'W032110',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('301'),
      arrivalAt: isoDateTimeAt(d(11), '14:00:00'),
      departureAt: isoDateTimeAt(d(16), '12:00:00'),
      status: 'CONFIRMED',
      label: 'Ngô Hải Yến',
      groupName: null,
      companyName: 'AIRBNB',
      otaRef: 'ABNB-77412',
      adults: 2,
      children: 0,
    },
    // Future tentative in mid-window
    {
      reservationRoomId: boardUuid(0x101, 9),
      reservationId: boardUuid(0x201, 9),
      reservationCode: 'W032112',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('302'),
      arrivalAt: isoDateTimeAt(d(4), '14:00:00'),
      departureAt: isoDateTimeAt(d(7), '12:00:00'),
      status: 'TENTATIVE',
      label: 'Vũ Thảo Vy',
      groupName: null,
      companyName: 'FACEBOOK',
      otaRef: null,
      adults: 1,
      children: 1,
    },
    // Crosses month/year boundary in 21d/31d view
    {
      reservationRoomId: boardUuid(0x101, 10),
      reservationId: boardUuid(0x201, 10),
      reservationCode: 'W032111',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('304'),
      arrivalAt: isoDateTimeAt(d(16), '14:00:00'),
      departureAt: isoDateTimeAt(d(22), '12:00:00'),
      status: 'DEPOSITED',
      label: 'Đỗ Minh Quân',
      groupName: null,
      companyName: 'LOCAL TRAVEL',
      otaRef: null,
      adults: 2,
      children: 0,
    },
    // NO_SHOW
    {
      reservationRoomId: boardUuid(0x101, 11),
      reservationId: boardUuid(0x201, 11),
      reservationCode: 'W032107',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('305'),
      arrivalAt: isoDateTimeAt(d(0), '14:00:00'),
      departureAt: isoDateTimeAt(d(2), '12:00:00'),
      status: 'NO_SHOW',
      label: 'Lý Thành Đạt',
      groupName: null,
      companyName: 'EXPEDIA',
      otaRef: 'EXP-77210',
      adults: 2,
      children: 0,
    },
    // GROUP DEPOSITED across 3 rooms (405, 406, 407)
    {
      reservationRoomId: boardUuid(0x101, 12),
      reservationId: boardUuid(0x201, 12),
      reservationCode: 'B000042',
      kind: 'GROUP',
      roomId: getRoomId('405'),
      arrivalAt: isoDateTimeAt(d(0), '14:00:00'),
      departureAt: isoDateTimeAt(d(4), '12:00:00'),
      status: 'DEPOSITED',
      label: 'Đoàn Du Lịch Hà Nội',
      groupName: 'Đoàn Du Lịch Hà Nội',
      companyName: 'SBAY TRAVEL',
      otaRef: null,
      adults: 2,
      children: 1,
    },
    {
      reservationRoomId: boardUuid(0x101, 13),
      reservationId: boardUuid(0x201, 12),
      reservationCode: 'B000042',
      kind: 'GROUP',
      roomId: getRoomId('406'),
      arrivalAt: isoDateTimeAt(d(0), '14:00:00'),
      departureAt: isoDateTimeAt(d(4), '12:00:00'),
      status: 'DEPOSITED',
      label: 'Đoàn Du Lịch Hà Nội',
      groupName: 'Đoàn Du Lịch Hà Nội',
      companyName: 'SBAY TRAVEL',
      otaRef: null,
      adults: 2,
      children: 0,
    },
    {
      reservationRoomId: boardUuid(0x101, 14),
      reservationId: boardUuid(0x201, 12),
      reservationCode: 'B000042',
      kind: 'GROUP',
      roomId: getRoomId('407'),
      arrivalAt: isoDateTimeAt(d(0), '14:00:00'),
      departureAt: isoDateTimeAt(d(4), '12:00:00'),
      status: 'DEPOSITED',
      label: 'Đoàn Du Lịch Hà Nội',
      groupName: 'Đoàn Du Lịch Hà Nội',
      companyName: 'SBAY TRAVEL',
      otaRef: null,
      adults: 3,
      children: 0,
    },
    // FOC
    {
      reservationRoomId: boardUuid(0x101, 15),
      reservationId: boardUuid(0x201, 13),
      reservationCode: 'W032106',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('501'),
      arrivalAt: isoDateTimeAt(d(0), '14:00:00'),
      departureAt: isoDateTimeAt(d(2), '12:00:00'),
      status: 'FOC',
      label: 'Khách đối tác F.O.C',
      groupName: null,
      companyName: 'CENT TOUR',
      otaRef: null,
      adults: 1,
      children: 0,
    },
    // Day Use CHECKED_OUT today
    {
      reservationRoomId: boardUuid(0x101, 16),
      reservationId: boardUuid(0x201, 14),
      reservationCode: 'W032108',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('502'),
      arrivalAt: isoDateTimeAt(d(0), '08:00:00'),
      departureAt: isoDateTimeAt(d(0), '11:30:00'),
      status: 'CHECKED_OUT',
      label: 'Trịnh Thu Trang',
      groupName: null,
      companyName: 'WALKIN',
      otaRef: null,
      adults: 1,
      children: 0,
    },
    // Past checkout (visible when navigating back)
    {
      reservationRoomId: boardUuid(0x101, 17),
      reservationId: boardUuid(0x201, 15),
      reservationCode: 'W032113',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('503'),
      arrivalAt: isoDateTimeAt(d(-4), '14:00:00'),
      departureAt: isoDateTimeAt(d(-1), '12:00:00'),
      status: 'CHECKED_OUT',
      label: 'Bùi Đức Thắng',
      groupName: null,
      companyName: 'FIDITOUR',
      otaRef: null,
      adults: 2,
      children: 0,
    },
    // Both-edge clipped in 14d view
    {
      reservationRoomId: boardUuid(0x101, 18),
      reservationId: boardUuid(0x201, 16),
      reservationCode: 'W032109',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('601'),
      arrivalAt: isoDateTimeAt(d(-3), '14:00:00'),
      departureAt: isoDateTimeAt(d(18), '12:00:00'),
      status: 'IN_HOUSE',
      label: 'John Miller',
      groupName: null,
      companyName: 'GREENTOUR',
      otaRef: null,
      adults: 2,
      children: 0,
    },
    // LATE_CHECKED_OUT (day-use / late checkout today)
    {
      reservationRoomId: boardUuid(0x101, 19),
      reservationId: boardUuid(0x201, 17),
      reservationCode: 'W032114',
      kind: 'INDIVIDUAL',
      roomId: getRoomId('604'),
      arrivalAt: isoDateTimeAt(d(0), '09:00:00'),
      departureAt: isoDateTimeAt(d(0), '16:30:00'),
      status: 'LATE_CHECKED_OUT',
      label: 'Elena Petrova',
      groupName: null,
      companyName: 'TRAVELLINE',
      otaRef: 'TL-102938',
      adults: 2,
      children: 0,
    },
  ];
}

function buildUnassigned(todayIso: string): BoardUnassignedItem[] {
  const d = (offset: number) => addDaysIso(todayIso, offset);
  return [
    {
      reservationRoomId: boardUuid(0x102, 1),
      reservationId: boardUuid(0x202, 1),
      reservationCode: 'W032198',
      kind: 'INDIVIDUAL',
      roomClassCode: 'SUIKIN',
      arrivalAt: isoDateTimeAt(d(1), '14:00:00'),
      departureAt: isoDateTimeAt(d(4), '12:00:00'),
      status: 'CONFIRMED',
      label: 'Phạm Thị Lan',
      groupName: null,
      companyName: 'BOOKING',
      otaRef: 'BDC-558899',
      adults: 2,
      children: 0,
    },
    {
      reservationRoomId: boardUuid(0x102, 2),
      reservationId: boardUuid(0x202, 2),
      reservationCode: 'B000043',
      kind: 'GROUP',
      roomClassCode: 'DLXFAM',
      arrivalAt: isoDateTimeAt(d(2), '14:00:00'),
      departureAt: isoDateTimeAt(d(5), '12:00:00'),
      status: 'DEPOSITED',
      label: 'Đoàn Công Ty FPT',
      groupName: 'Đoàn Công Ty FPT',
      companyName: 'DANANG SEATOUR',
      otaRef: null,
      adults: 3,
      children: 1,
    },
  ];
}

function toBoardStatusForExtra(
  room: Reservation['rooms'][number],
  todayIso: string,
): BoardStatus | null {
  if (room.status === 'CANCELLED') return null;
  if (room.status === 'NO_SHOW') return 'NO_SHOW';
  const priceType = mockCatalog.priceTypes.find((pt) => pt.id === room.priceTypeId);
  if (priceType?.isFoc) return 'FOC';
  if (room.status === 'CHECKED_OUT') return 'CHECKED_OUT';
  if (room.status === 'IN_HOUSE') {
    return toHotelDate(room.departureAt) === todayIso ? 'EXP_DEPARTURE' : 'IN_HOUSE';
  }
  if (room.status === 'CONFIRMED') {
    if (toHotelDate(room.arrivalAt) === todayIso) return 'EXP_ARRIVAL';
    return room.depositVnd > 0 ? 'DEPOSITED' : 'CONFIRMED';
  }
  return 'TENTATIVE';
}

const DEFAULT_HIDDEN_ROOM_IDS = new Set(
  mockCatalog.rooms.filter((room) => room.hidden).map((room) => room.id),
);

export function buildMockBoardResponse(
  fromIso: string,
  days: number,
  options?: {
    todayIso?: string;
    extraReservations?: readonly Reservation[];
    companyNameById?: ReadonlyMap<string, string>;
    roomHkOverrides?: ReadonlyMap<string, HousekeepingStatus>;
    hiddenRoomIds?: ReadonlySet<string>;
  },
): BoardResponse {
  const todayIso = options?.todayIso ?? todayHotelIso();
  const windowEndExclusive = addDaysIso(fromIso, days);
  const hiddenRoomIds = options?.hiddenRoomIds ?? DEFAULT_HIDDEN_ROOM_IDS;
  const overrideIds = new Set((options?.extraReservations ?? []).map((r) => r.id));

  const allSegments = buildSeedSegments(todayIso).filter(
    (seg) => !overrideIds.has(seg.reservationId),
  );
  const unassigned = buildUnassigned(todayIso).filter(
    (item) => !overrideIds.has(item.reservationId),
  );

  for (const res of options?.extraReservations ?? []) {
    const companyName = res.companyId
      ? options?.companyNameById?.get(res.companyId) ??
        mockCatalog.companies.find((c) => c.id === res.companyId)?.name ??
        null
      : null;

    for (const room of res.rooms) {
      const boardStatus = toBoardStatusForExtra(room, todayIso);
      if (!boardStatus) continue;

      const repGuest = room.guests.find((g) => g.isRepresentative)?.guest ?? room.guests[0]?.guest;
      const label = res.showGuestName
        ? repGuest?.fullName ?? res.bookerName ?? res.code
        : res.groupName ?? res.code;

      if (room.roomId) {
        allSegments.push({
          reservationRoomId: room.id,
          reservationId: res.id,
          reservationCode: res.code,
          kind: res.kind,
          roomId: room.roomId,
          arrivalAt: room.arrivalAt,
          departureAt: room.departureAt,
          status: boardStatus,
          label,
          groupName: res.groupName,
          companyName,
          otaRef: res.otaRef,
          adults: room.adults,
          children: room.children,
        });
      } else {
        unassigned.push({
          reservationRoomId: room.id,
          reservationId: res.id,
          reservationCode: res.code,
          kind: res.kind,
          roomClassCode: room.roomClassCode,
          arrivalAt: room.arrivalAt,
          departureAt: room.departureAt,
          status: boardStatus,
          label,
          groupName: res.groupName,
          companyName,
          otaRef: res.otaRef,
          adults: room.adults,
          children: room.children,
        });
      }
    }
  }

  const visibleSegments = allSegments.filter((seg) =>
    segmentOverlapsWindow(seg, fromIso, windowEndExclusive),
  );
  const inWindowRoomIds = new Set(visibleSegments.map((seg) => seg.roomId));

  const allRooms = MOCK_BOARD_ROOMS.map((room) => {
    const hkOverride = options?.roomHkOverrides?.get(room.roomId);
    return hkOverride ? { ...room, hkStatus: hkOverride } : room;
  });

  // Mirror BE-18: exclude hidden rooms unless they hold a segment in the requested window.
  const rooms = allRooms.filter(
    (room) => !hiddenRoomIds.has(room.roomId) || inWindowRoomIds.has(room.roomId),
  );

  const visibleCatalogRooms = allRooms.filter((room) => !hiddenRoomIds.has(room.roomId));
  const visibleCatalogRoomIds = new Set(visibleCatalogRooms.map((room) => room.roomId));

  const counters = Object.fromEntries(
    BoardStatus.options.map((status) => [status, 0]),
  ) as Record<BoardStatus, number>;

  const occupiedTodayRoomIds = new Set<string>();
  for (const seg of allSegments) {
    if (!visibleCatalogRoomIds.has(seg.roomId)) continue;
    if (segmentCoversDate(seg, todayIso)) {
      counters[seg.status] += 1;
      occupiedTodayRoomIds.add(seg.roomId);
    }
  }

  return BoardResponse.parse({
    from: fromIso,
    days,
    rooms,
    segments: visibleSegments,
    counters: {
      ...counters,
      EMPTY: Math.max(0, visibleCatalogRooms.length - occupiedTodayRoomIds.size),
    },
    unassigned,
  });
}
