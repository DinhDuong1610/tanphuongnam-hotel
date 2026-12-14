import {
  Deposit,
  Invoice,
  PaymentTransfer,
  PaymentVoucher,
  type Reservation,
} from '@tpn/contracts';
import { addDaysIso } from '@tpn/ui';
import { MOCK_STAFF_USERS, mockCatalog } from './catalog';

function finUuid(group: number, index: number): string {
  const gHex = group.toString(16).padStart(4, '0');
  const iHex = index.toString(16).padStart(12, '0');
  return `00000000-${gHex}-4000-8000-${iHex}`;
}

export interface SeedFinanceState {
  deposits: Deposit[];
  invoices: Invoice[];
  transfers: PaymentTransfer[];
  vouchers: PaymentVoucher[];
}

export function buildSeedFinanceData(
  reservations: readonly Reservation[],
  todayIso: string,
): SeedFinanceState {
  const minh = MOCK_STAFF_USERS.find((u) => u.username === 'minh') ?? MOCK_STAFF_USERS[0]!;
  const huyen = MOCK_STAFF_USERS.find((u) => u.username === 'huyen') ?? MOCK_STAFF_USERS[0]!;
  const cashId = mockCatalog.paymentMethods.find((p) => p.code === 'CASH')!.id;
  const bankId = mockCatalog.paymentMethods.find((p) => p.code === 'BANK_TRANSFER')!.id;

  const deposits: Deposit[] = [];
  const invoices: Invoice[] = [];
  let depSeq = 1001;
  let invSeq = 22501;

  for (const res of reservations) {
    for (const room of res.rooms) {
      if (room.depositVnd > 0) {
        const code = `C${String(depSeq).padStart(6, '0')}`;
        depSeq += 1;
        deposits.push(
          Deposit.parse({
            id: finUuid(0x0610, deposits.length + 1),
            code,
            reservationId: res.id,
            reservationRoomId: room.id,
            amount: room.depositVnd,
            amountVnd: room.depositVnd,
            amountUsd: '0.00',
            currencyCode: 'VND',
            exchangeRate: 1,
            paymentMethodId: res.kind === 'GROUP' ? bankId : cashId,
            receivedAt: res.createdAt,
            cashierId: minh.id,
            cashierName: minh.fullName,
            note: `Cọc phòng ${room.roomNumber ?? room.roomClassCode}`,
            status: 'ACTIVE',
            refundAmount: 0,
            refundAmountUsd: '0.00',
            refundedAt: null,
            refundedBy: null,
            refundedByName: null,
            availableVnd: room.depositVnd,
            createdAt: res.createdAt,
            createdBy: minh.id,
            createdByName: minh.fullName,
            cancelReason: null,
            cancelledAt: null,
            cancelledBy: null,
            cancelledByName: null,
          }),
        );
      }

      if (room.paidVnd > 0) {
        const code = `P${String(invSeq).padStart(6, '0')}`;
        invSeq += 1;
        const paidAt = room.checkedOutAt ?? res.createdAt;
        const repGuest =
          room.guests.find((g) => g.isRepresentative)?.guest.fullName ??
          room.guests[0]?.guest.fullName ??
          res.bookerName ??
          res.code;
        const lines = room.roomNights.map((n, idx) => ({
          id: finUuid(0x0621, invoices.length * 20 + idx + 1),
          reservationRoomId: room.id,
          roomNightId: n.id,
          paymentTransferId: null,
          description: `Room night ${n.stayDate}`,
          amountVnd: n.priceVnd,
        }));
        const lineSum = lines.reduce((acc, l) => acc + l.amountVnd, 0);
        const totalVnd = lineSum;
        const paidVnd = room.paidVnd;

        invoices.push(
          Invoice.parse({
            id: finUuid(0x0620, invoices.length + 1),
            code,
            reservationId: res.id,
            receiptType: 'NORMAL',
            customerName: repGuest,
            companyId: res.companyId,
            taxCode: null,
            address: null,
            status: 'PAID',
            paidAt,
            cashierId: minh.id,
            cashierName: minh.fullName,
            printFlags: {
              combineRooms: false,
              groupByPrice: false,
              hidePrice: false,
              multipleCurrencies: false,
              wholeGroup: false,
            },
            lines,
            payments: [
              {
                id: finUuid(0x0622, invoices.length + 1),
                amount: paidVnd,
                amountUsd: '0.00',
                exchangeRate: 1,
                amountVnd: paidVnd,
                currencyCode: 'VND',
                paymentMethodId: res.paymentMethodId,
              },
            ],
            deposits: [],
            totalVnd,
            paidVnd,
            remainingVnd: totalVnd - paidVnd,
            createdAt: paidAt,
            createdBy: minh.id,
            createdByName: minh.fullName,
            cancelReason: null,
            cancelledAt: null,
            cancelledBy: null,
            cancelledByName: null,
          }),
        );
      }
    }
  }

  // Add 1 historical cancelled deposit and 1 refunded deposit on past checked-out bookings
  const histRes1 = reservations.find((r) => r.code === 'W031911');
  if (histRes1) {
    deposits.push(
      Deposit.parse({
        id: finUuid(0x0610, deposits.length + 1),
        code: `C${String(depSeq).padStart(6, '0')}`,
        reservationId: histRes1.id,
        reservationRoomId: histRes1.rooms[0]?.id ?? null,
        amount: 500_000,
        amountVnd: 500_000,
        amountUsd: '0.00',
        currencyCode: 'VND',
        exchangeRate: 1,
        paymentMethodId: cashId,
        receivedAt: `${addDaysIso(todayIso, -20)}T10:00:00+07:00`,
        cashierId: minh.id,
        cashierName: minh.fullName,
        note: 'Khách đổi lịch bay',
        status: 'CANCELLED',
        refundAmount: 0,
        refundAmountUsd: '0.00',
        refundedAt: null,
        refundedBy: null,
        refundedByName: null,
        availableVnd: 0,
        createdAt: `${addDaysIso(todayIso, -20)}T10:00:00+07:00`,
        createdBy: minh.id,
        createdByName: minh.fullName,
        cancelReason: 'Khách hủy phiếu thu cọc',
        cancelledAt: `${addDaysIso(todayIso, -19)}T11:15:00+07:00`,
        cancelledBy: huyen.id,
        cancelledByName: huyen.fullName,
      }),
    );
    depSeq += 1;
  }

  const histRes2 = reservations.find((r) => r.code === 'W031912');
  if (histRes2) {
    deposits.push(
      Deposit.parse({
        id: finUuid(0x0610, deposits.length + 1),
        code: `C${String(depSeq).padStart(6, '0')}`,
        reservationId: histRes2.id,
        reservationRoomId: histRes2.rooms[0]?.id ?? null,
        amount: 1_000_000,
        amountVnd: 1_000_000,
        amountUsd: '0.00',
        currencyCode: 'VND',
        exchangeRate: 1,
        paymentMethodId: bankId,
        receivedAt: `${addDaysIso(todayIso, -15)}T09:00:00+07:00`,
        cashierId: huyen.id,
        cashierName: huyen.fullName,
        note: 'Cọc chuyển khoản, đã hoàn trả toàn bộ',
        status: 'REFUNDED',
        refundAmount: 1_000_000,
        refundAmountUsd: '0.00',
        refundedAt: `${addDaysIso(todayIso, -14)}T15:30:00+07:00`,
        refundedBy: minh.id,
        refundedByName: minh.fullName,
        availableVnd: 0,
        createdAt: `${addDaysIso(todayIso, -15)}T09:00:00+07:00`,
        createdBy: huyen.id,
        createdByName: huyen.fullName,
        cancelReason: null,
        cancelledAt: null,
        cancelledBy: null,
        cancelledByName: null,
      }),
    );
    depSeq += 1;
  }

  const histRes3 = reservations.find((r) => r.code === 'W031913');
  if (histRes3 && histRes3.rooms[0]) {
    const room = histRes3.rooms[0];
    invoices.push(
      Invoice.parse({
        id: finUuid(0x0620, invoices.length + 1),
        code: `P${String(invSeq).padStart(6, '0')}`,
        reservationId: histRes3.id,
        receiptType: 'VAT',
        customerName: 'Công ty TNHH Du Lịch Miền Trung',
        companyId: histRes3.companyId,
        taxCode: '0401999888',
        address: '120 Nguyễn Văn Linh, Đà Nẵng',
        status: 'CANCELLED',
        paidAt: `${addDaysIso(todayIso, -10)}T11:00:00+07:00`,
        cashierId: huyen.id,
        cashierName: huyen.fullName,
        printFlags: {
          combineRooms: false,
          groupByPrice: false,
          hidePrice: false,
          multipleCurrencies: false,
          wholeGroup: false,
        },
        lines: room.roomNights.map((n, idx) => ({
          id: finUuid(0x0623, idx + 1),
          reservationRoomId: room.id,
          roomNightId: n.id,
          paymentTransferId: null,
          description: `Room night ${n.stayDate}`,
          amountVnd: n.priceVnd,
        })),
        payments: [],
        deposits: [],
        totalVnd: room.totalVnd,
        paidVnd: room.totalVnd,
        remainingVnd: 0,
        createdAt: `${addDaysIso(todayIso, -10)}T11:00:00+07:00`,
        createdBy: huyen.id,
        createdByName: huyen.fullName,
        cancelReason: 'Xuất nhầm mã số thuế công ty',
        cancelledAt: `${addDaysIso(todayIso, -10)}T11:30:00+07:00`,
        cancelledBy: minh.id,
        cancelledByName: minh.fullName,
      }),
    );
  }

  const reasons = mockCatalog.voucherReasons;
  const findReasonId = (name: string) =>
    reasons.find((r) => r.name === name)?.id ?? reasons[0]!.id;

  const vouchers: PaymentVoucher[] = [
    PaymentVoucher.parse({
      id: finUuid(0x0630, 1),
      code: '002660',
      receiver: 'Công ty Điện lực Đà Nẵng',
      address: '35 Phan Đình Phùng, Đà Nẵng',
      accountingDate: addDaysIso(todayIso, -2),
      paymentMethodId: bankId,
      reasonId: findReasonId('Chi tiền điện'),
      amount: 12_450_000,
      note: 'Thanh toán tiền điện tháng trước',
      createdAt: `${addDaysIso(todayIso, -2)}T09:15:00+07:00`,
      createdBy: minh.id,
      createdByName: minh.fullName,
      deletedAt: null,
      deletedBy: null,
      deletedByName: null,
      cancelReason: null,
      cancelledAt: null,
      cancelledBy: null,
      cancelledByName: null,
    }),
    PaymentVoucher.parse({
      id: finUuid(0x0630, 2),
      code: '002661',
      receiver: 'Xưởng Giặt Là Sạch Sẽ',
      address: '88 Nguyễn Hữu Thọ, Đà Nẵng',
      accountingDate: addDaysIso(todayIso, -1),
      paymentMethodId: cashId,
      reasonId: findReasonId('Chi tiền giặt là'),
      amount: 1_850_000,
      note: 'Giặt ga gối định kỳ tuần 2',
      createdAt: `${addDaysIso(todayIso, -1)}T14:20:00+07:00`,
      createdBy: huyen.id,
      createdByName: huyen.fullName,
      deletedAt: null,
      deletedBy: null,
      deletedByName: null,
      cancelReason: null,
      cancelledAt: null,
      cancelledBy: null,
      cancelledByName: null,
    }),
    PaymentVoucher.parse({
      id: finUuid(0x0630, 3),
      code: '002662',
      receiver: 'Nhà sách Phương Nam',
      address: '153 Phan Châu Trinh, Đà Nẵng',
      accountingDate: todayIso,
      paymentMethodId: cashId,
      reasonId: findReasonId('Chi văn phòng phẩm'),
      amount: 420_000,
      note: 'Giấy in A4 và mực in bill lễ tân',
      createdAt: `${todayIso}T08:40:00+07:00`,
      createdBy: minh.id,
      createdByName: minh.fullName,
      deletedAt: null,
      deletedBy: null,
      deletedByName: null,
      cancelReason: null,
      cancelledAt: null,
      cancelledBy: null,
      cancelledByName: null,
    }),
    PaymentVoucher.parse({
      id: finUuid(0x0630, 4),
      code: '002663',
      receiver: 'Cửa hàng Nước Khoáng',
      address: 'Đà Nẵng',
      accountingDate: todayIso,
      paymentMethodId: cashId,
      reasonId: findReasonId('Chi mua đồ free'),
      amount: 600_000,
      note: 'Nước suối miễn phí đặt phòng khách',
      createdAt: `${todayIso}T09:10:00+07:00`,
      createdBy: minh.id,
      createdByName: minh.fullName,
      deletedAt: `${todayIso}T09:30:00+07:00`,
      deletedBy: minh.id,
      deletedByName: minh.fullName,
      cancelReason: 'Nhập trùng hóa đơn nhà cung cấp',
      cancelledAt: null,
      cancelledBy: null,
      cancelledByName: null,
    }),
  ];

  return {
    deposits,
    invoices,
    transfers: [],
    vouchers,
  };
}
