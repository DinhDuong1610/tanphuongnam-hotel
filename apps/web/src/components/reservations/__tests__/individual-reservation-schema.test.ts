import { CreateIndividualReservationRequest } from '@tpn/contracts';
import { describe, expect, it } from 'vitest';
import {
  buildIndividualFormSchema,
  computeReservationPricingSummary,
  computeStayNights,
  countTabErrors,
  createEmptyGuestRow,
  createInitialIndividualFormValues,
  getNationsSorted,
  isDayUseStay,
  parseReservationPrefillQuery,
  toCreateIndividualPayload,
} from '@/components/reservations/individual-reservation-schema';
import { mockCatalog } from '@/mocks/data/catalog';

const MESSAGES = {
  arrivalDateRequired: 'arrivalDateRequired',
  departureDateRequired: 'departureDateRequired',
  departureBeforeArrival: 'departureBeforeArrival',
  departureTimeBeforeArrival: 'departureTimeBeforeArrival',
  invalidTime: 'invalidTime',
  roomClassRequired: 'roomClassRequired',
  paymentMethodRequired: 'paymentMethodRequired',
  priceTypeRequired: 'priceTypeRequired',
  exchangeRateMin: 'exchangeRateMin',
  fixedPriceRequired: 'fixedPriceRequired',
  invalidUsd: 'invalidUsd',
  discountPercentRange: 'discountPercentRange',
  discountAmountMin: 'discountAmountMin',
  checkInRequiresRoom: 'checkInRequiresRoom',
  guestsRequired: 'guestsRequired',
  representativeRequired: 'representativeRequired',
  guestFullNameRequired: 'guestFullNameRequired',
  invalidEmail: 'invalidEmail',
  invalidDate: 'invalidDate',
};

describe('individual-reservation-schema helpers', () => {
  const cbPriceType = mockCatalog.priceTypes.find((pt) => !pt.isFoc)!;
  const focPriceType = mockCatalog.priceTypes.find((pt) => pt.isFoc)!;
  const cashMethod = mockCatalog.paymentMethods.find((pm) => pm.code === 'CASH')!;
  const room201 = mockCatalog.rooms.find((r) => r.number === '201')!;

  const isFocFn = (id: string) => id === focPriceType.id;

  it('computes stay nights across normal, month/year crossing, day-use, and invalid dates', () => {
    expect(computeStayNights('2026-12-13', '2026-12-16')).toBe(3);
    expect(computeStayNights('2026-12-30', '2027-01-02')).toBe(3);
    expect(computeStayNights('2026-12-13', '2026-12-13')).toBe(1);
    expect(isDayUseStay('2026-12-13', '2026-12-13')).toBe(true);
    expect(isDayUseStay('2026-12-13', '2026-12-14')).toBe(false);
    expect(computeStayNights('2026-12-16', '2026-12-13')).toBe(0);
    expect(computeStayNights('2026-02-30', '2026-03-01')).toBe(0);
  });

  it('calculates pricing summary with integer BigInt half-up rounding and FOC zeroing', () => {
    // 3 * 1.090.000 = 3.270.000; 5% = 163.500; -50.000 = 3.056.500
    expect(
      computeReservationPricingSummary({
        quoteTotalVnd: 3_270_000,
        isFoc: false,
        discountPercent: 5,
        discountAmountVnd: 50_000,
      }),
    ).toEqual({
      subtotalVnd: 3_270_000,
      percentDiscountVnd: 163_500,
      amountDiscountVnd: 50_000,
      totalDiscountVnd: 213_500,
      totalVnd: 3_056_500,
      remainingVnd: 3_056_500,
    });

    // Half-up check: 1050 * 1% = 10.5 -> 11
    expect(
      computeReservationPricingSummary({
        quoteTotalVnd: 1_050,
        isFoc: false,
        discountPercent: 1,
        discountAmountVnd: 0,
      }).percentDiscountVnd,
    ).toBe(11);

    // Clamp at 0 when discount exceeds subtotal
    expect(
      computeReservationPricingSummary({
        quoteTotalVnd: 500_000,
        isFoc: false,
        discountPercent: 50,
        discountAmountVnd: 500_000,
      }).totalVnd,
    ).toBe(0);

    // FOC forces everything to 0
    expect(
      computeReservationPricingSummary({
        quoteTotalVnd: 3_270_000,
        isFoc: true,
        discountPercent: 10,
        discountAmountVnd: 100_000,
      }),
    ).toEqual({
      subtotalVnd: 0,
      percentDiscountVnd: 0,
      amountDiscountVnd: 0,
      totalDiscountVnd: 0,
      totalVnd: 0,
      remainingVnd: 0,
    });
  });

  it('prefills dates, roomId, and resolves roomClassId from query params', () => {
    const prefill = parseReservationPrefillQuery(
      {
        roomId: room201.id,
        from: '2026-12-20',
        to: '2026-12-23',
      },
      mockCatalog,
    );

    expect(prefill).toEqual({
      arrivalDate: '2026-12-20',
      departureDate: '2026-12-23',
      roomId: room201.id,
      roomClassId: room201.roomClassId,
    });
  });

  it('enforces exactly 1 representative guest, checkInNow room requirement, and fixedPrice rules', () => {
    const schema = buildIndividualFormSchema(MESSAGES, isFocFn);
    const base = createInitialIndividualFormValues({
      arrivalDate: '2026-12-20',
      departureDate: '2026-12-22',
      roomId: room201.id,
      roomClassId: room201.roomClassId,
    });
    base.paymentMethodId = cashMethod.id;
    base.priceTypeId = cbPriceType.id;

    // 0 guests -> fails
    const noGuests = schema.safeParse(base);
    expect(noGuests.success).toBe(false);

    // 2 guests, 0 representatives -> fails
    const twoNoRep = schema.safeParse({
      ...base,
      guests: [
        { ...createEmptyGuestRow(), fullName: 'Khách A', isRepresentative: false },
        { ...createEmptyGuestRow(), fullName: 'Khách B', isRepresentative: false },
      ],
    });
    expect(twoNoRep.success).toBe(false);

    // 2 guests, 2 representatives -> fails
    const twoBothRep = schema.safeParse({
      ...base,
      guests: [
        { ...createEmptyGuestRow(), fullName: 'Khách A', isRepresentative: true },
        { ...createEmptyGuestRow(), fullName: 'Khách B', isRepresentative: true },
      ],
    });
    expect(twoBothRep.success).toBe(false);

    // checkInNow without roomId -> fails
    const checkInNoRoom = schema.safeParse({
      ...base,
      roomId: null,
      checkInNow: true,
      guests: [{ ...createEmptyGuestRow(), fullName: 'Khách A', isRepresentative: true }],
    });
    expect(checkInNoRoom.success).toBe(false);

    // fixedPrice without priceVnd when not FOC -> fails
    const fixedMissing = schema.safeParse({
      ...base,
      fixedPrice: true,
      priceVnd: null,
      guests: [{ ...createEmptyGuestRow(), fullName: 'Khách A', isRepresentative: true }],
    });
    expect(fixedMissing.success).toBe(false);

    // Valid 2 guests with 1 rep -> passes and produces contract-valid payload
    const validForm = {
      ...base,
      fixedPrice: true,
      priceVnd: 950_000,
      discountPercent: 10,
      guests: [
        { ...createEmptyGuestRow(), fullName: 'Nguyễn Văn A', isRepresentative: true },
        { ...createEmptyGuestRow(), fullName: 'Trần Thị B', isRepresentative: false },
      ],
    };
    const validParsed = schema.safeParse(validForm);
    expect(validParsed.success).toBe(true);

    const payload = toCreateIndividualPayload(validForm, { isFoc: false });
    expect(CreateIndividualReservationRequest.safeParse(payload).success).toBe(true);
    expect(payload.room.fixedPrice).toBe(true);
    expect(payload.room.priceVnd).toBe(950_000);
    expect(payload.room.arrivalAt).toBe('2026-12-20T14:00:00+07:00');
    expect(payload.room.departureAt).toBe('2026-12-22T12:00:00+07:00');
    expect(payload.room.guests).toHaveLength(2);

    // FOC clears manual fixedPrice & discounts in payload
    const focPayload = toCreateIndividualPayload(
      { ...validForm, priceTypeId: focPriceType.id },
      { isFoc: true },
    );
    expect(focPayload.room.fixedPrice).toBe(false);
    expect(focPayload.room.priceVnd).toBeNull();
    expect(focPayload.room.discountPercent).toBe(0);
    expect(focPayload.room.discountAmountVnd).toBe(0);
  });

  it('keeps VNM first in nations list and counts tab errors accurately', () => {
    expect(getNationsSorted(mockCatalog.nations, 'vi')[0]?.iso3).toBe('VNM');
    expect(getNationsSorted(mockCatalog.nations, 'en')[0]?.iso3).toBe('VNM');

    const counts = countTabErrors({
      roomClassId: { type: 'manual', message: 'err' },
      guests: { message: 'err' },
      priceVnd: { type: 'manual', message: 'err' },
    });
    expect(counts).toEqual({ info: 1, guests: 1, pricing: 1 });
  });
});
