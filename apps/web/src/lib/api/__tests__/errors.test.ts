import {
  InvoicePrintQuery,
  MoveRoomRequest,
  StayListQuery,
  StayRoomUpdate,
  StaySelection,
} from '@tpn/contracts';
import { HttpResponse, http } from 'msw';
import { describe, expect, it } from 'vitest';
import enMessages from '@/i18n/messages/en.json';
import viMessages from '@/i18n/messages/vi.json';
import {
  ApiClientError,
  formatApiErrorMessage,
  invoicesApi,
  mapApiErrorToI18nKey,
  parseCheckOutDebtDetails,
  parseHousekeepingConflictDetails,
  type KnownApiErrorKey,
} from '@/lib/api';
import { server } from '@/mocks/node';
import { resetMockState } from '@/mocks/state';

describe('Stay schemas and ApiError i18n mapping (FE-06 / FE-06b)', () => {
  it('validates canonical @tpn/contracts StaySelection, MoveRoomRequest, StayRoomUpdate, and StayListQuery schemas', () => {
    expect(
      StaySelection.safeParse({
        reservationRoomIds: ['00000000-0101-4000-8000-000000000004'],
      }).success,
    ).toBe(true);
    expect(
      StaySelection.safeParse({
        reservationId: '00000000-0201-4000-8000-000000000004',
        reservationRoomIds: ['00000000-0101-4000-8000-000000000004'],
      }).success,
    ).toBe(false);

    expect(
      MoveRoomRequest.parse({
        roomId: '00000000-0002-4000-8000-000000000001',
        reason: 'Guest requested quiet room',
      }),
    ).toMatchObject({ allowDifferentClass: false });
    expect(
      MoveRoomRequest.safeParse({
        roomId: '00000000-0002-4000-8000-000000000001',
        reason: '   ',
      }).success,
    ).toBe(false);

    expect(
      StayRoomUpdate.safeParse({
        priceFromDate: '2026-12-14',
        fixedPrice: true,
        priceVnd: 1_500_000,
      }).success,
    ).toBe(true);
    expect(
      StayRoomUpdate.safeParse({
        priceFromDate: '2026-02-30',
      }).success,
    ).toBe(false);

    expect(
      StayListQuery.safeParse({
        mode: 'arrivals',
        date: '2026-12-14',
      }).success,
    ).toBe(true);
    expect(
      StayListQuery.safeParse({
        mode: 'arrivals',
        date: '2026-02-30',
      }).success,
    ).toBe(false);
  });

  it('maps ApiError codes to vi and en i18n messages accurately', () => {
    const tVi = (key: KnownApiErrorKey) => viMessages.apiErrors[key];
    const tEn = (key: KnownApiErrorKey) => enMessages.apiErrors[key];

    const overlapErr = new ApiClientError(409, {
      code: 'ROOM_OVERLAP',
      message: 'Raw server message',
    });
    expect(formatApiErrorMessage(overlapErr, tVi, { locale: 'vi' })).toBe(
      viMessages.apiErrors.ROOM_OVERLAP,
    );
    expect(formatApiErrorMessage(overlapErr, tEn, { locale: 'en' })).toBe(
      enMessages.apiErrors.ROOM_OVERLAP,
    );

    const occupiedMoveErr = new ApiClientError(409, {
      code: 'CONFLICT',
      message: 'Dữ liệu đã tồn tại.',
    });
    expect(
      formatApiErrorMessage(occupiedMoveErr, tVi, { context: 'move', locale: 'vi' }),
    ).toBe(viMessages.apiErrors.MOVE_CONFLICT);
    expect(
      formatApiErrorMessage(occupiedMoveErr, tEn, { context: 'move', locale: 'en' }),
    ).toBe(enMessages.apiErrors.MOVE_CONFLICT);

    const ruleErr = new ApiClientError(422, {
      code: 'BUSINESS_RULE',
      message: 'Phải thanh toán hết số dư trước khi trả phòng.',
    });
    expect(formatApiErrorMessage(ruleErr, tVi, { context: 'stay', locale: 'vi' })).toBe(
      'Phải thanh toán hết số dư trước khi trả phòng.',
    );
    expect(formatApiErrorMessage(ruleErr, tEn, { context: 'stay', locale: 'en' })).toBe(
      enMessages.apiErrors.BUSINESS_RULE,
    );

    expect(mapApiErrorToI18nKey(undefined, 429)).toBe('RATE_LIMITED');
    expect(mapApiErrorToI18nKey('UNKNOWN_CODE', 503)).toBe('SERVICE_UNAVAILABLE');
  });

  it('parses checkout remaining balance details safely', () => {
    expect(
      parseCheckOutDebtDetails({
        reservationRoomId: '00000000-0101-4000-8000-000000000018',
        remainingVnd: 34_650_000,
      }),
    ).toEqual({
      reservationRoomId: '00000000-0101-4000-8000-000000000018',
      remainingVnd: 34_650_000,
    });
    expect(parseCheckOutDebtDetails({ foo: 'bar' })).toBeNull();
  });

  it('validates InvoicePrintQuery, rejects non-HTML print responses, and parses housekeeping 409 conflicts', async () => {
    expect(
      InvoicePrintQuery.parse({
        hidePrice: 'true',
        groupByPrice: '0',
        currency: 'BOTH',
        combined: '',
      }),
    ).toEqual({
      hidePrice: true,
      groupByPrice: false,
      currency: 'BOTH',
      combined: true,
    });
    expect(InvoicePrintQuery.safeParse({ currency: 'EUR' }).success).toBe(false);
    expect(InvoicePrintQuery.safeParse({ unknown: '1' }).success).toBe(false);

    const tVi = (key: KnownApiErrorKey) => viMessages.apiErrors[key];
    const tEn = (key: KnownApiErrorKey) => enMessages.apiErrors[key];
    const hkConflict = new ApiClientError(409, {
      code: 'CONFLICT',
      message: 'Dữ liệu đã tồn tại.',
      details: {
        reservations: [
          {
            id: '00000000-0101-4000-8000-000000000002',
            roomId: '00000000-0002-4000-8000-000000000002',
            reservationId: '00000000-0201-4000-8000-000000000002',
            reservation: { code: 'W032101' },
          },
        ],
      },
    });
    expect(
      formatApiErrorMessage(hkConflict, tVi, { context: 'housekeeping', locale: 'vi' }),
    ).toBe(viMessages.apiErrors.HOUSEKEEPING_CONFLICT);
    expect(
      formatApiErrorMessage(hkConflict, tEn, { context: 'housekeeping', locale: 'en' }),
    ).toBe(enMessages.apiErrors.HOUSEKEEPING_CONFLICT);
    expect(parseHousekeepingConflictDetails(hkConflict.details)).toEqual([
      {
        reservationRoomId: '00000000-0101-4000-8000-000000000002',
        roomId: '00000000-0002-4000-8000-000000000002',
        reservationId: '00000000-0201-4000-8000-000000000002',
        code: 'W032101',
      },
    ]);

    resetMockState({ authenticatedAs: 'minh' });
    server.use(
      http.get(/\/api\/v1\/invoices\/[^/]+\/print(?:\?.*)?$/, () =>
        HttpResponse.json({ unexpected: true }, { status: 200 }),
      ),
    );
    await expect(
      invoicesApi.fetchPrintHtml('00000000-0301-4000-8000-000000000001'),
    ).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });
});
