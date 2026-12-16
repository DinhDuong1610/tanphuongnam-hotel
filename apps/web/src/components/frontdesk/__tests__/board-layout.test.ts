import { BoardResponse, type BoardSegment, BoardStatus } from '@tpn/contracts';
import { describe, expect, it } from 'vitest';
import {
  BOARD_LEGEND_ORDER,
  type BoardRoomItem,
  buildBoardDays,
  buildNewReservationUrl,
  clampDragRange,
  computeSegmentLayout,
  diffDaysIso,
  sortBoardRooms,
} from '@/components/frontdesk/board-layout';
import { buildMockBoardResponse } from '@/mocks/data/board';
import { mockCatalog } from '@/mocks/data/catalog';

function makeSegment(overrides: Partial<BoardSegment> = {}): BoardSegment {
  return {
    reservationRoomId: '00000000-0101-4000-8000-000000000001',
    reservationId: '00000000-0201-4000-8000-000000000001',
    reservationCode: 'W032100',
    kind: 'INDIVIDUAL',
    roomId: '00000000-0002-4000-8000-000000000001',
    arrivalAt: '2026-12-15T14:00:00+07:00',
    departureAt: '2026-12-18T12:00:00+07:00',
    status: 'CONFIRMED',
    label: 'Nguyễn Văn A',
    groupName: null,
    companyName: 'BOOKING',
    otaRef: 'BDC-123',
    adults: 2,
    children: 0,
    ...overrides,
  };
}

describe('board-layout math', () => {
  it('computes segment column, span, and percentage width cleanly inside window', () => {
    const seg = makeSegment({
      arrivalAt: '2026-12-15T14:00:00+07:00',
      departureAt: '2026-12-18T12:00:00+07:00',
    });

    const layout = computeSegmentLayout(seg, '2026-12-13', 14);
    expect(layout).not.toBeNull();
    expect(layout?.startCol).toBe(2);
    expect(layout?.endCol).toBe(5);
    expect(layout?.spanCols).toBe(3);
    expect(layout?.nights).toBe(3);
    expect(layout?.isDayUse).toBe(false);
    expect(layout?.clippedLeft).toBe(false);
    expect(layout?.clippedRight).toBe(false);
    expect(layout?.leftPct).toBeCloseTo((2 / 14) * 100);
    expect(layout?.widthPct).toBeCloseTo((3 / 14) * 100);
  });

  it('clips segments at left edge, right edge, and both edges', () => {
    // Left-edge clip: Dec 11 -> Dec 16 inside [Dec 13..Dec 27)
    const leftClip = computeSegmentLayout(
      makeSegment({
        arrivalAt: '2026-12-11T14:00:00+07:00',
        departureAt: '2026-12-16T12:00:00+07:00',
      }),
      '2026-12-13',
      14,
    );
    expect(leftClip?.startCol).toBe(0);
    expect(leftClip?.endCol).toBe(3);
    expect(leftClip?.spanCols).toBe(3);
    expect(leftClip?.clippedLeft).toBe(true);
    expect(leftClip?.clippedRight).toBe(false);

    // Right-edge clip: Dec 24 -> Dec 30 inside [Dec 13..Dec 27)
    const rightClip = computeSegmentLayout(
      makeSegment({
        arrivalAt: '2026-12-24T14:00:00+07:00',
        departureAt: '2026-12-30T12:00:00+07:00',
      }),
      '2026-12-13',
      14,
    );
    expect(rightClip?.startCol).toBe(11);
    expect(rightClip?.endCol).toBe(14);
    expect(rightClip?.spanCols).toBe(3);
    expect(rightClip?.clippedLeft).toBe(false);
    expect(rightClip?.clippedRight).toBe(true);

    // Both-edge clip: Dec 10 -> Jan 05 inside [Dec 13..Dec 27)
    const bothClip = computeSegmentLayout(
      makeSegment({
        arrivalAt: '2026-12-10T14:00:00+07:00',
        departureAt: '2027-01-05T12:00:00+07:00',
      }),
      '2026-12-13',
      14,
    );
    expect(bothClip?.startCol).toBe(0);
    expect(bothClip?.endCol).toBe(14);
    expect(bothClip?.spanCols).toBe(14);
    expect(bothClip?.clippedLeft).toBe(true);
    expect(bothClip?.clippedRight).toBe(true);

    // Checkout exactly on windowStart -> excluded
    const departsOnStart = computeSegmentLayout(
      makeSegment({
        arrivalAt: '2026-12-10T14:00:00+07:00',
        departureAt: '2026-12-13T12:00:00+07:00',
      }),
      '2026-12-13',
      14,
    );
    expect(departsOnStart).toBeNull();
  });

  it('handles day-use bookings (same calendar day) as 1 column', () => {
    const dayUse = computeSegmentLayout(
      makeSegment({
        arrivalAt: '2026-12-14T08:00:00+07:00',
        departureAt: '2026-12-14T16:30:00+07:00',
      }),
      '2026-12-13',
      14,
    );

    expect(dayUse).not.toBeNull();
    expect(dayUse?.isDayUse).toBe(true);
    expect(dayUse?.nights).toBe(0);
    expect(dayUse?.startCol).toBe(1);
    expect(dayUse?.spanCols).toBe(1);
    expect(dayUse?.clippedLeft).toBe(false);
    expect(dayUse?.clippedRight).toBe(false);
  });

  it('handles month, leap-year, and year boundaries accurately', () => {
    expect(diffDaysIso('2026-12-29', '2027-01-03')).toBe(5);
    expect(diffDaysIso('2024-02-28', '2024-03-02')).toBe(3); // leap year
    expect(diffDaysIso('2027-02-28', '2027-03-02')).toBe(2); // non-leap year

    const yearCross = computeSegmentLayout(
      makeSegment({
        arrivalAt: '2026-12-30T14:00:00+07:00',
        departureAt: '2027-01-02T12:00:00+07:00',
      }),
      '2026-12-25',
      14,
    );
    expect(yearCross?.startCol).toBe(5);
    expect(yearCross?.spanCols).toBe(3);
    expect(yearCross?.nights).toBe(3);
  });

  it('builds day headers with weekend, today, and month-start flags across year boundary', () => {
    // 2026-12-28 is Monday (T2)
    const days = buildBoardDays('2026-12-28', 14, '2026-12-31', 'vi');
    expect(days).toHaveLength(14);

    expect(days[0]).toMatchObject({
      iso: '2026-12-28',
      weekdayLabel: 'T2',
      dateLabel: '28/12',
      headerLabel: 'T2 28/12',
      isToday: false,
      isWeekend: false,
      isMonthStart: false,
    });

    // Today = 2026-12-31 (Thursday / T5)
    expect(days[3]).toMatchObject({
      iso: '2026-12-31',
      weekdayLabel: 'T5',
      isToday: true,
      isWeekend: false,
    });

    // 2027-01-01 = Friday (T6), month start
    expect(days[4]).toMatchObject({
      iso: '2027-01-01',
      year: 2027,
      month: 1,
      dayOfMonth: 1,
      weekdayLabel: 'T6',
      dateLabel: '01/01',
      isMonthStart: true,
      isWeekend: false,
    });

    // 2027-01-02 (T7) & 2027-01-03 (CN) = weekend
    expect(days[5]?.isWeekend).toBe(true);
    expect(days[5]?.weekdayLabel).toBe('T7');
    expect(days[6]?.isWeekend).toBe(true);
    expect(days[6]?.weekdayLabel).toBe('CN');
  });

  it('sorts rooms by API order, class sort+code, or numeric room number', () => {
    const rooms: BoardRoomItem[] = [
      {
        roomId: '1',
        number: '9000',
        roomClassCode: 'DOOM',
        roomClassName: 'Doom',
        floor: 0,
        isVirtual: true,
        hkStatus: 'CLEAN',
      },
      {
        roomId: '2',
        number: '301',
        roomClassCode: 'TWJUI',
        roomClassName: 'Twin Junior',
        floor: 3,
        isVirtual: false,
        hkStatus: 'CLEAN',
      },
      {
        roomId: '3',
        number: '202',
        roomClassCode: 'KINDB',
        roomClassName: 'King Double',
        floor: 2,
        isVirtual: false,
        hkStatus: 'DIRTY',
      },
      {
        roomId: '4',
        number: '201',
        roomClassCode: 'TWJUI',
        roomClassName: 'Twin Junior',
        floor: 2,
        isVirtual: false,
        hkStatus: 'CLEAN',
      },
    ];
    const sortMap = new Map([
      ['TWJUI', 0],
      ['KINDB', 1],
      ['DOOM', 8],
    ]);

    expect(sortBoardRooms(rooms, 'api').map((r) => r.number)).toEqual([
      '9000',
      '301',
      '202',
      '201',
    ]);
    expect(sortBoardRooms(rooms, 'class', sortMap).map((r) => r.number)).toEqual([
      '201',
      '301',
      '202',
      '9000',
    ]);
    expect(sortBoardRooms(rooms, 'number').map((r) => r.number)).toEqual([
      '201',
      '202',
      '301',
      '9000',
    ]);
  });

  it('clamps drag selection ranges against occupied cells and builds reservation URLs', () => {
    const occupied = new Set([4]);
    expect(clampDragRange(1, 6, occupied)).toEqual({ startCol: 1, endCol: 3 });
    expect(clampDragRange(6, 2, occupied)).toEqual({ startCol: 5, endCol: 6 });

    expect(
      buildNewReservationUrl({
        kind: 'individual',
        roomId: 'r-1',
        from: '2026-12-13',
        to: '2026-12-16',
      }),
    ).toBe('/reservations/new?kind=individual&roomId=r-1&from=2026-12-13&to=2026-12-16');
  });
});

describe('MSW mock board data', () => {
  it('validates against BoardResponse, excludes hidden rooms by default, and keeps all 12 legend counters consistent', () => {
    const today = '2026-12-13';
    for (const days of [14, 21, 31] as const) {
      const response = buildMockBoardResponse(today, days, { todayIso: today });
      const parsed = BoardResponse.safeParse(response);
      expect(parsed.success).toBe(true);
      expect(response.rooms).toHaveLength(40);
      expect(response.rooms.some((r) => ['801', '802', '9000', '9001'].includes(r.number))).toBe(
        false,
      );
      expect(response.unassigned.length).toBeGreaterThanOrEqual(1);

      for (const status of BoardStatus.options) {
        expect(response.counters[status], `Missing mock segment for ${status}`).toBeGreaterThanOrEqual(1);
      }
      expect(response.counters.EMPTY).toBeGreaterThan(0);

      const counterSum = BOARD_LEGEND_ORDER.reduce((acc, s) => acc + response.counters[s], 0);
      expect(counterSum).toBe(40);
    }
  });

  it('keeps a hidden room on the board when it holds an in-window segment while counters ignore hidden rooms', () => {
    const today = '2026-12-13';
    const room801 = mockCatalog.rooms.find((r) => r.number === '801')!;
    const response = buildMockBoardResponse(today, 14, {
      todayIso: today,
      extraReservations: [
        {
          id: '00000000-0299-4000-8000-000000000001',
          code: 'W099999',
          kind: 'INDIVIDUAL',
          createdAt: `${today}T09:00:00+07:00`,
          createdBy: 'Minh',
          companyId: null,
          contactId: null,
          customerTypeId: null,
          marketId: null,
          provinceId: null,
          salePlaceId: null,
          bookerName: 'Khách phòng ẩn',
          bookerPhone: null,
          bookerEmail: null,
          fax: null,
          groupCode: null,
          groupName: null,
          otaRef: null,
          paymentMethodId: mockCatalog.paymentMethods[0]!.id,
          currency: 'VND',
          exchangeRate: 1,
          companyPaysRoom: false,
          companyPaysService: false,
          hidePriceOnInvoice: false,
          showGuestName: true,
          confirmed: true,
          note: null,
          rooms: [
            {
              id: '00000000-0199-4000-8000-000000000001',
              roomClassId: room801.roomClassId,
              roomClassCode: room801.roomClassCode,
              roomId: room801.id,
              roomNumber: '801',
              arrivalAt: `${today}T14:00:00+07:00`,
              departureAt: '2026-12-15T12:00:00+07:00',
              nights: 2,
              adults: 1,
              children: 0,
              breakfast: 0,
              priceTypeId: mockCatalog.priceTypes[0]!.id,
              fixedPrice: false,
              discountPercent: 0,
              discountAmountVnd: 0,
              status: 'CONFIRMED',
              checkedInAt: null,
              checkedOutAt: null,
              roomNights: [],
              totalVnd: 2_400_000,
              depositVnd: 0,
              paidVnd: 0,
              remainingVnd: 2_400_000,
              guests: [],
            },
          ],
        },
      ],
    });

    expect(response.rooms.some((r) => r.number === '801')).toBe(true);
    expect(response.rooms.some((r) => r.number === '802')).toBe(false);
    const counterSum = BOARD_LEGEND_ORDER.reduce((acc, s) => acc + response.counters[s], 0);
    expect(counterSum).toBe(40);
  });
});
