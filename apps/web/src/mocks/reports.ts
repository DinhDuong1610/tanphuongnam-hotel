import {
  type CashierGroup,
  type CashierRow,
  reportDefinitions,
  type ReportHeader,
  type ReportName,
  type ReportQuery,
  type ReportResponse,
} from '@tpn/contracts';
import { addDaysIso, toHotelDayjs } from '@tpn/ui';
import type { z } from 'zod';
import {
  allocateNightAmounts,
  formatUsdCents,
  usdCentsBigInt,
} from '@/components/finance/finance-helpers';
import { mockCatalog } from './data/catalog';
import { getMockReportsContext } from './state';

const REPORT_TITLES: Record<ReportName, string> = {
  cashier: 'Báo cáo thu ngân',
  'room-status-daily': 'Tình trạng phòng trong ngày',
  'monthly-bookings-by-company': 'Đặt phòng tháng theo công ty',
  'front-desk-room-revenue': 'Bảng kê tiền phòng tại lễ tân',
  'daily-revenue': 'Doanh thu hằng ngày',
  'stay-list': 'Danh sách đặt phòng',
  'guests-in-house': 'Khách lưu trú',
  occupancy: 'Công suất phòng và ADR RevPAR',
  'company-debt': 'Công nợ theo công ty',
};

const LOCKED_HK_STATUSES = new Set(['LOCKED', 'OUT_OF_ORDER', 'REPAIR']);

function toHotelDate(iso: string): string {
  return toHotelDayjs(iso)?.format('YYYY-MM-DD') ?? iso.slice(0, 10);
}

function getReportPeriod(query: ReportQuery): { from: string; to: string } {
  if ('date' in query) {
    return { from: query.date, to: query.date };
  }
  if ('month' in query) {
    const start = new Date(`${query.month}-01T00:00:00Z`);
    start.setUTCMonth(start.getUTCMonth() + 1);
    const endIso = new Date(start.getTime() - 86_400_000).toISOString().slice(0, 10);
    return { from: `${query.month}-01`, to: endIso };
  }
  return { from: query.from, to: query.to };
}

function enumerateDates(from: string, to: string): string[] {
  const result: string[] = [];
  let cursor = from;
  for (let guard = 0; guard < 370 && cursor <= to; guard += 1) {
    result.push(cursor);
    cursor = addDaysIso(cursor, 1);
  }
  return result;
}

function isRoomActive(status: string): boolean {
  return status !== 'CANCELLED' && status !== 'NO_SHOW';
}

function isRoomOccupiedOnDate(
  room: { status: string; checkedInAt: string | null; checkedOutAt: string | null; departureAt: string },
  date: string,
): boolean {
  if (!isRoomActive(room.status) || !room.checkedInAt) return false;
  const arrival = toHotelDate(room.checkedInAt);
  const departure = toHotelDate(room.checkedOutAt ?? room.departureAt);
  return arrival <= date && (date < departure || (arrival === departure && date === arrival));
}

export function buildMockReport(name: ReportName, rawQuery: ReportQuery): ReportResponse {
  const ctx = getMockReportsContext();
  const period = getReportPeriod(rawQuery);
  const header: ReportHeader = {
    hotelName: 'TAN PHUONG NAM HOTEL',
    address: '494A Đường 2/9, P. Hòa Cường Nam, Q. Hải Châu, TP Đà Nẵng',
    title: REPORT_TITLES[name],
    period,
    generatedAt: ctx.generatedAt,
    generatedByName: ctx.generatedByName,
  };

  const companyById = new Map(ctx.companies.map((c) => [c.id, c]));
  const methodById = new Map(mockCatalog.paymentMethods.map((m) => [m.id, m]));
  const customerTypeById = new Map(mockCatalog.customerTypes.map((ct) => [ct.id, ct]));
  const marketById = new Map(mockCatalog.markets.map((m) => [m.id, m]));
  const roomClassById = new Map(ctx.roomClasses.map((rc) => [rc.id, rc]));
  const reservationById = new Map(ctx.reservations.map((r) => [r.id, r]));

  if (name === 'cashier') {
    const targetDate = period.from;
    const rows: z.infer<typeof CashierRow>[] = [];

    const summarizeReservation = (reservationId: string) => {
      const res = reservationById.get(reservationId);
      if (!res) {
        return {
          bookingCode: '',
          rooms: '',
          companyName: '',
          guestName: '',
          arrivalDate: '',
          departureDate: '',
        };
      }
      const rooms = res.rooms;
      const guestNames = rooms
        .flatMap((rm) => rm.guests.map((g) => g.guest.fullName))
        .filter(Boolean);
      const arrivalDates = rooms.map((rm) => toHotelDate(rm.arrivalAt)).sort();
      const departureDates = rooms.map((rm) => toHotelDate(rm.departureAt)).sort();
      return {
        bookingCode: res.code,
        rooms: rooms
          .map((rm) => rm.roomNumber ?? '')
          .filter(Boolean)
          .join(', '),
        companyName: res.companyId ? (companyById.get(res.companyId)?.name ?? '') : '',
        guestName: guestNames.join(', ') || res.groupName || res.bookerName || '',
        arrivalDate: arrivalDates[0] ?? '',
        departureDate: departureDates[departureDates.length - 1] ?? '',
      };
    };

    const depositCodeById = new Map(ctx.deposits.map((d) => [d.id, d]));

    for (const inv of ctx.invoices) {
      if (inv.status !== 'PAID' || toHotelDate(inv.paidAt) !== targetDate) continue;
      const summary = summarizeReservation(inv.reservationId);
      const totalVnd = inv.lines.reduce((acc, l) => acc + l.amountVnd, 0);
      const appliedDepositVnd = inv.deposits.reduce((acc, d) => acc + d.appliedVnd, 0);

      inv.payments.forEach((p, idx) => {
        const methodName = methodById.get(p.paymentMethodId)?.name ?? 'Tiền mặt';
        rows.push({
          ...summary,
          section: 'payments',
          methodId: p.paymentMethodId,
          methodName,
          code: inv.code,
          coBill: inv.code,
          staffName: inv.cashierName ?? ctx.generatedByName,
          guestName: inv.customerName ?? summary.guestName,
          documentDate: inv.paidAt,
          currencyCode: p.currencyCode,
          amountUsd: p.amountUsd,
          totalVnd: idx === 0 ? totalVnd : 0,
          depositVnd: idx === 0 ? appliedDepositVnd : 0,
          paidVnd: p.amountVnd,
          refundVnd: 0,
          refundDate: null,
          amountVnd: p.amountVnd,
          status: inv.status,
        });
      });

      if (inv.payments.length === 0) {
        const res = reservationById.get(inv.reservationId);
        const firstAppliedDeposit = inv.deposits[0]
          ? depositCodeById.get(inv.deposits[0].depositId)
          : undefined;
        const fallbackMethodId =
          firstAppliedDeposit?.paymentMethodId ??
          res?.paymentMethodId ??
          mockCatalog.paymentMethods[0]!.id;
        const fallbackMethodName = methodById.get(fallbackMethodId)?.name ?? 'Tiền mặt';
        const netVnd = totalVnd - appliedDepositVnd;

        rows.push({
          ...summary,
          section: 'payments',
          methodId: fallbackMethodId,
          methodName: fallbackMethodName,
          code: inv.code,
          coBill: inv.code,
          staffName: inv.cashierName ?? ctx.generatedByName,
          guestName: inv.customerName ?? summary.guestName,
          documentDate: inv.paidAt,
          currencyCode: 'VND',
          amountUsd: '0.00',
          totalVnd,
          depositVnd: appliedDepositVnd,
          paidVnd: netVnd,
          refundVnd: 0,
          refundDate: null,
          amountVnd: netVnd,
          status: inv.status,
        });
      }
    }

    for (const dep of ctx.deposits) {
      if (dep.status === 'CANCELLED') continue;
      const receivedToday = toHotelDate(dep.receivedAt) === targetDate;
      const refundedToday = Boolean(dep.refundedAt && toHotelDate(dep.refundedAt) === targetDate);
      if (!receivedToday && !refundedToday) continue;

      const summary = summarizeReservation(dep.reservationId);
      const amountVnd = receivedToday ? dep.amountVnd : 0;
      const refundVnd = refundedToday ? dep.refundAmount : 0;
      const appliedBills = ctx.invoices
        .filter(
          (i) => i.status === 'PAID' && i.deposits.some((applied) => applied.depositId === dep.id),
        )
        .map((i) => i.code)
        .join(', ');

      rows.push({
        ...summary,
        section: 'deposits',
        methodId: dep.paymentMethodId,
        methodName: methodById.get(dep.paymentMethodId)?.name ?? 'Tiền mặt',
        code: dep.code,
        coBill: appliedBills,
        staffName: dep.cashierName ?? ctx.generatedByName,
        documentDate: receivedToday ? dep.receivedAt : (dep.refundedAt ?? dep.receivedAt),
        currencyCode: dep.currencyCode,
        amountUsd: receivedToday ? dep.amountUsd : '0.00',
        totalVnd: 0,
        depositVnd: amountVnd,
        paidVnd: 0,
        refundVnd,
        refundDate: refundedToday ? dep.refundedAt : null,
        amountVnd: amountVnd - refundVnd,
        status: dep.status,
      });
    }

    for (const voucher of ctx.vouchers) {
      if (voucher.deletedAt || voucher.cancelledAt) continue;
      if (voucher.accountingDate !== targetDate) continue;

      rows.push({
        section: 'vouchers',
        methodId: voucher.paymentMethodId,
        methodName: methodById.get(voucher.paymentMethodId)?.name ?? 'Tiền mặt',
        code: voucher.code,
        bookingCode: '',
        coBill: '',
        rooms: '',
        companyName: '',
        guestName: voucher.receiver,
        arrivalDate: '',
        departureDate: '',
        staffName: voucher.createdByName ?? ctx.generatedByName,
        documentDate: targetDate,
        currencyCode: 'VND',
        amountUsd: '0.00',
        totalVnd: 0,
        depositVnd: 0,
        paidVnd: voucher.amount,
        refundVnd: 0,
        refundDate: null,
        amountVnd: voucher.amount,
        status: 'ACTIVE',
      });
    }

    const sectionOrder = { payments: 0, deposits: 1, vouchers: 2 } as const;
    rows.sort(
      (a, b) =>
        sectionOrder[a.section] - sectionOrder[b.section] ||
        a.methodName.localeCompare(b.methodName, 'vi') ||
        a.documentDate.localeCompare(b.documentDate) ||
        a.code.localeCompare(b.code),
    );

    const groupsMap = new Map<string, z.infer<typeof CashierGroup>>();
    for (const r of rows) {
      const key = `${r.section}:${r.methodId}`;
      const existing = groupsMap.get(key) ?? {
        section: r.section,
        methodId: r.methodId,
        methodName: r.methodName,
        amountVnd: 0,
        amountUsd: '0.00',
        totalVnd: 0,
        depositVnd: 0,
        paidVnd: 0,
        refundVnd: 0,
      };
      existing.amountVnd += r.amountVnd;
      existing.totalVnd += r.totalVnd;
      existing.depositVnd += r.depositVnd;
      existing.paidVnd += r.paidVnd;
      existing.refundVnd += r.refundVnd;
      existing.amountUsd = formatUsdCents(
        usdCentsBigInt(existing.amountUsd) + usdCentsBigInt(r.amountUsd),
      );
      groupsMap.set(key, existing);
    }

    const sumSection = (sec: 'payments' | 'deposits' | 'vouchers') =>
      rows.filter((r) => r.section === sec).reduce((acc, r) => acc + r.amountVnd, 0);

    const paymentsVnd = sumSection('payments');
    const depositsVnd = sumSection('deposits');
    const vouchersVnd = sumSection('vouchers');
    const refundsVnd = rows.reduce((acc, r) => acc + r.refundVnd, 0);

    return reportDefinitions.cashier.response.parse({
      header,
      rows,
      groups: Array.from(groupsMap.values()),
      totals: {
        paymentsVnd,
        depositsVnd,
        vouchersVnd,
        refundsVnd,
        grandTotalVnd: paymentsVnd + depositsVnd - vouchersVnd,
      },
    });
  }

  const { from, to } = period;
  const days = enumerateDates(from, to);
  const windowStartMs = Date.parse(`${from}T00:00:00+07:00`);
  const windowEndMs = Date.parse(`${addDaysIso(to, 1)}T00:00:00+07:00`);
  const companyIdFilter = 'companyId' in rawQuery ? rawQuery.companyId : undefined;
  const focPriceId = mockCatalog.priceTypes.find((p) => p.code === 'FOC')?.id;

  const matchingRooms: Array<{ res: (typeof ctx.reservations)[number]; slot: (typeof ctx.reservations)[number]['rooms'][number] }> = [];
  for (const res of ctx.reservations) {
    if (companyIdFilter && name !== 'company-debt') {
      if (res.companyId !== companyIdFilter) continue;
    } else if (companyIdFilter && name === 'company-debt') {
      const hasPaidCompanyInvoice = ctx.invoices.some(
        (inv) => inv.reservationId === res.id && inv.status === 'PAID' && inv.companyId === companyIdFilter,
      );
      if (res.companyId !== companyIdFilter && !hasPaidCompanyInvoice) continue;
    }

    for (const slot of res.rooms) {
      const arrMs = Date.parse(slot.arrivalAt);
      const depMs = Date.parse(slot.departureAt);
      const ciMs = slot.checkedInAt ? Date.parse(slot.checkedInAt) : null;
      const coMs = slot.checkedOutAt ? Date.parse(slot.checkedOutAt) : null;
      const overlapsStay = arrMs < windowEndMs && depMs >= windowStartMs;
      const overlapsActual = ciMs !== null && coMs !== null && ciMs < windowEndMs && coMs >= windowStartMs;
      if (overlapsStay || overlapsActual) {
        matchingRooms.push({ res, slot });
      }
    }
  }

  const makeBaseRow = (
    res: (typeof ctx.reservations)[number],
    slot: (typeof ctx.reservations)[number]['rooms'][number],
  ) => ({
    bookingCode: res.code,
    reservationRoomId: slot.id,
    companyName: res.companyId ? (companyById.get(res.companyId)?.name ?? '') : '',
    guestName:
      slot.guests
        .map((g) => g.guest.fullName)
        .filter(Boolean)
        .join(', ') ||
      res.groupName ||
      res.bookerName ||
      '',
    room: slot.roomNumber ?? '',
    arrivalAt: slot.arrivalAt,
    departureAt: slot.departureAt,
    status: slot.status,
  });

  if (name === 'monthly-bookings-by-company') {
    const rows = matchingRooms
      .map(({ res, slot }) => ({
        ...makeBaseRow(res, slot),
        companyId: res.companyId,
        kind: res.kind,
        roomNights: slot.roomNights.filter((n) => n.stayDate >= from && n.stayDate <= to).length,
      }))
      .sort(
        (a, b) =>
          a.companyName.localeCompare(b.companyName, 'vi') ||
          a.bookingCode.localeCompare(b.bookingCode),
      );
    return reportDefinitions['monthly-bookings-by-company'].response.parse({
      header,
      rows,
      totals: {
        bookings: new Set(rows.map((r) => r.bookingCode)).size,
        rooms: rows.length,
        roomNights: rows.reduce((acc, r) => acc + r.roomNights, 0),
      },
    });
  }

  const activeRooms = matchingRooms.filter(({ slot }) => isRoomActive(slot.status));
  const nightlyEntries = activeRooms
    .flatMap(({ res, slot }) => {
      const allocated = allocateNightAmounts(
        slot.roomNights,
        slot.discountPercent,
        slot.discountAmountVnd,
        slot.priceTypeId === focPriceId,
      );
      return allocated.map((n, idx) => ({
        res,
        slot,
        date: slot.roomNights[idx]!.stayDate,
        amountVnd: n.amountVnd,
      }));
    })
    .filter((entry) => entry.date >= from && entry.date <= to);

  if (name === 'front-desk-room-revenue') {
    const rows = nightlyEntries
      .filter((n) => isRoomOccupiedOnDate(n.slot, n.date))
      .map(({ res, slot, date, amountVnd }) => {
        const rackRateVnd = roomClassById.get(slot.roomClassId)?.rackRateVnd ?? 0;
        return {
          ...makeBaseRow(res, slot),
          date,
          customerType: res.customerTypeId ? (customerTypeById.get(res.customerTypeId)?.name ?? '') : '',
          guests: slot.adults + slot.children,
          sellingRateVnd: amountVnd,
          rackRateVnd,
          rateRatio: rackRateVnd > 0 ? amountVnd / rackRateVnd : 0,
          note: res.note ?? '',
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date) || a.room.localeCompare(b.room));

    return reportDefinitions['front-desk-room-revenue'].response.parse({
      header,
      rows,
      totals: {
        roomNights: rows.length,
        roomRevenueVnd: rows.reduce((acc, r) => acc + r.sellingRateVnd, 0),
      },
    });
  }

  if (name === 'daily-revenue') {
    const rows = nightlyEntries
      .filter((n) => isRoomOccupiedOnDate(n.slot, n.date))
      .map(({ res, slot, date, amountVnd }) => ({
        ...makeBaseRow(res, slot),
        date,
        source: res.marketId ? (marketById.get(res.marketId)?.name ?? 'WALKIN') : 'WALKIN',
        roomRevenueVnd: amountVnd,
        totalVnd: amountVnd,
      }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.source.localeCompare(b.source, 'vi'));

    return reportDefinitions['daily-revenue'].response.parse({
      header,
      rows,
      totals: {
        roomNights: rows.length,
        roomRevenueVnd: rows.reduce((acc, r) => acc + r.roomRevenueVnd, 0),
      },
    });
  }

  if (name === 'guests-in-house') {
    const filter = rawQuery as z.infer<typeof reportDefinitions['guests-in-house']['query']>;
    const nameNeedle = filter.name?.trim().toLocaleLowerCase('vi');

    const rows = activeRooms
      .filter(({ slot }) => days.some((d) => isRoomOccupiedOnDate(slot, d)))
      .flatMap(({ res, slot }) =>
        slot.guests.map(({ guest }) => ({
          ...makeBaseRow(res, slot),
          guestName: guest.fullName,
          guestId: guest.id,
          dob: guest.dob,
          nationality: guest.nationalityIso3,
        })),
      )
      .filter((row) => {
        if (nameNeedle && !row.guestName.toLocaleLowerCase('vi').includes(nameNeedle)) return false;
        if (filter.room && row.room !== filter.room) return false;
        if (filter.dob && row.dob !== filter.dob) return false;
        if (filter.arrivalDate && toHotelDate(row.arrivalAt) !== filter.arrivalDate) return false;
        if (filter.departureDate && toHotelDate(row.departureAt) !== filter.departureDate) return false;
        return true;
      });

    return reportDefinitions['guests-in-house'].response.parse({
      header,
      rows,
      totals: { guests: rows.length },
    });
  }

  if (name === 'room-status-daily') {
    const inventory = [...ctx.rooms].sort((a, b) => a.number.localeCompare(b.number));
    const byRoomId = new Map<string, (typeof ctx.reservations)[number]['rooms']>();
    for (const { slot } of activeRooms) {
      if (!slot.roomId) continue;
      const list = byRoomId.get(slot.roomId) ?? [];
      list.push(slot);
      byRoomId.set(slot.roomId, list);
    }

    const rows = days.flatMap((date) =>
      inventory.map((room) => {
        const stays = byRoomId.get(room.id) ?? [];
        const arrived = stays.filter((s) => s.checkedInAt && toHotelDate(s.checkedInAt) === date);
        const staying = stays.filter((s) => isRoomOccupiedOnDate(s, date));
        const out = stays.filter((s) => s.checkedOutAt && toHotelDate(s.checkedOutAt) === date);
        return {
          date,
          room: room.number,
          checkIn: arrived.length,
          checkOut: out.length,
          arrival: arrived.length,
          inHouse: staying.length,
          out: out.length,
          guestInHouse: staying.reduce((acc, s) => acc + s.adults + s.children, 0),
          guestArrival: arrived.reduce((acc, s) => acc + s.adults + s.children, 0),
          expectedArrival: stays.filter((s) => !s.checkedInAt && toHotelDate(s.arrivalAt) === date).length,
          expectedOut: stays.filter(
            (s) => !s.checkedOutAt && Boolean(s.checkedInAt) && toHotelDate(s.departureAt) === date,
          ).length,
        };
      }),
    );

    const totals = rows.reduce(
      (acc, r) => ({
        checkIn: acc.checkIn + r.checkIn,
        checkOut: acc.checkOut + r.checkOut,
        arrival: acc.arrival + r.arrival,
        inHouse: acc.inHouse + r.inHouse,
        out: acc.out + r.out,
        guestInHouse: acc.guestInHouse + r.guestInHouse,
        guestArrival: acc.guestArrival + r.guestArrival,
        expectedArrival: acc.expectedArrival + r.expectedArrival,
        expectedOut: acc.expectedOut + r.expectedOut,
      }),
      {
        checkIn: 0,
        checkOut: 0,
        arrival: 0,
        inHouse: 0,
        out: 0,
        guestInHouse: 0,
        guestArrival: 0,
        expectedArrival: 0,
        expectedOut: 0,
      },
    );

    return reportDefinitions['room-status-daily'].response.parse({ header, rows, totals });
  }

  if (name === 'occupancy') {
    const sellableIds = new Set(
      ctx.rooms
        .filter(
          (r) =>
            !r.isVirtual &&
            !LOCKED_HK_STATUSES.has(r.hkStatus) &&
            r.number !== '9000' &&
            r.number !== '9001',
        )
        .map((r) => r.id),
    );
    const groupBy = 'groupBy' in rawQuery ? rawQuery.groupBy : 'day';
    const revenueByDate = new Map<string, number>();
    for (const entry of nightlyEntries) {
      if (
        entry.slot.roomId &&
        sellableIds.has(entry.slot.roomId) &&
        isRoomOccupiedOnDate(entry.slot, entry.date)
      ) {
        revenueByDate.set(entry.date, (revenueByDate.get(entry.date) ?? 0) + entry.amountVnd);
      }
    }

    const groups = new Map<
      string,
      {
        period: string;
        occupiedRoomNights: number;
        sellableRoomNights: number;
        roomRevenueVnd: number;
      }
    >();

    for (const date of days) {
      const key = groupBy === 'month' ? date.slice(0, 7) : date;
      const g = groups.get(key) ?? {
        period: key,
        occupiedRoomNights: 0,
        sellableRoomNights: 0,
        roomRevenueVnd: 0,
      };
      const occupiedRoomIds = new Set(
        activeRooms
          .filter(
            ({ slot }) =>
              slot.roomId && sellableIds.has(slot.roomId) && isRoomOccupiedOnDate(slot, date),
          )
          .map(({ slot }) => slot.roomId!),
      );
      g.occupiedRoomNights += occupiedRoomIds.size;
      g.sellableRoomNights += sellableIds.size;
      g.roomRevenueVnd += revenueByDate.get(date) ?? 0;
      groups.set(key, g);
    }

    const computeMetrics = (g: {
      occupiedRoomNights: number;
      sellableRoomNights: number;
      roomRevenueVnd: number;
    }) => ({
      ...g,
      occupancy: g.sellableRoomNights > 0 ? g.occupiedRoomNights / g.sellableRoomNights : 0,
      adrVnd:
        g.occupiedRoomNights > 0
          ? Number(BigInt(g.roomRevenueVnd) / BigInt(g.occupiedRoomNights))
          : 0,
      revparVnd:
        g.sellableRoomNights > 0
          ? Number(BigInt(g.roomRevenueVnd) / BigInt(g.sellableRoomNights))
          : 0,
    });

    const rows = Array.from(groups.values()).map((g) => ({
      period: g.period,
      ...computeMetrics(g),
    }));

    const totals = computeMetrics(
      rows.reduce(
        (acc, r) => ({
          occupiedRoomNights: acc.occupiedRoomNights + r.occupiedRoomNights,
          sellableRoomNights: acc.sellableRoomNights + r.sellableRoomNights,
          roomRevenueVnd: acc.roomRevenueVnd + r.roomRevenueVnd,
        }),
        { occupiedRoomNights: 0, sellableRoomNights: 0, roomRevenueVnd: 0 },
      ),
    );

    return reportDefinitions.occupancy.response.parse({ header, rows, totals });
  }

  const uniqueResIds = Array.from(new Set(matchingRooms.map(({ res }) => res.id)));
  const folioByResId = new Map(uniqueResIds.map((id) => [id, ctx.computeFolio(id)]));

  if (name === 'stay-list') {
    const rows = matchingRooms.map(({ res, slot }) => {
      const folio = folioByResId.get(res.id)!;
      const roomFolio = folio.rooms.find((r) => r.reservationRoomId === slot.id);
      return {
        ...makeBaseRow(res, slot),
        guests: slot.adults + slot.children,
        totalVnd: roomFolio?.totalVnd ?? slot.totalVnd,
        discountVnd: roomFolio?.discountVnd ?? 0,
        paidVnd: roomFolio?.paidVnd ?? slot.paidVnd,
        depositVnd: roomFolio?.depositVnd ?? slot.depositVnd,
        remainingVnd: roomFolio?.remainingVnd ?? slot.remainingVnd,
      };
    });

    return reportDefinitions['stay-list'].response.parse({
      header,
      rows,
      totals: {
        rooms: rows.length,
        remainingVnd: rows.reduce((acc, r) => acc + r.remainingVnd, 0),
      },
    });
  }

  const debtMethodIds = new Set(
    mockCatalog.paymentMethods.filter((m) => m.isDebt).map((m) => m.id),
  );
  const debtRows = new Map<
    string,
    {
      companyId: string | null;
      companyName: string;
      bookingCode: string;
      remainingVnd: number;
      debtPaymentsVnd: number;
      debtVnd: number;
      confirmation: '[cần xác nhận]';
    }
  >();

  for (const resId of uniqueResIds) {
    const res = reservationById.get(resId);
    if (!res) continue;
    const folio = folioByResId.get(resId)!;

    const addDebt = (
      targetCompanyId: string | null,
      targetCompanyName: string,
      remainingVnd: number,
      debtPaymentsVnd: number,
    ) => {
      if (companyIdFilter && targetCompanyId !== companyIdFilter) return;
      if (remainingVnd + debtPaymentsVnd <= 0) return;
      const key = `${resId}:${targetCompanyId ?? ''}`;
      const existing = debtRows.get(key) ?? {
        companyId: targetCompanyId,
        companyName: targetCompanyName,
        bookingCode: res.code,
        remainingVnd: 0,
        debtPaymentsVnd: 0,
        debtVnd: 0,
        confirmation: '[cần xác nhận]' as const,
      };
      existing.remainingVnd += remainingVnd;
      existing.debtPaymentsVnd += debtPaymentsVnd;
      existing.debtVnd += remainingVnd + debtPaymentsVnd;
      debtRows.set(key, existing);
    };

    if (res.companyPaysRoom || debtMethodIds.has(res.paymentMethodId)) {
      addDebt(
        res.companyId,
        res.companyId ? (companyById.get(res.companyId)?.name ?? '') : 'Chưa xác định',
        Math.max(0, folio.remainingVnd),
        0,
      );
    }

    for (const inv of ctx.invoices) {
      if (inv.reservationId !== resId || inv.status !== 'PAID') continue;
      const debtPaid = inv.payments
        .filter((p) => debtMethodIds.has(p.paymentMethodId))
        .reduce((acc, p) => acc + p.amountVnd, 0);
      addDebt(
        inv.companyId,
        inv.companyId ? (companyById.get(inv.companyId)?.name ?? '') : 'Chưa xác định',
        0,
        debtPaid,
      );
    }
  }

  const rows = Array.from(debtRows.values()).sort(
    (a, b) =>
      a.companyName.localeCompare(b.companyName, 'vi') ||
      a.bookingCode.localeCompare(b.bookingCode),
  );

  return reportDefinitions['company-debt'].response.parse({
    header,
    rows,
    totals: {
      debtVnd: rows.reduce((acc, r) => acc + r.debtVnd, 0),
    },
  });
}

function buildMinimalPdfBytes(title: string, periodText: string): Uint8Array {
  const safeText = (value: string) =>
    value
      .replace(/[^\x20-\x7E]/g, '?')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');

  const streamBody = `BT\n/F1 14 Tf\n40 540 Td\n(${safeText(title)}) Tj\n0 -22 Td\n/F1 10 Tf\n(${safeText(periodText)}) Tj\nET\n`;
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(body.length);
    body += obj;
  }
  const xrefStart = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(body);
}

function buildMinimalXlsxStubBytes(name: ReportName, report: ReportResponse): Uint8Array {
  const meta = JSON.stringify({
    report: name,
    title: report.header.title,
    period: report.header.period,
    rows: report.rows.length,
  });
  const metaBytes = new TextEncoder().encode(meta);
  // Prefix with PK\x03\x04 ZIP header bytes for realistic xlsx stub verification
  const out = new Uint8Array(4 + metaBytes.length);
  out[0] = 0x50;
  out[1] = 0x4b;
  out[2] = 0x03;
  out[3] = 0x04;
  out.set(metaBytes, 4);
  return out;
}

export function buildMockReportBinary(
  name: ReportName,
  report: ReportResponse,
  format: 'xlsx' | 'pdf',
): { body: ArrayBuffer; contentType: string; filename: string } {
  const filename = `${name}-${report.header.period.from}.${format}`;
  if (format === 'xlsx') {
    const bytes = buildMinimalXlsxStubBytes(name, report);
    return {
      body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      filename,
    };
  }
  const bytes = buildMinimalPdfBytes(
    `${name.toUpperCase()} - TAN PHUONG NAM HOTEL`,
    `Period: ${report.header.period.from} to ${report.header.period.to} | Rows: ${report.rows.length}`,
  );
  return {
    body: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
    contentType: 'application/pdf',
    filename,
  };
}
