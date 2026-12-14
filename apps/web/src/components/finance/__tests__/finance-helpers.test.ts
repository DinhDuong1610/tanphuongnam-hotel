import type { CatalogResponse, Deposit, Folio, Invoice } from '@tpn/contracts';
import { describe, expect, it } from 'vitest';
import enMessages from '@/i18n/messages/en.json';
import viMessages from '@/i18n/messages/vi.json';
import {
  ApiClientError,
  type KnownApiErrorKey,
  formatApiErrorMessage,
  mapApiErrorToI18nKey,
} from '@/lib/api';
import {
  allocateNightAmounts,
  buildPrintableInvoiceRows,
  computeMaxTransferableVnd,
  computeRoomNightEffectiveAmounts,
  convertUsdToVndBigInt,
  formatSignedVnd,
  formatUsdCents,
  formatVndAsUsdApprox,
  getDepositStatusBadgeVariant,
  getInvoiceStatusBadgeVariant,
  getTransferStatusBadgeVariant,
  isDepositApplicableToSelection,
  isValidUsdInput,
  moneyInputToVndBigInt,
  normalizeUsd2,
  usdCentsBigInt,
} from '@/components/finance/finance-helpers';

const ROOM_ID = '00000000-0101-4000-8000-000000000001';
const ROOM_ID_2 = '00000000-0101-4000-8000-000000000002';
const RES_ID = '00000000-0201-4000-8000-000000000001';
const NIGHT_1 = '00000000-0301-4000-8000-000000000001';
const NIGHT_2 = '00000000-0301-4000-8000-000000000002';

function makeBaseDeposit(overrides: Partial<Deposit> = {}): Deposit {
  return {
    id: '00000000-0610-4000-8000-000000000001',
    code: 'C001001',
    reservationId: RES_ID,
    reservationRoomId: ROOM_ID,
    amount: 500_000,
    amountVnd: 500_000,
    amountUsd: '0.00',
    currencyCode: 'VND',
    exchangeRate: 1,
    paymentMethodId: '00000000-0004-4000-8000-000000000001',
    receivedAt: '2026-04-01T10:00:00+07:00',
    cashierId: '00000000-0002-4000-8000-000000000001',
    cashierName: 'Nguyen Van Minh',
    note: null,
    status: 'ACTIVE',
    refundAmount: 0,
    refundAmountUsd: '0.00',
    refundedAt: null,
    refundedBy: null,
    refundedByName: null,
    availableVnd: 500_000,
    createdAt: '2026-04-01T10:00:00+07:00',
    createdBy: '00000000-0002-4000-8000-000000000001',
    createdByName: 'Nguyen Van Minh',
    cancelReason: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelledByName: null,
    ...overrides,
  };
}

function makeBaseInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: '00000000-0620-4000-8000-000000000001',
    code: 'P022501',
    reservationId: RES_ID,
    receiptType: 'NORMAL',
    customerName: 'Nguyen Van A',
    companyId: null,
    taxCode: null,
    address: null,
    status: 'PAID',
    paidAt: '2026-04-01T12:00:00+07:00',
    cashierId: '00000000-0002-4000-8000-000000000001',
    cashierName: 'Nguyen Van Minh',
    printFlags: {
      combineRooms: false,
      groupByPrice: false,
      hidePrice: false,
      multipleCurrencies: false,
      wholeGroup: false,
    },
    lines: [
      {
        id: '00000000-0621-4000-8000-000000000001',
        reservationRoomId: ROOM_ID,
        roomNightId: NIGHT_1,
        paymentTransferId: null,
        description: 'Room night 2026-04-01',
        amountVnd: 1_000_000,
      },
      {
        id: '00000000-0621-4000-8000-000000000002',
        reservationRoomId: ROOM_ID,
        roomNightId: NIGHT_2,
        paymentTransferId: null,
        description: 'Room night 2026-04-02',
        amountVnd: 1_000_000,
      },
    ],
    payments: [
      {
        id: '00000000-0622-4000-8000-000000000001',
        amount: 2_000_000,
        amountUsd: '0.00',
        exchangeRate: 1,
        amountVnd: 2_000_000,
        currencyCode: 'VND',
        paymentMethodId: '00000000-0004-4000-8000-000000000001',
      },
    ],
    deposits: [],
    totalVnd: 2_000_000,
    paidVnd: 2_000_000,
    remainingVnd: 0,
    createdAt: '2026-04-01T12:00:00+07:00',
    createdBy: '00000000-0002-4000-8000-000000000001',
    createdByName: 'Nguyen Van Minh',
    cancelReason: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelledByName: null,
    ...overrides,
  };
}

describe('finance-helpers', () => {
  it('handles exact USD string parsing, validation, formatting, and BigInt VND conversion', () => {
    expect(isValidUsdInput('120')).toBe(true);
    expect(isValidUsdInput('120.5')).toBe(true);
    expect(isValidUsdInput('120.55')).toBe(true);
    expect(isValidUsdInput('120.555')).toBe(false);
    expect(isValidUsdInput('-10')).toBe(false);

    expect(usdCentsBigInt('120.5')).toBe(BigInt(12050));
    expect(usdCentsBigInt('-0.05')).toBe(BigInt(-5));
    expect(formatUsdCents(BigInt(12050))).toBe('120.50');
    expect(normalizeUsd2('45.1')).toBe('45.10');

    // Half-up rounding parity with BE-07 moneyVnd
    expect(convertUsdToVndBigInt('10.00', 25_000)).toBe(BigInt(250_000));
    expect(convertUsdToVndBigInt('0.01', 25_050)).toBe(BigInt(251));
    expect(convertUsdToVndBigInt('0.01', 25_049)).toBe(BigInt(250));
    expect(
      moneyInputToVndBigInt({
        currencyCode: 'VND',
        amount: 345_000,
        amountUsd: '0.00',
        exchangeRate: 1,
      }),
    ).toBe(BigInt(345_000));
  });

  it('allocates night discounts cumulatively preserving every dong without float loss', () => {
    const nights = [
      { id: 'n1', priceVnd: 1_000_000 },
      { id: 'n2', priceVnd: 1_000_000 },
      { id: 'n3', priceVnd: 1_000_000 },
    ];
    const allocated = allocateNightAmounts(nights, 10, 1, false);
    const total = allocated.reduce((sum, item) => sum + item.amountVnd, 0);
    // 3,000,000 - 300,000 (10%) - 1 = 2,699,999
    expect(total).toBe(2_699_999);
    expect(allocated.map((a) => a.amountVnd)).toEqual([899_999, 900_000, 900_000]);

    const foc = allocateNightAmounts(nights, 0, 0, true);
    expect(foc.every((a) => a.amountVnd === 0)).toBe(true);
  });

  it('computes effective room night amounts with transfer offsets and max transferable', () => {
    const room: Folio['rooms'][number] = {
      reservationRoomId: ROOM_ID,
      roomNumber: '204',
      totalVnd: 2_000_000,
      discountVnd: 0,
      depositVnd: 0,
      paidVnd: 0,
      transfersInVnd: 0,
      transfersOutVnd: 500_000,
      remainingVnd: 1_500_000,
    };
    const lines: Folio['lines'][number][] = [
      {
        reservationRoomId: ROOM_ID,
        roomNightId: NIGHT_1,
        stayDate: '2026-04-01',
        priceVnd: 1_000_000,
        discountVnd: 0,
        amountVnd: 1_000_000,
        invoiced: false,
      },
      {
        reservationRoomId: ROOM_ID,
        roomNightId: NIGHT_2,
        stayDate: '2026-04-02',
        priceVnd: 1_000_000,
        discountVnd: 0,
        amountVnd: 1_000_000,
        invoiced: false,
      },
    ];

    const effective = computeRoomNightEffectiveAmounts(room, lines, []);
    expect(effective.get(NIGHT_1)).toEqual({
      effectiveAmountVnd: 750_000,
      transferDeductionVnd: 250_000,
    });
    expect(effective.get(NIGHT_2)).toEqual({
      effectiveAmountVnd: 750_000,
      transferDeductionVnd: 250_000,
    });
    expect(computeMaxTransferableVnd(room, lines, [])).toBe(1_500_000);
  });

  it('throws ApiClientError 422 when negative transfer offset occurs instead of clamping silently', () => {
    const room: Folio['rooms'][number] = {
      reservationRoomId: ROOM_ID,
      roomNumber: '204',
      totalVnd: 2_000_000,
      discountVnd: 0,
      depositVnd: 0,
      paidVnd: 800_000,
      transfersInVnd: 0,
      transfersOutVnd: 100_000,
      remainingVnd: 1_100_000,
    };
    const lines: Folio['lines'][number][] = [
      {
        reservationRoomId: ROOM_ID,
        roomNightId: NIGHT_1,
        stayDate: '2026-04-01',
        priceVnd: 1_000_000,
        discountVnd: 0,
        amountVnd: 1_000_000,
        invoiced: true,
      },
      {
        reservationRoomId: ROOM_ID,
        roomNightId: NIGHT_2,
        stayDate: '2026-04-02',
        priceVnd: 1_000_000,
        discountVnd: 0,
        amountVnd: 1_000_000,
        invoiced: false,
      },
    ];
    const paidInvoices: Invoice[] = [
      {
        id: '00000000-0620-4000-8000-000000000099',
        code: 'P000099',
        reservationId: RES_ID,
        receiptType: 'NORMAL',
        customerName: null,
        companyId: null,
        taxCode: null,
        address: null,
        status: 'PAID',
        paidAt: '2026-04-01T10:00:00+07:00',
        cashierId: '00000000-0001-4000-8000-000000000001',
        cashierName: 'Minh',
        printFlags: {
          combineRooms: false,
          groupByPrice: false,
          hidePrice: false,
          multipleCurrencies: false,
          wholeGroup: false,
        },
        lines: [
          {
            id: '00000000-0621-4000-8000-000000000099',
            reservationRoomId: ROOM_ID,
            roomNightId: NIGHT_1,
            paymentTransferId: null,
            description: 'Night 1 discounted by prior transfer',
            amountVnd: 800_000,
          },
        ],
        payments: [],
        deposits: [],
        totalVnd: 800_000,
        paidVnd: 800_000,
        remainingVnd: 0,
        createdAt: '2026-04-01T10:00:00+07:00',
        createdBy: '00000000-0001-4000-8000-000000000001',
        createdByName: 'Minh',
        cancelReason: null,
        cancelledAt: null,
        cancelledBy: null,
        cancelledByName: null,
      },
    ];

    let caught: unknown = null;
    try {
      computeRoomNightEffectiveAmounts(room, lines, paidInvoices);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ApiClientError);
    const tVi = (key: KnownApiErrorKey) => viMessages.apiErrors[key];
    const tEn = (key: KnownApiErrorKey) => enMessages.apiErrors[key];
    expect(formatApiErrorMessage(caught, tVi, { context: 'finance', locale: 'vi' })).toBe(
      'Hủy chuyển thanh toán hoặc hóa đơn trước khi lập lại.',
    );
    expect(formatApiErrorMessage(caught, tEn, { context: 'finance', locale: 'en' })).toBe(
      enMessages.apiErrors.BUSINESS_RULE,
    );
  });

  it('determines deposit applicability by room scope and wholeGroup toggle', () => {
    const room1Deposit = makeBaseDeposit({ reservationRoomId: ROOM_ID });
    const bookingDeposit = makeBaseDeposit({ reservationRoomId: null });
    const cancelledDeposit = makeBaseDeposit({ status: 'CANCELLED', availableVnd: 0 });
    const activeRooms = new Set([ROOM_ID, ROOM_ID_2]);

    expect(
      isDepositApplicableToSelection(room1Deposit, new Set([ROOM_ID]), false, activeRooms),
    ).toBe(true);
    expect(
      isDepositApplicableToSelection(room1Deposit, new Set([ROOM_ID_2]), false, activeRooms),
    ).toBe(false);
    expect(
      isDepositApplicableToSelection(room1Deposit, new Set([ROOM_ID_2]), true, activeRooms),
    ).toBe(true);
    expect(isDepositApplicableToSelection(bookingDeposit, new Set(), false, activeRooms)).toBe(false);
    expect(isDepositApplicableToSelection(bookingDeposit, new Set(), true, activeRooms)).toBe(true);
    expect(
      isDepositApplicableToSelection(cancelledDeposit, new Set([ROOM_ID]), false, activeRooms),
    ).toBe(false);
  });

  it('builds printable invoice rows honoring combineRooms, groupByPrice, hidePrice, and transfers', () => {
    const invoice = makeBaseInvoice({
      lines: [
        ...makeBaseInvoice().lines,
        {
          id: '00000000-0621-4000-8000-000000000003',
          reservationRoomId: ROOM_ID,
          roomNightId: null,
          paymentTransferId: '00000000-0630-4000-8000-000000000001',
          description: 'Transfer from P203',
          amountVnd: 300_000,
        },
      ],
    });
    const labels = {
      roomPrefix: 'P.',
      combinedRoomCharges: 'Room charges',
      groupRoomSummary: 'Group charges',
      transferredCharge: 'Transferred',
      nightUnit: 'dem',
    };
    const catalog = { roomClasses: [] } as unknown as CatalogResponse;

    const groupedRows = buildPrintableInvoiceRows({
      invoice,
      flags: {
        combineRooms: false,
        groupByPrice: true,
        hidePrice: false,
        multipleCurrencies: false,
        wholeGroup: false,
      },
      catalog,
      labels,
    });
    expect(groupedRows).toHaveLength(2);
    expect(groupedRows[0]?.quantity).toBe(2);
    expect(groupedRows[0]?.amountVnd).toBe(2_000_000);
    expect(groupedRows[1]?.isTransfer).toBe(true);

    const combinedHiddenRows = buildPrintableInvoiceRows({
      invoice,
      flags: {
        combineRooms: true,
        groupByPrice: false,
        hidePrice: true,
        multipleCurrencies: false,
        wholeGroup: false,
      },
      catalog,
      labels,
    });
    expect(combinedHiddenRows[0]?.unitPriceVnd).toBeNull();
    expect(combinedHiddenRows[1]?.unitPriceVnd).toBeNull();
  });

  it('formats signed amounts, approx USD, and status badge variants', () => {
    expect(formatSignedVnd(500_000)).toBe('+500.000 ₫');
    expect(formatSignedVnd(-200_000)).toBe('-200.000 ₫');
    expect(formatSignedVnd(0)).toBe('0 ₫');
    expect(formatVndAsUsdApprox(2_500_000, 25_000)).toBe('$100.00');
    expect(formatVndAsUsdApprox(-250_000, 25_000)).toBe('-$10.00');

    expect(getDepositStatusBadgeVariant('ACTIVE')).toBe('success');
    expect(getDepositStatusBadgeVariant('APPLIED')).toBe('info');
    expect(getDepositStatusBadgeVariant('REFUNDED')).toBe('warning');
    expect(getDepositStatusBadgeVariant('CANCELLED')).toBe('danger');
    expect(getInvoiceStatusBadgeVariant('PAID')).toBe('success');
    expect(getInvoiceStatusBadgeVariant('CANCELLED')).toBe('danger');
    expect(getTransferStatusBadgeVariant('ACTIVE')).toBe('info');
    expect(getTransferStatusBadgeVariant('CANCELLED')).toBe('danger');
  });

  it('maps 409 conflict in invoice context to INVOICE_CONFLICT and formats localized message', () => {
    expect(mapApiErrorToI18nKey('CONFLICT', 409, 'invoice')).toBe('INVOICE_CONFLICT');
    expect(mapApiErrorToI18nKey(undefined, 409, 'invoice')).toBe('INVOICE_CONFLICT');
    expect(mapApiErrorToI18nKey('CONFLICT', 409, 'finance')).toBe('CONFLICT');

    const conflictErr = new ApiClientError(409, {
      code: 'CONFLICT',
      message: 'Room night already invoiced',
    });
    const formatted = formatApiErrorMessage(conflictErr, (key) => `i18n:${key}`, {
      context: 'invoice',
      locale: 'vi',
    });
    expect(formatted).toBe('i18n:INVOICE_CONFLICT');

    const bizErr = new ApiClientError(422, {
      code: 'BUSINESS_RULE',
      message: 'Vượt quá số dư khả dụng của cọc',
    });
    expect(
      formatApiErrorMessage(bizErr, (key) => `i18n:${key}`, {
        context: 'finance',
        locale: 'vi',
      }),
    ).toBe('Vượt quá số dư khả dụng của cọc');
  });
});
