import { CreateGroupReservationRequest } from '@tpn/contracts';
import { describe, expect, it } from 'vitest';
import {
  buildGroupFormSchema,
  computeGroupLinePricing,
  computeGroupTotalsSummary,
  countGroupTabErrors,
  createEmptyGroupRoomLine,
  createInitialGroupFormValues,
  toCreateGroupPayload,
} from '@/components/reservations/group-reservation-schema';
import { parseReservationPrefillQuery } from '@/components/reservations/individual-reservation-schema';
import { mockCatalog } from '@/mocks/data/catalog';

const SAMPLE_MESSAGES = {
  groupNameRequired: 'Vui lòng nhập tên đoàn.',
  arrivalDateRequired: 'Vui lòng chọn ngày đến.',
  departureDateRequired: 'Vui lòng chọn ngày đi.',
  departureBeforeArrival: 'Ngày đi phải sau ngày đến.',
  departureTimeBeforeArrival: 'Giờ đi phải sau giờ đến khi cùng ngày.',
  invalidTime: 'Giờ không hợp lệ.',
  paymentMethodRequired: 'Chọn PT thanh toán.',
  exchangeRateMin: 'Tỷ giá >= 1.',
  linesRequired: 'Chọn ít nhất 1 dòng hạng phòng.',
  lineClassRequired: 'Chọn hạng phòng.',
  lineQuantityRange: 'SL từ 1..50.',
  linePersonsRange: 'Người/phòng từ 1..10.',
  linePriceTypeRequired: 'Chọn loại giá.',
  lineFixedPriceRequired: 'Nhập giá phòng.',
  invalidUsd: 'USD không hợp lệ.',
  discountPercentRange: 'Giảm % từ 0..100.',
  discountAmountMin: 'Giảm tiền >= 0.',
  guestFullNameRequired: 'Nhập họ tên.',
  representativeMaxOne: 'Tối đa 1 đại diện.',
  invalidEmail: 'Email không hợp lệ.',
  invalidDate: 'Ngày không hợp lệ.',
};

describe('group-reservation-schema helpers', () => {
  const twjui = mockCatalog.roomClasses.find((rc) => rc.code === 'TWJUI')!;
  const suikin = mockCatalog.roomClasses.find((rc) => rc.code === 'SUIKIN')!;
  const cbPriceType = mockCatalog.priceTypes.find((pt) => pt.code === 'CB')!;
  const focPriceType = mockCatalog.priceTypes.find((pt) => pt.code === 'FOC')!;
  const cashMethod = mockCatalog.paymentMethods.find((pm) => pm.code === 'CASH')!;

  it('computes per-line and total group BigInt pricing with discounts and FOC', () => {
    const line1 = {
      ...createEmptyGroupRoomLine({ roomClassId: twjui.id, priceTypeId: cbPriceType.id }),
      quantity: 2,
      discountPercent: 10,
    };
    const line2 = {
      ...createEmptyGroupRoomLine({ roomClassId: suikin.id, priceTypeId: cbPriceType.id }),
      quantity: 1,
      fixedPrice: true,
      priceVnd: 1_200_000,
      discountAmountVnd: 100_000,
    };
    const lineFoc = {
      ...createEmptyGroupRoomLine({ roomClassId: suikin.id, priceTypeId: focPriceType.id }),
      quantity: 2,
      fixedPrice: true,
      priceVnd: 999_000,
    };

    // 2 nights: TWJUI = 1.090.000 * 2 = 2.180.000 - 10% (218.000) = 1.962.000 * 2 = 3.924.000
    const p1 = computeGroupLinePricing(line1, 2, mockCatalog);
    expect(p1.lineSubtotalVnd).toBe(4_360_000);
    expect(p1.lineTotalVnd).toBe(3_924_000);

    // SUIKIN manual 1.200.000 * 2 = 2.400.000 - 100.000 = 2.300.000
    const p2 = computeGroupLinePricing(line2, 2, mockCatalog);
    expect(p2.lineTotalVnd).toBe(2_300_000);

    // FOC = 0
    const pFoc = computeGroupLinePricing(lineFoc, 2, mockCatalog);
    expect(pFoc.lineTotalVnd).toBe(0);

    const summary = computeGroupTotalsSummary([line1, line2, lineFoc], 2, mockCatalog);
    expect(summary.totalRooms).toBe(5);
    expect(summary.totalVnd).toBe(6_224_000);
  });

  it('validates group form schema and produces valid CreateGroupReservationRequest', () => {
    const prefill = parseReservationPrefillQuery(
      { from: '2026-12-20', to: '2026-12-22' },
      mockCatalog,
    );
    const values = createInitialGroupFormValues(prefill);
    values.groupName = 'Đoàn Sun World';
    values.paymentMethodId = cashMethod.id;
    values.confirmed = true;
    values.lines = [
      {
        ...createEmptyGroupRoomLine({ roomClassId: twjui.id, priceTypeId: cbPriceType.id }),
        quantity: 2,
      },
      {
        ...createEmptyGroupRoomLine({ roomClassId: suikin.id, priceTypeId: cbPriceType.id }),
        quantity: 1,
      },
    ];

    const schema = buildGroupFormSchema(
      SAMPLE_MESSAGES,
      (id) => id === focPriceType.id,
    );
    const parsedForm = schema.safeParse(values);
    expect(parsedForm.success).toBe(true);

    const payload = toCreateGroupPayload(values, (id) => id === focPriceType.id);
    const contractResult = CreateGroupReservationRequest.safeParse(payload);
    expect(contractResult.success).toBe(true);
    expect(payload.lines).toHaveLength(2);
    expect(payload.lines[0]?.quantity).toBe(2);
  });

  it('counts errors per tab accurately', () => {
    const counts = countGroupTabErrors({
      groupName: { type: 'manual', message: 'Missing' },
      lines: [{ roomClassId: { type: 'manual', message: 'Required' } }],
    });
    expect(counts).toEqual({ info: 1, rooms: 1, guests: 0 });
  });
});
