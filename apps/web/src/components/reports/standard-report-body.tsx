'use client';

import * as React from 'react';
import { useLocale, useTranslations } from 'next-intl';
import type {
  CompanyDebtReportResponse,
  DailyRevenueReportResponse,
  FrontDeskRoomRevenueReportResponse,
  GuestsInHouseReportResponse,
  MonthlyBookingsByCompanyReportResponse,
  OccupancyReportResponse,
  ReportName,
  ReportResponse,
  RoomStatusDailyReportResponse,
  StayListReportResponse,
} from '@tpn/contracts';
import { Card, CardContent } from '@tpn/ui';
import { AlertTriangle } from 'lucide-react';
import { useCatalog } from '@/lib/api';
import {
  buildCompanyDebtColumns,
  buildDailyRevenueColumns,
  buildFrontDeskRoomRevenueColumns,
  buildGuestsInHouseColumns,
  buildMonthlyBookingsColumns,
  buildOccupancyColumns,
  buildRoomStatusDailyColumns,
  buildStayListColumns,
} from './report-columns';
import {
  formatReportCompanyValue,
  formatReportNationalityValue,
  formatReportPercent,
  formatReportSourceValue,
  formatReportVnd,
} from './report-formatters';
import { ReportTable } from './report-table';

type NonCashierReportName = Exclude<ReportName, 'cashier'>;

export interface StandardReportBodyProps {
  slug: NonCashierReportName;
  report: Exclude<ReportResponse, { groups: unknown }>;
}

interface SummaryStatItem {
  id: string;
  label: string;
  value: string;
  tone?: string;
}

export function StandardReportBody({ slug, report }: StandardReportBodyProps) {
  const locale = useLocale();
  const t = useTranslations('reports');
  const tCol = useTranslations('reports.columns');
  const tTotals = useTranslations('reports.totals');
  const tResStatus = useTranslations('reservations.detail.statuses');
  const tKind = useTranslations('reports.bookingKinds');
  const tSource = useTranslations('reports.sources');
  const catalogQuery = useCatalog();
  const catalog = catalogQuery.data;

  const formatSource = React.useCallback(
    (raw: string | null | undefined) =>
      formatReportSourceValue(raw, {
        translateSource: (key) => tSource(key as 'WALKIN'),
        catalog,
      }),
    [catalog, tSource],
  );

  const formatNationality = React.useCallback(
    (raw: string | null | undefined) => formatReportNationalityValue(raw, { catalog, locale }),
    [catalog, locale],
  );

  const formatCompany = React.useCallback(
    (raw: string | null | undefined) =>
      formatReportCompanyValue(raw, {
        translateSource: (key) => tSource(key as 'WALKIN'),
      }),
    [tSource],
  );

  const emptyTitle = t('detail.emptyTitle');
  const emptyDescription = t('detail.emptyDesc');

  const renderSummaryStrip = (items: readonly SummaryStatItem[]) => (
    <div
      data-testid={`report-summary-${slug}`}
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
    >
      {items.map((item) => (
        <Card key={item.id} data-testid={`report-summary-card-${item.id}`}>
          <CardContent className="py-3">
            <div className="text-xs font-medium text-[var(--color-text-secondary)]">
              {item.label}
            </div>
            <div
              className={`mt-1 font-[var(--font-mono)] text-base font-bold tabular-nums ${item.tone ?? 'text-[var(--color-text)]'}`}
            >
              {item.value}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );

  if (slug === 'room-status-daily') {
    const r = report as RoomStatusDailyReportResponse;
    return (
      <div className="space-y-4">
        {renderSummaryStrip([
          { id: 'checkIn', label: tCol('checkIn'), value: String(r.totals.checkIn) },
          { id: 'checkOut', label: tCol('checkOut'), value: String(r.totals.checkOut) },
          { id: 'inHouse', label: tCol('inHouse'), value: String(r.totals.inHouse), tone: 'text-[var(--color-info-700)]' },
          { id: 'guestInHouse', label: tCol('guestInHouse'), value: String(r.totals.guestInHouse) },
          { id: 'expectedArrival', label: tCol('expectedArrival'), value: String(r.totals.expectedArrival) },
          { id: 'expectedOut', label: tCol('expectedOut'), value: String(r.totals.expectedOut) },
        ])}
        <ReportTable
          columns={buildRoomStatusDailyColumns(r, tCol)}
          rows={r.rows}
          getRowKey={(row) => `${row.date}-${row.room}`}
          hasFooter
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          testId="report-table-room-status-daily"
        />
      </div>
    );
  }

  if (slug === 'monthly-bookings-by-company') {
    const r = report as MonthlyBookingsByCompanyReportResponse;
    return (
      <div className="space-y-4">
        {renderSummaryStrip([
          { id: 'bookings', label: tTotals('bookings'), value: String(r.totals.bookings) },
          { id: 'rooms', label: tTotals('rooms'), value: String(r.totals.rooms) },
          { id: 'roomNights', label: tTotals('roomNights'), value: String(r.totals.roomNights), tone: 'text-[var(--color-brand-700)]' },
        ])}
        <ReportTable
          columns={buildMonthlyBookingsColumns(r, tCol, tResStatus, tKind, formatCompany)}
          rows={r.rows}
          getRowKey={(row) => row.reservationRoomId}
          hasFooter
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          testId="report-table-monthly-bookings-by-company"
        />
      </div>
    );
  }

  if (slug === 'front-desk-room-revenue') {
    const r = report as FrontDeskRoomRevenueReportResponse;
    return (
      <div className="space-y-4">
        {renderSummaryStrip([
          { id: 'roomNights', label: tTotals('roomNights'), value: String(r.totals.roomNights) },
          { id: 'roomRevenueVnd', label: tTotals('roomRevenueVnd'), value: `${formatReportVnd(r.totals.roomRevenueVnd)} ₫`, tone: 'text-[var(--color-brand-700)]' },
        ])}
        <ReportTable
          columns={buildFrontDeskRoomRevenueColumns(r, tCol, formatSource, formatCompany)}
          rows={r.rows}
          getRowKey={(row, idx) => `${row.reservationRoomId}-${row.date}-${idx}`}
          hasFooter
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          testId="report-table-front-desk-room-revenue"
        />
      </div>
    );
  }

  if (slug === 'daily-revenue') {
    const r = report as DailyRevenueReportResponse;
    return (
      <div className="space-y-4">
        {renderSummaryStrip([
          { id: 'roomNights', label: tTotals('roomNights'), value: String(r.totals.roomNights) },
          { id: 'roomRevenueVnd', label: tTotals('roomRevenueVnd'), value: `${formatReportVnd(r.totals.roomRevenueVnd)} ₫`, tone: 'text-[var(--color-brand-700)]' },
        ])}
        <ReportTable
          columns={buildDailyRevenueColumns(r, tCol, formatSource)}
          rows={r.rows}
          getRowKey={(row, idx) => `${row.reservationRoomId}-${row.date}-${idx}`}
          hasFooter
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          testId="report-table-daily-revenue"
        />
      </div>
    );
  }

  if (slug === 'stay-list') {
    const r = report as StayListReportResponse;
    return (
      <div className="space-y-4">
        {renderSummaryStrip([
          { id: 'rooms', label: tTotals('rooms'), value: String(r.totals.rooms) },
          { id: 'remainingVnd', label: tTotals('remainingVnd'), value: `${formatReportVnd(r.totals.remainingVnd)} ₫`, tone: 'text-[var(--color-brand-700)]' },
        ])}
        <ReportTable
          columns={buildStayListColumns(r, tCol, tResStatus, formatCompany)}
          rows={r.rows}
          getRowKey={(row) => row.reservationRoomId}
          hasFooter
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          testId="report-table-stay-list"
        />
      </div>
    );
  }

  if (slug === 'guests-in-house') {
    const r = report as GuestsInHouseReportResponse;
    return (
      <div className="space-y-4">
        {renderSummaryStrip([
          { id: 'guests', label: tTotals('guests'), value: String(r.totals.guests), tone: 'text-[var(--color-brand-700)]' },
        ])}
        <ReportTable
          columns={buildGuestsInHouseColumns(r, tCol, tResStatus, formatNationality, formatCompany)}
          rows={r.rows}
          getRowKey={(row) => `${row.reservationRoomId}-${row.guestId}`}
          hasFooter
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          testId="report-table-guests-in-house"
        />
      </div>
    );
  }

  if (slug === 'occupancy') {
    const r = report as OccupancyReportResponse;
    return (
      <div className="space-y-4" data-testid="occupancy-report-body">
        {renderSummaryStrip([
          { id: 'occupiedRoomNights', label: tCol('occupiedRoomNights'), value: String(r.totals.occupiedRoomNights) },
          { id: 'sellableRoomNights', label: tCol('sellableRoomNights'), value: String(r.totals.sellableRoomNights) },
          { id: 'occupancy', label: tCol('occupancy'), value: formatReportPercent(r.totals.occupancy), tone: 'text-[var(--color-brand-700)]' },
          { id: 'roomRevenueVnd', label: tCol('roomRevenueVnd'), value: `${formatReportVnd(r.totals.roomRevenueVnd)} ₫` },
          { id: 'adrVnd', label: tCol('adrVnd'), value: `${formatReportVnd(r.totals.adrVnd)} ₫`, tone: 'text-[var(--color-info-700)]' },
          { id: 'revparVnd', label: tCol('revparVnd'), value: `${formatReportVnd(r.totals.revparVnd)} ₫`, tone: 'text-[var(--color-success-700)]' },
        ])}
        <ReportTable
          columns={buildOccupancyColumns(r, tCol)}
          rows={r.rows}
          getRowKey={(row) => row.period}
          hasFooter
          emptyTitle={emptyTitle}
          emptyDescription={emptyDescription}
          testId="report-table-occupancy"
        />
      </div>
    );
  }

  const r = report as CompanyDebtReportResponse;
  return (
    <div className="space-y-4" data-testid="company-debt-report-body">
      <div
        role="note"
        data-testid="company-debt-confirmation-note"
        className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] p-3.5 text-sm text-[var(--color-warning-800)]"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-warning-700)]" aria-hidden="true" />
        <div className="space-y-0.5">
          <div className="font-semibold">{t('companyDebt.confirmationTitle')}</div>
          <p className="text-xs leading-relaxed">{t('companyDebt.confirmationDesc')}</p>
        </div>
      </div>

      {renderSummaryStrip([
        { id: 'debtVnd', label: tTotals('debtVnd'), value: `${formatReportVnd(r.totals.debtVnd)} ₫`, tone: 'text-[var(--color-danger-700)]' },
      ])}

      <ReportTable
        columns={buildCompanyDebtColumns(r, tCol, formatCompany)}
        rows={r.rows}
        getRowKey={(row, idx) => `${row.companyId ?? 'none'}-${row.bookingCode}-${idx}`}
        hasFooter
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
        testId="report-table-company-debt"
      />
    </div>
  );
}
