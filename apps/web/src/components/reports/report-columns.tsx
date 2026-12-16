'use client';

import {
  type CompanyDebtReportResponse,
  type DailyRevenueReportResponse,
  type FrontDeskRoomRevenueReportResponse,
  type GuestsInHouseReportResponse,
  type MonthlyBookingsByCompanyReportResponse,
  type OccupancyReportResponse,
  type ReservationRoomStatus,
  type RoomStatusDailyReportResponse,
  type StayListReportResponse,
} from '@tpn/contracts';
import { Badge } from '@tpn/ui';
import {
  formatReportDateTimeValue,
  formatReportDateValue,
  formatReportPercent,
  formatReportPeriodValue,
  formatReportVnd,
} from './report-formatters';
import type { ReportTableColumn } from './report-table';

type TranslatorFn = (key: string) => string;

function getReservationStatusBadgeVariant(
  status: ReservationRoomStatus,
): 'brand' | 'info' | 'success' | 'warning' | 'danger' | 'default' {
  switch (status) {
    case 'CONFIRMED':
      return 'brand';
    case 'IN_HOUSE':
      return 'info';
    case 'CHECKED_OUT':
      return 'success';
    case 'TENTATIVE':
      return 'warning';
    case 'CANCELLED':
    case 'NO_SHOW':
      return 'danger';
    default:
      return 'default';
  }
}

export function buildRoomStatusDailyColumns(
  report: RoomStatusDailyReportResponse,
  tCol: TranslatorFn,
): ReportTableColumn<RoomStatusDailyReportResponse['rows'][number]>[] {
  return [
    {
      id: 'index',
      header: tCol('index'),
      align: 'center',
      nowrap: true,
      cell: (_r, idx) => idx + 1,
      footerCell: () => tCol('grandTotal'),
    },
    {
      id: 'date',
      header: tCol('date'),
      nowrap: true,
      cell: (r) => formatReportDateValue(r.date),
    },
    {
      id: 'room',
      header: tCol('room'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)] font-semibold">{r.room}</span>,
    },
    {
      id: 'checkIn',
      header: tCol('checkIn'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.checkIn,
      footerCell: () => report.totals.checkIn,
    },
    {
      id: 'checkOut',
      header: tCol('checkOut'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.checkOut,
      footerCell: () => report.totals.checkOut,
    },
    {
      id: 'arrival',
      header: tCol('arrival'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.arrival,
      footerCell: () => report.totals.arrival,
    },
    {
      id: 'inHouse',
      header: tCol('inHouse'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.inHouse,
      footerCell: () => report.totals.inHouse,
    },
    {
      id: 'out',
      header: tCol('out'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.out,
      footerCell: () => report.totals.out,
    },
    {
      id: 'guestInHouse',
      header: tCol('guestInHouse'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.guestInHouse,
      footerCell: () => report.totals.guestInHouse,
    },
    {
      id: 'guestArrival',
      header: tCol('guestArrival'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.guestArrival,
      footerCell: () => report.totals.guestArrival,
    },
    {
      id: 'expectedArrival',
      header: tCol('expectedArrival'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.expectedArrival,
      footerCell: () => report.totals.expectedArrival,
    },
    {
      id: 'expectedOut',
      header: tCol('expectedOut'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.expectedOut,
      footerCell: () => report.totals.expectedOut,
    },
  ];
}

export function buildMonthlyBookingsColumns(
  report: MonthlyBookingsByCompanyReportResponse,
  tCol: TranslatorFn,
  tResStatus: TranslatorFn,
  tKind: TranslatorFn,
  formatCompany: (raw: string | null | undefined) => string = (raw) => raw || '',
): ReportTableColumn<MonthlyBookingsByCompanyReportResponse['rows'][number]>[] {
  return [
    {
      id: 'index',
      header: tCol('index'),
      align: 'center',
      nowrap: true,
      cell: (_r, idx) => idx + 1,
      footerCell: () => tCol('grandTotal'),
    },
    {
      id: 'companyName',
      header: tCol('companyName'),
      cell: (r) => (r.companyName ? formatCompany(r.companyName) : tCol('unassignedCompany')),
    },
    {
      id: 'bookingCode',
      header: tCol('bookingCode'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)] font-semibold">{r.bookingCode}</span>,
      footerCell: () => `${report.totals.bookings}`,
    },
    {
      id: 'status',
      header: tCol('status'),
      nowrap: true,
      cell: (r) => (
        <Badge variant={getReservationStatusBadgeVariant(r.status)} size="sm">
          {tResStatus(r.status)}
        </Badge>
      ),
    },
    {
      id: 'kind',
      header: tCol('kind'),
      nowrap: true,
      cell: (r) => (r.kind === 'GROUP' ? tKind('GROUP') : r.kind === 'INDIVIDUAL' ? tKind('INDIVIDUAL') : r.kind),
    },
    {
      id: 'guestName',
      header: tCol('guestName'),
      cell: (r) => r.guestName || '—',
    },
    {
      id: 'room',
      header: tCol('room'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)]">{r.room || '—'}</span>,
      footerCell: () => `${report.totals.rooms}`,
    },
    {
      id: 'arrivalAt',
      header: tCol('arrivalAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.arrivalAt),
    },
    {
      id: 'departureAt',
      header: tCol('departureAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.departureAt),
    },
    {
      id: 'roomNights',
      header: tCol('roomNights'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.roomNights,
      footerCell: () => report.totals.roomNights,
    },
  ];
}

export function buildFrontDeskRoomRevenueColumns(
  report: FrontDeskRoomRevenueReportResponse,
  tCol: TranslatorFn,
  formatSource: (raw: string | null | undefined) => string = (raw) => raw || '—',
  formatCompany: (raw: string | null | undefined) => string = (raw) => raw || '—',
): ReportTableColumn<FrontDeskRoomRevenueReportResponse['rows'][number]>[] {
  return [
    {
      id: 'index',
      header: tCol('index'),
      align: 'center',
      nowrap: true,
      cell: (_r, idx) => idx + 1,
      footerCell: () => tCol('grandTotal'),
    },
    {
      id: 'date',
      header: tCol('date'),
      nowrap: true,
      cell: (r) => formatReportDateValue(r.date),
      footerCell: () => `${report.totals.roomNights}`,
    },
    {
      id: 'bookingCode',
      header: tCol('bookingCode'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)] font-semibold">{r.bookingCode}</span>,
    },
    {
      id: 'guestName',
      header: tCol('guestName'),
      cell: (r) => r.guestName || '—',
    },
    {
      id: 'companyName',
      header: tCol('companyName'),
      cell: (r) => formatCompany(r.companyName),
    },
    {
      id: 'customerType',
      header: tCol('customerType'),
      nowrap: true,
      cell: (r) => formatSource(r.customerType),
    },
    {
      id: 'room',
      header: tCol('room'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)]">{r.room || '—'}</span>,
    },
    {
      id: 'arrivalAt',
      header: tCol('arrivalAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.arrivalAt),
    },
    {
      id: 'departureAt',
      header: tCol('departureAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.departureAt),
    },
    {
      id: 'guests',
      header: tCol('guests'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.guests,
    },
    {
      id: 'sellingRateVnd',
      header: tCol('sellingRateVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.sellingRateVnd),
      footerCell: () => formatReportVnd(report.totals.roomRevenueVnd),
    },
    {
      id: 'rackRateVnd',
      header: tCol('rackRateVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.rackRateVnd),
    },
    {
      id: 'rateRatio',
      header: tCol('rateRatio'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportPercent(r.rateRatio),
    },
    {
      id: 'note',
      header: tCol('note'),
      cell: (r) => r.note || '—',
    },
  ];
}

export function buildDailyRevenueColumns(
  report: DailyRevenueReportResponse,
  tCol: TranslatorFn,
  formatSource: (raw: string | null | undefined) => string = (raw) => raw || '—',
): ReportTableColumn<DailyRevenueReportResponse['rows'][number]>[] {
  return [
    {
      id: 'index',
      header: tCol('index'),
      align: 'center',
      nowrap: true,
      cell: (_r, idx) => idx + 1,
      footerCell: () => tCol('grandTotal'),
    },
    {
      id: 'date',
      header: tCol('date'),
      nowrap: true,
      cell: (r) => formatReportDateValue(r.date),
      footerCell: () => `${report.totals.roomNights}`,
    },
    {
      id: 'source',
      header: tCol('source'),
      nowrap: true,
      cell: (r) => formatSource(r.source),
    },
    {
      id: 'bookingCode',
      header: tCol('bookingCode'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)] font-semibold">{r.bookingCode}</span>,
    },
    {
      id: 'room',
      header: tCol('room'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)]">{r.room || '—'}</span>,
    },
    {
      id: 'guestName',
      header: tCol('guestName'),
      cell: (r) => r.guestName || '—',
    },
    {
      id: 'arrivalAt',
      header: tCol('arrivalAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.arrivalAt),
    },
    {
      id: 'departureAt',
      header: tCol('departureAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.departureAt),
    },
    {
      id: 'roomRevenueVnd',
      header: tCol('roomRevenueVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.roomRevenueVnd),
      footerCell: () => formatReportVnd(report.totals.roomRevenueVnd),
    },
    {
      id: 'totalVnd',
      header: tCol('totalVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.totalVnd),
      footerCell: () => formatReportVnd(report.totals.roomRevenueVnd),
    },
  ];
}

export function buildStayListColumns(
  report: StayListReportResponse,
  tCol: TranslatorFn,
  tResStatus: TranslatorFn,
  formatCompany: (raw: string | null | undefined) => string = (raw) => raw || '—',
): ReportTableColumn<StayListReportResponse['rows'][number]>[] {
  return [
    {
      id: 'index',
      header: tCol('index'),
      align: 'center',
      nowrap: true,
      cell: (_r, idx) => idx + 1,
      footerCell: () => tCol('grandTotal'),
    },
    {
      id: 'bookingCode',
      header: tCol('bookingCode'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)] font-semibold">{r.bookingCode}</span>,
    },
    {
      id: 'guestName',
      header: tCol('guestName'),
      cell: (r) => r.guestName || '—',
    },
    {
      id: 'companyName',
      header: tCol('companyName'),
      cell: (r) => formatCompany(r.companyName),
    },
    {
      id: 'room',
      header: tCol('room'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)]">{r.room || '—'}</span>,
      footerCell: () => `${report.totals.rooms}`,
    },
    {
      id: 'arrivalAt',
      header: tCol('arrivalAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.arrivalAt),
    },
    {
      id: 'departureAt',
      header: tCol('departureAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.departureAt),
    },
    {
      id: 'status',
      header: tCol('status'),
      nowrap: true,
      cell: (r) => (
        <Badge variant={getReservationStatusBadgeVariant(r.status)} size="sm">
          {tResStatus(r.status)}
        </Badge>
      ),
    },
    {
      id: 'guests',
      header: tCol('guests'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.guests,
    },
    {
      id: 'totalVnd',
      header: tCol('totalVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.totalVnd),
    },
    {
      id: 'discountVnd',
      header: tCol('discountVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.discountVnd),
    },
    {
      id: 'depositVnd',
      header: tCol('depositVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.depositVnd),
    },
    {
      id: 'paidVnd',
      header: tCol('paidVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.paidVnd),
    },
    {
      id: 'remainingVnd',
      header: tCol('remainingVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.remainingVnd),
      footerCell: () => formatReportVnd(report.totals.remainingVnd),
    },
  ];
}

export function buildGuestsInHouseColumns(
  report: GuestsInHouseReportResponse,
  tCol: TranslatorFn,
  tResStatus: TranslatorFn,
  formatNationality: (raw: string | null | undefined) => string = (raw) => raw || '—',
  formatCompany: (raw: string | null | undefined) => string = (raw) => raw || '—',
): ReportTableColumn<GuestsInHouseReportResponse['rows'][number]>[] {
  return [
    {
      id: 'index',
      header: tCol('index'),
      align: 'center',
      nowrap: true,
      cell: (_r, idx) => idx + 1,
      footerCell: () => tCol('grandTotal'),
    },
    {
      id: 'guestName',
      header: tCol('guestName'),
      cell: (r) => <span className="font-medium">{r.guestName}</span>,
      footerCell: () => `${report.totals.guests}`,
    },
    {
      id: 'dob',
      header: tCol('dob'),
      nowrap: true,
      cell: (r) => formatReportDateValue(r.dob),
    },
    {
      id: 'nationality',
      header: tCol('nationality'),
      nowrap: true,
      cell: (r) => formatNationality(r.nationality),
    },
    {
      id: 'room',
      header: tCol('room'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)] font-semibold">{r.room || '—'}</span>,
    },
    {
      id: 'companyName',
      header: tCol('companyName'),
      cell: (r) => formatCompany(r.companyName),
    },
    {
      id: 'arrivalAt',
      header: tCol('arrivalAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.arrivalAt),
    },
    {
      id: 'departureAt',
      header: tCol('departureAt'),
      nowrap: true,
      cell: (r) => formatReportDateTimeValue(r.departureAt),
    },
    {
      id: 'bookingCode',
      header: tCol('bookingCode'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)]">{r.bookingCode}</span>,
    },
    {
      id: 'status',
      header: tCol('status'),
      nowrap: true,
      cell: (r) => (
        <Badge variant={getReservationStatusBadgeVariant(r.status)} size="sm">
          {tResStatus(r.status)}
        </Badge>
      ),
    },
  ];
}

export function buildOccupancyColumns(
  report: OccupancyReportResponse,
  tCol: TranslatorFn,
): ReportTableColumn<OccupancyReportResponse['rows'][number]>[] {
  return [
    {
      id: 'index',
      header: tCol('index'),
      align: 'center',
      nowrap: true,
      cell: (_r, idx) => idx + 1,
      footerCell: () => tCol('grandTotal'),
    },
    {
      id: 'period',
      header: tCol('period'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)]">{formatReportPeriodValue(r.period)}</span>,
    },
    {
      id: 'occupiedRoomNights',
      header: tCol('occupiedRoomNights'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.occupiedRoomNights,
      footerCell: () => report.totals.occupiedRoomNights,
    },
    {
      id: 'sellableRoomNights',
      header: tCol('sellableRoomNights'),
      align: 'right',
      nowrap: true,
      cell: (r) => r.sellableRoomNights,
      footerCell: () => report.totals.sellableRoomNights,
    },
    {
      id: 'occupancy',
      header: tCol('occupancy'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportPercent(r.occupancy),
      footerCell: () => formatReportPercent(report.totals.occupancy),
    },
    {
      id: 'roomRevenueVnd',
      header: tCol('roomRevenueVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.roomRevenueVnd),
      footerCell: () => formatReportVnd(report.totals.roomRevenueVnd),
    },
    {
      id: 'adrVnd',
      header: tCol('adrVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.adrVnd),
      footerCell: () => formatReportVnd(report.totals.adrVnd),
    },
    {
      id: 'revparVnd',
      header: tCol('revparVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.revparVnd),
      footerCell: () => formatReportVnd(report.totals.revparVnd),
    },
  ];
}

export function buildCompanyDebtColumns(
  report: CompanyDebtReportResponse,
  tCol: TranslatorFn,
  formatCompany: (raw: string | null | undefined) => string = (raw) => raw || '',
): ReportTableColumn<CompanyDebtReportResponse['rows'][number]>[] {
  return [
    {
      id: 'index',
      header: tCol('index'),
      align: 'center',
      nowrap: true,
      cell: (_r, idx) => idx + 1,
      footerCell: () => tCol('grandTotal'),
    },
    {
      id: 'companyName',
      header: tCol('companyName'),
      cell: (r) => (
        <span className="font-medium">
          {r.companyName ? formatCompany(r.companyName) : tCol('unassignedCompany')}
        </span>
      ),
    },
    {
      id: 'bookingCode',
      header: tCol('bookingCode'),
      nowrap: true,
      cell: (r) => <span className="font-[var(--font-mono)] font-semibold">{r.bookingCode}</span>,
    },
    {
      id: 'remainingVnd',
      header: tCol('remainingVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.remainingVnd),
    },
    {
      id: 'debtPaymentsVnd',
      header: tCol('debtPaymentsVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => formatReportVnd(r.debtPaymentsVnd),
    },
    {
      id: 'debtVnd',
      header: tCol('debtVnd'),
      align: 'right',
      nowrap: true,
      cell: (r) => <span className="font-semibold">{formatReportVnd(r.debtVnd)}</span>,
      footerCell: () => formatReportVnd(report.totals.debtVnd),
    },
    {
      id: 'confirmation',
      header: tCol('confirmation'),
      nowrap: true,
      cell: (r) => (
        <Badge variant="warning" size="sm">
          {r.confirmation}
        </Badge>
      ),
    },
  ];
}
