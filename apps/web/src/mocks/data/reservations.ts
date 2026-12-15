import { Reservation, type RoomNight } from '@tpn/contracts';
import type { z } from 'zod';
import { addDaysIso } from '@tpn/ui';
import { mockCatalog } from './catalog';
import { MOCK_GUESTS } from './guests';

type RoomNightData = z.infer<typeof RoomNight>;

function resUuid(group: number, index: number): string {
  const gHex = group.toString(16).padStart(4, '0');
  const iHex = index.toString(16).padStart(12, '0');
  return `00000000-${gHex}-4000-8000-${iHex}`;
}

function getRoom(number: string) {
  const room = mockCatalog.rooms.find((r) => r.number === number);
  if (!room) throw new Error(`Missing mock room ${number}`);
  return room;
}

function getRoomClass(code: string) {
  const rc = mockCatalog.roomClasses.find((c) => c.code === code);
  if (!rc) throw new Error(`Missing mock roomClass ${code}`);
  return rc;
}

function getCompanyId(code: string): string | null {
  return mockCatalog.companies.find((c) => c.code === code)?.id ?? null;
}

const CASH_METHOD_ID = mockCatalog.paymentMethods.find((p) => p.code === 'CASH')!.id;
const DEBT_METHOD_ID = mockCatalog.paymentMethods.find((p) => p.code === 'DEBT')!.id;
const CB_PRICE_ID = mockCatalog.priceTypes.find((p) => p.code === 'CB')!.id;
const FOC_PRICE_ID = mockCatalog.priceTypes.find((p) => p.code === 'FOC')!.id;
const PROMO_PRICE_ID = mockCatalog.priceTypes.find((p) => p.code === 'GIA KHUYEN MAI')!.id;

function buildNights(
  arrivalIso: string,
  departureIso: string,
  priceVnd: number,
  priceUsd: string,
  source: 'RACK' | 'MANUAL' = 'RACK',
  roomSeed = 1,
): RoomNightData[] {
  const fromDate = arrivalIso.slice(0, 10);
  const toDate = departureIso.slice(0, 10);
  const start = new Date(`${fromDate}T00:00:00Z`).getTime();
  const end = new Date(`${toDate}T00:00:00Z`).getTime();
  const diff = Math.max(1, Math.round((end - start) / 86_400_000));
  const nights: RoomNightData[] = [];
  for (let i = 0; i < diff; i += 1) {
    nights.push({
      id: resUuid(0x0590, roomSeed * 1000 + i + 1),
      stayDate: addDaysIso(fromDate, i),
      priceVnd,
      priceUsd,
      source,
    });
  }
  return nights;
}

function makeRoomSlot(params: {
  id: string;
  roomNumber: string | null;
  roomClassCode: string;
  arrivalAt: string;
  departureAt: string;
  status: Reservation['rooms'][number]['status'];
  adults?: number;
  children?: number;
  breakfast?: number;
  priceTypeId?: string;
  fixedPrice?: boolean;
  customPriceVnd?: number;
  discountPercent?: number;
  discountAmountVnd?: number;
  depositVnd?: number;
  paidVnd?: number;
  checkedInAt?: string | null;
  checkedOutAt?: string | null;
  guests?: Reservation['rooms'][number]['guests'];
}): Reservation['rooms'][number] {
  const rc = getRoomClass(params.roomClassCode);
  const room = params.roomNumber ? getRoom(params.roomNumber) : null;
  const priceTypeId = params.priceTypeId ?? CB_PRICE_ID;
  const isFoc = priceTypeId === FOC_PRICE_ID;
  const unitVnd = isFoc ? 0 : (params.customPriceVnd ?? rc.rackRateVnd);
  const unitUsd = isFoc ? '0.00' : rc.rackRateUsd;
  const roomSeed = Number.parseInt(params.id.slice(-8), 16) || 1;
  const roomNights = buildNights(
    params.arrivalAt,
    params.departureAt,
    unitVnd,
    unitUsd,
    params.fixedPrice ? 'MANUAL' : 'RACK',
    roomSeed,
  );
  const subtotal = BigInt(unitVnd) * BigInt(roomNights.length);
  const pct = isFoc ? 0 : (params.discountPercent ?? 0);
  const amt = isFoc ? 0 : (params.discountAmountVnd ?? 0);
  const pctDisc = (subtotal * BigInt(pct) + BigInt(50)) / BigInt(100);
  const net = subtotal - pctDisc - BigInt(amt);
  const totalVnd = Number(net > BigInt(0) ? net : BigInt(0));
  const depositVnd = params.depositVnd ?? 0;
  const paidVnd = params.paidVnd ?? 0;
  const remainingVnd = Math.max(0, totalVnd - depositVnd - paidVnd);

  return {
    id: params.id,
    roomClassId: rc.id,
    roomClassCode: rc.code,
    roomId: room?.id ?? null,
    roomNumber: room?.number ?? null,
    arrivalAt: params.arrivalAt,
    departureAt: params.departureAt,
    nights: roomNights.length,
    adults: params.adults ?? 2,
    children: params.children ?? 0,
    breakfast: params.breakfast ?? 0,
    priceTypeId,
    fixedPrice: params.fixedPrice ?? false,
    discountPercent: pct,
    discountAmountVnd: amt,
    status: params.status,
    checkedInAt: params.checkedInAt ?? null,
    checkedOutAt: params.checkedOutAt ?? null,
    roomNights,
    totalVnd,
    depositVnd,
    paidVnd,
    remainingVnd,
    guests: params.guests ?? [],
  };
}

function makeSimpleVnGuest(
  index: number,
  fullName: string,
  options?: { completeF12?: boolean; phone?: string; idNumber?: string },
) {
  const complete = options?.completeF12 ?? true;
  return {
    id: resUuid(0x0310, index),
    fullName,
    gender: 'FEMALE' as const,
    isAdult: true,
    dob: complete ? '1992-06-15' : null,
    nationalityIso3: 'VNM',
    idType: 'CCCD' as const,
    idNumber: complete ? (options?.idNumber ?? `04819200${String(1000 + index)}`) : null,
    phone: options?.phone ?? `0905${String(100000 + index)}`,
    email: null,
    addressLine: complete ? '24 Bạch Đằng' : null,
    ward: complete ? 'Phường Thạch Thang' : null,
    province: complete ? 'Đà Nẵng' : null,
    visaType: null,
    visaNumber: null,
    entryDate: null,
    entryPort: null,
    entryPurpose: null,
    note: null,
  };
}

function makeBaseHeader(overrides: Partial<Reservation>): Reservation {
  return Reservation.parse({
    id: overrides.id ?? resUuid(0x0201, 1),
    code: overrides.code ?? 'W032100',
    kind: overrides.kind ?? 'INDIVIDUAL',
    createdAt: overrides.createdAt ?? '2026-12-12T09:00:00+07:00',
    createdBy: overrides.createdBy ?? 'Minh',
    companyId: overrides.companyId ?? null,
    contactId: overrides.contactId ?? null,
    customerTypeId: overrides.customerTypeId ?? mockCatalog.customerTypes[0]!.id,
    marketId: overrides.marketId ?? mockCatalog.markets[0]!.id,
    provinceId: overrides.provinceId ?? mockCatalog.provinces[2]!.id,
    salePlaceId: overrides.salePlaceId ?? mockCatalog.salePlaces[0]!.id,
    bookerName: overrides.bookerName ?? null,
    bookerPhone: overrides.bookerPhone ?? null,
    bookerEmail: overrides.bookerEmail ?? null,
    fax: overrides.fax ?? null,
    groupCode: overrides.groupCode ?? null,
    groupName: overrides.groupName ?? null,
    otaRef: overrides.otaRef ?? null,
    paymentMethodId: overrides.paymentMethodId ?? CASH_METHOD_ID,
    currency: overrides.currency ?? 'VND',
    exchangeRate: overrides.exchangeRate ?? 1,
    companyPaysRoom: overrides.companyPaysRoom ?? false,
    companyPaysService: overrides.companyPaysService ?? false,
    hidePriceOnInvoice: overrides.hidePriceOnInvoice ?? false,
    showGuestName: overrides.showGuestName ?? true,
    confirmed: overrides.confirmed ?? true,
    note: overrides.note ?? null,
    rooms: overrides.rooms ?? [],
  });
}

export function buildSeedReservations(todayIso: string): Reservation[] {
  const d = (offset: number) => addDaysIso(todayIso, offset);
  const dt = (offset: number, time = '14:00:00') => `${d(offset)}T${time}+07:00`;

  const list: Reservation[] = [
    // W032115 — room 201 CONFIRMED future
    makeBaseHeader({
      id: resUuid(0x0201, 1),
      code: 'W032115',
      companyId: getCompanyId('BOOKING'),
      otaRef: 'BDC-882410',
      bookerName: 'Đặng Minh Khôi',
      createdAt: dt(-1, '10:15:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 1),
          roomNumber: '201',
          roomClassCode: 'TWJUI',
          arrivalAt: dt(9, '14:00:00'),
          departureAt: dt(12, '12:00:00'),
          status: 'CONFIRMED',
          guests: [{ guest: makeSimpleVnGuest(1, 'Đặng Minh Khôi'), isRepresentative: true }],
        }),
      ],
    }),

    // W032101 — room 202 IN_HOUSE, paid in full (checkout succeeds!)
    makeBaseHeader({
      id: resUuid(0x0201, 2),
      code: 'W032101',
      companyId: getCompanyId('WALKIN'),
      bookerName: 'Nguyễn Văn An',
      createdAt: dt(-3, '09:30:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 2),
          roomNumber: '202',
          roomClassCode: 'KINDB',
          arrivalAt: dt(-2, '14:00:00'),
          departureAt: dt(3, '12:00:00'),
          status: 'IN_HOUSE',
          children: 1,
          paidVnd: 5_450_000,
          checkedInAt: dt(-2, '14:15:00'),
          guests: [{ guest: MOCK_GUESTS[0]!, isRepresentative: true }],
        }),
      ],
    }),

    // W032102 — room 203 IN_HOUSE EXP_DEPARTURE today
    makeBaseHeader({
      id: resUuid(0x0201, 3),
      code: 'W032102',
      companyId: getCompanyId('AGODA'),
      otaRef: 'AGD-310992',
      bookerName: 'Trần Minh Tuấn',
      createdAt: dt(-1, '18:00:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 3),
          roomNumber: '203',
          roomClassCode: 'KINDB',
          arrivalAt: dt(0, '06:00:00'),
          departureAt: dt(0, '12:00:00'),
          status: 'IN_HOUSE',
          adults: 1,
          paidVnd: 1_090_000,
          checkedInAt: dt(0, '06:10:00'),
          guests: [{ guest: MOCK_GUESTS[5]!, isRepresentative: true }],
        }),
      ],
    }),

    // W032103 — room 204 EXP_ARRIVAL CONFIRMED today, complete F12 guest (check-in succeeds!)
    makeBaseHeader({
      id: resUuid(0x0201, 4),
      code: 'W032103',
      companyId: getCompanyId('BOOKING'),
      otaRef: 'BDC-992014',
      bookerName: 'Lê Thị Hương',
      createdAt: dt(-2, '15:20:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 4),
          roomNumber: '204',
          roomClassCode: 'SUIKIN',
          arrivalAt: dt(0, '14:00:00'),
          departureAt: dt(3, '12:00:00'),
          status: 'CONFIRMED',
          guests: [{ guest: MOCK_GUESTS[1]!, isRepresentative: true }],
        }),
      ],
    }),

    // W032104 — room 205 CONFIRMED today, MISSING F12 fields (check-in returns 422 with field list!)
    makeBaseHeader({
      id: resUuid(0x0201, 5),
      code: 'W032104',
      companyId: getCompanyId('TRAVELOKA'),
      otaRef: 'TVK-55102',
      bookerName: 'Phạm Quốc Bảo',
      createdAt: dt(-2, '11:00:00'),
      note: 'Thiếu số CCCD và địa chỉ thường trú — cần bổ sung khi check-in.',
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 5),
          roomNumber: '205',
          roomClassCode: 'DLXFAM',
          arrivalAt: dt(0, '15:00:00'),
          departureAt: dt(2, '12:00:00'),
          status: 'CONFIRMED',
          children: 2,
          guests: [
            {
              guest: makeSimpleVnGuest(5, 'Phạm Quốc Bảo', { completeF12: false }),
              isRepresentative: true,
            },
          ],
        }),
      ],
    }),

    // W032105 — room 207 TENTATIVE
    makeBaseHeader({
      id: resUuid(0x0201, 7),
      code: 'W032105',
      companyId: getCompanyId('KHACHQUEN'),
      bookerName: 'Hoàng Gia Huy',
      confirmed: false,
      createdAt: dt(-1, '13:10:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 7),
          roomNumber: '207',
          roomClassCode: 'DLXFAM',
          arrivalAt: dt(0, '14:00:00'),
          departureAt: dt(2, '12:00:00'),
          status: 'TENTATIVE',
          guests: [{ guest: makeSimpleVnGuest(7, 'Hoàng Gia Huy'), isRepresentative: true }],
        }),
      ],
    }),

    // W032110 — room 301 CONFIRMED
    makeBaseHeader({
      id: resUuid(0x0201, 8),
      code: 'W032110',
      companyId: getCompanyId('AIRBNB'),
      otaRef: 'ABNB-77412',
      bookerName: 'Ngô Hải Yến',
      createdAt: dt(-2, '16:40:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 8),
          roomNumber: '301',
          roomClassCode: 'TWJUI',
          arrivalAt: dt(11, '14:00:00'),
          departureAt: dt(16, '12:00:00'),
          status: 'CONFIRMED',
          guests: [{ guest: makeSimpleVnGuest(8, 'Ngô Hải Yến'), isRepresentative: true }],
        }),
      ],
    }),

    // W032112 — room 302 TENTATIVE (clicked by frontdesk.spec.ts!)
    makeBaseHeader({
      id: resUuid(0x0201, 9),
      code: 'W032112',
      companyId: getCompanyId('FACEBOOK'),
      bookerName: 'Vũ Thảo Vy',
      confirmed: false,
      createdAt: dt(-1, '14:05:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 9),
          roomNumber: '302',
          roomClassCode: 'KINDB',
          arrivalAt: dt(4, '14:00:00'),
          departureAt: dt(7, '12:00:00'),
          status: 'TENTATIVE',
          adults: 1,
          children: 1,
          guests: [{ guest: makeSimpleVnGuest(9, 'Vũ Thảo Vy'), isRepresentative: true }],
        }),
      ],
    }),

    // W032111 — room 304 DEPOSITED
    makeBaseHeader({
      id: resUuid(0x0201, 10),
      code: 'W032111',
      companyId: getCompanyId('LOCAL TRAVEL'),
      bookerName: 'Đỗ Minh Quân',
      createdAt: dt(-4, '09:00:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 10),
          roomNumber: '304',
          roomClassCode: 'SUIKIN',
          arrivalAt: dt(16, '14:00:00'),
          departureAt: dt(22, '12:00:00'),
          status: 'CONFIRMED',
          depositVnd: 2_000_000,
          guests: [{ guest: makeSimpleVnGuest(10, 'Đỗ Minh Quân'), isRepresentative: true }],
        }),
      ],
    }),

    // W032107 — room 305 NO_SHOW
    makeBaseHeader({
      id: resUuid(0x0201, 11),
      code: 'W032107',
      companyId: getCompanyId('EXPEDIA'),
      otaRef: 'EXP-77210',
      bookerName: 'Lý Thành Đạt',
      createdAt: dt(-3, '17:00:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 11),
          roomNumber: '305',
          roomClassCode: 'DLXFAM',
          arrivalAt: dt(0, '14:00:00'),
          departureAt: dt(2, '12:00:00'),
          status: 'NO_SHOW',
          guests: [{ guest: makeSimpleVnGuest(11, 'Lý Thành Đạt'), isRepresentative: true }],
        }),
      ],
    }),

    // B000042 — GROUP DEPOSITED across 405, 406, 407
    makeBaseHeader({
      id: resUuid(0x0201, 12),
      code: 'B000042',
      kind: 'GROUP',
      groupCode: 'B000042',
      groupName: 'Đoàn Du Lịch Hà Nội',
      companyId: getCompanyId('SBAY TRAVEL'),
      bookerName: 'Điều hành SBAY TRAVEL',
      bookerPhone: '0905123111',
      companyPaysRoom: true,
      showGuestName: false,
      createdAt: dt(-5, '10:00:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 12),
          roomNumber: '405',
          roomClassCode: 'DLXFAM',
          arrivalAt: dt(0, '14:00:00'),
          departureAt: dt(4, '12:00:00'),
          status: 'CONFIRMED',
          children: 1,
          depositVnd: 3_000_000,
          guests: [{ guest: MOCK_GUESTS[2]!, isRepresentative: true }],
        }),
        makeRoomSlot({
          id: resUuid(0x0101, 13),
          roomNumber: '406',
          roomClassCode: 'DLXFAM',
          arrivalAt: dt(0, '14:00:00'),
          departureAt: dt(4, '12:00:00'),
          status: 'CONFIRMED',
          depositVnd: 3_000_000,
          guests: [{ guest: makeSimpleVnGuest(13, 'Trần Hải Long'), isRepresentative: true }],
        }),
        makeRoomSlot({
          id: resUuid(0x0101, 14),
          roomNumber: '407',
          roomClassCode: 'DLXFAM',
          arrivalAt: dt(0, '14:00:00'),
          departureAt: dt(4, '12:00:00'),
          status: 'CONFIRMED',
          adults: 3,
          depositVnd: 3_000_000,
          guests: [{ guest: makeSimpleVnGuest(14, 'Lê Mai Anh'), isRepresentative: true }],
        }),
      ],
    }),

    // W032106 — room 501 FOC
    makeBaseHeader({
      id: resUuid(0x0201, 13),
      code: 'W032106',
      companyId: getCompanyId('CENT TOUR'),
      bookerName: 'Khách đối tác F.O.C',
      createdAt: dt(-1, '08:45:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 15),
          roomNumber: '501',
          roomClassCode: 'TWJUI',
          arrivalAt: dt(0, '14:00:00'),
          departureAt: dt(2, '12:00:00'),
          status: 'CONFIRMED',
          adults: 1,
          priceTypeId: FOC_PRICE_ID,
          guests: [{ guest: makeSimpleVnGuest(15, 'Khách đối tác F.O.C'), isRepresentative: true }],
        }),
      ],
    }),

    // W032108 — room 502 CHECKED_OUT today (same-day restore check-in available!)
    makeBaseHeader({
      id: resUuid(0x0201, 14),
      code: 'W032108',
      companyId: getCompanyId('WALKIN'),
      bookerName: 'Trịnh Thu Trang',
      createdAt: dt(0, '08:00:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 16),
          roomNumber: '502',
          roomClassCode: 'KINDB',
          arrivalAt: dt(0, '08:00:00'),
          departureAt: dt(0, '11:30:00'),
          status: 'CHECKED_OUT',
          adults: 1,
          paidVnd: 1_090_000,
          checkedInAt: dt(0, '08:05:00'),
          checkedOutAt: dt(0, '11:20:00'),
          guests: [{ guest: makeSimpleVnGuest(16, 'Trịnh Thu Trang'), isRepresentative: true }],
        }),
      ],
    }),

    // W032113 — room 503 past CHECKED_OUT
    makeBaseHeader({
      id: resUuid(0x0201, 15),
      code: 'W032113',
      companyId: getCompanyId('FIDITOUR'),
      bookerName: 'Bùi Đức Thắng',
      createdAt: dt(-5, '12:00:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 17),
          roomNumber: '503',
          roomClassCode: 'KINDB',
          arrivalAt: dt(-4, '14:00:00'),
          departureAt: dt(-1, '12:00:00'),
          status: 'CHECKED_OUT',
          paidVnd: 3_270_000,
          checkedInAt: dt(-4, '14:10:00'),
          checkedOutAt: dt(-1, '11:45:00'),
          guests: [{ guest: makeSimpleVnGuest(17, 'Bùi Đức Thắng'), isRepresentative: true }],
        }),
      ],
    }),

    // W032109 — room 601 IN_HOUSE with unpaid balance (checkout blocked with 422 debt error!)
    makeBaseHeader({
      id: resUuid(0x0201, 16),
      code: 'W032109',
      companyId: getCompanyId('GREENTOUR'),
      bookerName: 'John Miller',
      createdAt: dt(-4, '15:00:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 18),
          roomNumber: '601',
          roomClassCode: 'TOWAPT',
          arrivalAt: dt(-3, '14:00:00'),
          departureAt: dt(18, '12:00:00'),
          status: 'IN_HOUSE',
          checkedInAt: dt(-3, '14:20:00'),
          guests: [{ guest: MOCK_GUESTS[3]!, isRepresentative: true }],
        }),
      ],
    }),

    // W032114 — room 604 LATE_CHECKED_OUT
    makeBaseHeader({
      id: resUuid(0x0201, 17),
      code: 'W032114',
      companyId: getCompanyId('TRAVELLINE'),
      otaRef: 'TL-102938',
      bookerName: 'Elena Petrova',
      createdAt: dt(0, '08:30:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0101, 19),
          roomNumber: '604',
          roomClassCode: 'STUAPT',
          arrivalAt: dt(0, '09:00:00'),
          departureAt: dt(0, '16:30:00'),
          status: 'CHECKED_OUT',
          paidVnd: 2_250_000,
          checkedInAt: dt(0, '09:05:00'),
          checkedOutAt: dt(0, '16:30:00'),
          guests: [{ guest: MOCK_GUESTS[4]!, isRepresentative: true }],
        }),
      ],
    }),

    // W032198 — UNASSIGNED SUIKIN CONFIRMED
    makeBaseHeader({
      id: resUuid(0x0202, 1),
      code: 'W032198',
      companyId: getCompanyId('BOOKING'),
      otaRef: 'BDC-558899',
      bookerName: 'Phạm Thị Lan',
      createdAt: dt(-1, '19:20:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0102, 1),
          roomNumber: null,
          roomClassCode: 'SUIKIN',
          arrivalAt: dt(1, '14:00:00'),
          departureAt: dt(4, '12:00:00'),
          status: 'CONFIRMED',
          guests: [{ guest: makeSimpleVnGuest(20, 'Phạm Thị Lan'), isRepresentative: true }],
        }),
      ],
    }),

    // B000043 — UNASSIGNED GROUP DLXFAM (2 rooms)
    makeBaseHeader({
      id: resUuid(0x0202, 2),
      code: 'B000043',
      kind: 'GROUP',
      groupCode: 'B000043',
      groupName: 'Đoàn Công Ty FPT',
      companyId: getCompanyId('DANANG SEATOUR'),
      bookerName: 'Điều hành FPT Đà Nẵng',
      bookerPhone: '0905888999',
      showGuestName: false,
      createdAt: dt(-1, '20:00:00'),
      rooms: [
        makeRoomSlot({
          id: resUuid(0x0102, 2),
          roomNumber: null,
          roomClassCode: 'DLXFAM',
          arrivalAt: dt(2, '14:00:00'),
          departureAt: dt(5, '12:00:00'),
          status: 'CONFIRMED',
          adults: 3,
          children: 1,
          depositVnd: 2_000_000,
          guests: [{ guest: makeSimpleVnGuest(21, 'Nguyễn Thanh Tùng'), isRepresentative: true }],
        }),
        makeRoomSlot({
          id: resUuid(0x0102, 3),
          roomNumber: null,
          roomClassCode: 'DLXFAM',
          arrivalAt: dt(2, '14:00:00'),
          departureAt: dt(5, '12:00:00'),
          status: 'CONFIRMED',
          adults: 2,
          depositVnd: 2_000_000,
          guests: [],
        }),
      ],
    }),
  ];

  // Historical CHECKED_OUT / CANCELLED bookings (30..90 days ago) for F5 search & pagination (>55 rows)
  const sampleClasses = ['TWJUI', 'KINDB', 'SUIKIN', 'DLXFAM', 'TOWAPT', 'STUAPT', 'SINGLE'] as const;
  const sampleCompanies = ['BOOKING', 'AGODA', 'SBAY TRAVEL', 'WALKIN', 'FIDITOUR'] as const;
  const sampleBookers = [
    'Nguyễn Hải Nam',
    'Trần Thu Hà',
    'Lê Quang Vinh',
    'Phạm Ngọc Anh',
    'Võ Minh Trí',
  ] as const;

  for (let i = 1; i <= 42; i += 1) {
    const startOffset = -90 + i;
    const isCancelled = i % 6 === 0;
    const isGroup = i % 9 === 0;
    const rcCode = sampleClasses[i % sampleClasses.length]!;
    const compCode = sampleCompanies[i % sampleCompanies.length]!;
    const booker = sampleBookers[i % sampleBookers.length]!;
    const code = isGroup ? `B0000${String(20 + i).slice(-2)}` : `W0319${String(10 + i)}`;
    const guestName = `Khách lưu trú #${String(i).padStart(2, '0')}`;

    list.push(
      makeBaseHeader({
        id: resUuid(0x0290, i),
        code,
        kind: isGroup ? 'GROUP' : 'INDIVIDUAL',
        groupCode: isGroup ? code : null,
        groupName: isGroup ? `Đoàn lịch sử #${i}` : null,
        companyId: getCompanyId(compCode),
        bookerName: booker,
        paymentMethodId: i % 4 === 0 ? DEBT_METHOD_ID : CASH_METHOD_ID,
        createdAt: dt(startOffset - 3, '10:00:00'),
        note: isCancelled ? 'Khách hủy kế hoạch công tác' : null,
        rooms: [
          makeRoomSlot({
            id: resUuid(0x0190, i),
            roomNumber: isCancelled ? null : mockCatalog.rooms.find((r) => r.roomClassCode === rcCode)?.number ?? '201',
            roomClassCode: rcCode,
            arrivalAt: dt(startOffset, '14:00:00'),
            departureAt: dt(startOffset + 2, '12:00:00'),
            status: isCancelled ? 'CANCELLED' : 'CHECKED_OUT',
            priceTypeId: i % 7 === 0 ? PROMO_PRICE_ID : CB_PRICE_ID,
            paidVnd: isCancelled ? 0 : getRoomClass(rcCode).rackRateVnd * 2,
            checkedInAt: isCancelled ? null : dt(startOffset, '14:05:00'),
            checkedOutAt: isCancelled ? null : dt(startOffset + 2, '11:30:00'),
            guests: [{ guest: makeSimpleVnGuest(100 + i, guestName), isRepresentative: true }],
          }),
        ],
      }),
    );
  }

  return list;
}
