'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CashierReportResponse } from '@tpn/contracts';
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState } from '@tpn/ui';
import { Receipt } from 'lucide-react';
import {
  formatReportCompanyValue,
  formatReportDateTimeValue,
  formatReportDateValue,
  formatReportUsd,
  formatReportVnd,
} from './report-formatters';
import { ReportTable, type ReportTableColumn } from './report-table';

type CashierRowItem = CashierReportResponse['rows'][number];
type CashierGroupItem = CashierReportResponse['groups'][number];

export interface CashierReportBodyProps {
  report: CashierReportResponse;
}

type CashierSection = CashierRowItem['section'];

const SECTION_ORDER: readonly CashierSection[] = ['payments', 'deposits', 'vouchers'] as const;

function getDocStatusBadgeVariant(
  status: string,
): 'success' | 'info' | 'warning' | 'danger' | 'brand' | 'default' {
  switch (status) {
    case 'PAID':
      return 'success';
    case 'APPLIED':
      return 'info';
    case 'ACTIVE':
      return 'brand';
    case 'REFUNDED':
      return 'warning';
    case 'CANCELLED':
      return 'danger';
    default:
      return 'default';
  }
}

export function CashierReportBody({ report }: CashierReportBodyProps) {
  const t = useTranslations('reports.cashier');
  const tCol = useTranslations('reports.columns');
  const tCommon = useTranslations('reports.detail');
  const tSource = useTranslations('reports.sources');

  const formatCompany = React.useCallback(
    (raw: string | null | undefined) =>
      formatReportCompanyValue(raw, {
        translateSource: (key) => tSource(key as 'WALKIN'),
      }),
    [tSource],
  );

  const formatDocStatus = React.useCallback(
    (status: string) => {
      switch (status) {
        case 'PAID':
        case 'ACTIVE':
        case 'APPLIED':
        case 'REFUNDED':
        case 'CANCELLED':
          return t(`statuses.${status}`);
        default:
          return status;
      }
    },
    [t],
  );

  const buildColumnsForSection = React.useCallback(
    (section: CashierSection, group: CashierGroupItem): ReportTableColumn<CashierRowItem>[] => {
      const indexCol: ReportTableColumn<CashierRowItem> = {
        id: 'index',
        header: tCol('index'),
        align: 'center',
        nowrap: true,
        cell: (_row, idx) => idx + 1,
        footerCell: () => t('groupSubtotalLabel', { method: group.methodName }),
        footerColSpan: 2,
      };

      const statusCol: ReportTableColumn<CashierRowItem> = {
        id: 'status',
        header: tCol('status'),
        nowrap: true,
        cell: (row) => (
          <Badge variant={getDocStatusBadgeVariant(row.status)} size="sm">
            {formatDocStatus(row.status)}
          </Badge>
        ),
      };

      if (section === 'payments') {
        return [
          indexCol,
          {
            id: 'staffName',
            header: tCol('staffName'),
            nowrap: true,
            cell: (row) => row.staffName || '—',
          },
          {
            id: 'bookingCode',
            header: tCol('bookingCode'),
            nowrap: true,
            cell: (row) => (
              <span className="font-[var(--font-mono)] font-semibold">{row.bookingCode || '—'}</span>
            ),
          },
          {
            id: 'coBill',
            header: tCol('coBill'),
            nowrap: true,
            cell: (row) => (
              <span className="font-[var(--font-mono)]">{row.coBill || row.code || '—'}</span>
            ),
          },
          {
            id: 'documentDate',
            header: tCol('documentDate'),
            nowrap: true,
            cell: (row) => formatReportDateTimeValue(row.documentDate),
          },
          {
            id: 'rooms',
            header: tCol('rooms'),
            nowrap: true,
            cell: (row) => <span className="font-[var(--font-mono)]">{row.rooms || '—'}</span>,
          },
          {
            id: 'guestName',
            header: tCol('guestName'),
            cellClassName: 'max-w-[140px] truncate',
            cell: (row) => (
              <span title={row.guestName || undefined}>{row.guestName || '—'}</span>
            ),
          },
          {
            id: 'companyName',
            header: tCol('companyName'),
            cellClassName: 'max-w-[140px] truncate',
            cell: (row) => {
              const display = formatCompany(row.companyName);
              return <span title={row.companyName ? display : undefined}>{display}</span>;
            },
          },
          {
            id: 'arrivalDate',
            header: tCol('arrivalDate'),
            nowrap: true,
            cell: (row) => formatReportDateValue(row.arrivalDate),
          },
          {
            id: 'departureDate',
            header: tCol('departureDate'),
            nowrap: true,
            cell: (row) => formatReportDateValue(row.departureDate),
          },
          {
            id: 'totalVnd',
            header: tCol('totalVnd'),
            align: 'right',
            nowrap: true,
            cell: (row) => formatReportVnd(row.totalVnd),
            footerCell: () => formatReportVnd(group.totalVnd),
          },
          {
            id: 'depositVnd',
            header: tCol('depositVnd'),
            align: 'right',
            nowrap: true,
            cell: (row) => formatReportVnd(row.depositVnd),
            footerCell: () => formatReportVnd(group.depositVnd),
          },
          {
            id: 'paidVnd',
            header: tCol('paidVnd'),
            align: 'right',
            nowrap: true,
            cell: (row) => formatReportVnd(row.paidVnd),
            footerCell: () => formatReportVnd(group.paidVnd),
          },
          {
            id: 'currencyCode',
            header: tCol('currencyCode'),
            align: 'center',
            nowrap: true,
            cell: (row) => row.currencyCode,
          },
          {
            id: 'amountUsd',
            header: tCol('amountUsd'),
            align: 'right',
            nowrap: true,
            cell: (row) => formatReportUsd(row.amountUsd),
            footerCell: () => formatReportUsd(group.amountUsd),
          },
          statusCol,
        ];
      }

      if (section === 'deposits') {
        return [
          indexCol,
          {
            id: 'code',
            header: tCol('code'),
            nowrap: true,
            cell: (row) => <span className="font-[var(--font-mono)] font-semibold">{row.code}</span>,
          },
          {
            id: 'bookingCode',
            header: tCol('bookingCode'),
            nowrap: true,
            cell: (row) => (
              <span className="font-[var(--font-mono)]">{row.bookingCode || '—'}</span>
            ),
          },
          {
            id: 'rooms',
            header: tCol('rooms'),
            nowrap: true,
            cell: (row) => <span className="font-[var(--font-mono)]">{row.rooms || '—'}</span>,
          },
          {
            id: 'coBill',
            header: tCol('coBill'),
            nowrap: true,
            cell: (row) => <span className="font-[var(--font-mono)]">{row.coBill || '—'}</span>,
          },
          {
            id: 'guestName',
            header: tCol('guestName'),
            cellClassName: 'max-w-[140px] truncate',
            cell: (row) => (
              <span title={row.guestName || undefined}>{row.guestName || '—'}</span>
            ),
          },
          {
            id: 'companyName',
            header: tCol('companyName'),
            cellClassName: 'max-w-[140px] truncate',
            cell: (row) => {
              const display = formatCompany(row.companyName);
              return <span title={row.companyName ? display : undefined}>{display}</span>;
            },
          },
          {
            id: 'staffName',
            header: tCol('staffName'),
            nowrap: true,
            cell: (row) => row.staffName || '—',
          },
          {
            id: 'documentDate',
            header: tCol('documentDate'),
            nowrap: true,
            cell: (row) => formatReportDateTimeValue(row.documentDate),
          },
          {
            id: 'depositVnd',
            header: tCol('depositVnd'),
            align: 'right',
            nowrap: true,
            cell: (row) => formatReportVnd(row.depositVnd),
            footerCell: () => formatReportVnd(group.depositVnd),
          },
          {
            id: 'refundVnd',
            header: tCol('refundVnd'),
            align: 'right',
            nowrap: true,
            cell: (row) => formatReportVnd(row.refundVnd),
            footerCell: () => formatReportVnd(group.refundVnd),
          },
          {
            id: 'refundDate',
            header: tCol('refundDate'),
            nowrap: true,
            cell: (row) => formatReportDateTimeValue(row.refundDate),
          },
          {
            id: 'amountVnd',
            header: tCol('netVnd'),
            align: 'right',
            nowrap: true,
            cell: (row) => formatReportVnd(row.amountVnd),
            footerCell: () => formatReportVnd(group.amountVnd),
          },
          {
            id: 'currencyCode',
            header: tCol('currencyCode'),
            align: 'center',
            nowrap: true,
            cell: (row) => row.currencyCode,
          },
          {
            id: 'amountUsd',
            header: tCol('amountUsd'),
            align: 'right',
            nowrap: true,
            cell: (row) => formatReportUsd(row.amountUsd),
            footerCell: () => formatReportUsd(group.amountUsd),
          },
          statusCol,
        ];
      }

      return [
        indexCol,
        {
          id: 'code',
          header: tCol('code'),
          nowrap: true,
          cell: (row) => <span className="font-[var(--font-mono)] font-semibold">{row.code}</span>,
        },
        {
          id: 'guestName',
          header: tCol('receiver'),
          cell: (row) => row.guestName || '—',
        },
        {
          id: 'staffName',
          header: tCol('staffName'),
          nowrap: true,
          cell: (row) => row.staffName || '—',
        },
        {
          id: 'documentDate',
          header: tCol('documentDate'),
          nowrap: true,
          cell: (row) => formatReportDateTimeValue(row.documentDate),
        },
        {
          id: 'paidVnd',
          header: tCol('voucherAmountVnd'),
          align: 'right',
          nowrap: true,
          cell: (row) => formatReportVnd(row.paidVnd),
          footerCell: () => formatReportVnd(group.paidVnd),
        },
        statusCol,
      ];
    },
    [formatCompany, formatDocStatus, t, tCol],
  );

  const summaryItems = [
    {
      id: 'paymentsVnd',
      label: t('totals.paymentsVnd'),
      value: formatReportVnd(report.totals.paymentsVnd),
      tone: 'text-[var(--color-text)]',
    },
    {
      id: 'depositsVnd',
      label: t('totals.depositsVnd'),
      value: formatReportVnd(report.totals.depositsVnd),
      tone: 'text-[var(--color-info-700)]',
    },
    {
      id: 'refundsVnd',
      label: t('totals.refundsVnd'),
      value: formatReportVnd(report.totals.refundsVnd),
      tone: 'text-[var(--color-warning-700)]',
    },
    {
      id: 'vouchersVnd',
      label: t('totals.vouchersVnd'),
      value: formatReportVnd(report.totals.vouchersVnd),
      tone: 'text-[var(--color-danger-700)]',
    },
    {
      id: 'grandTotalVnd',
      label: t('totals.grandTotalVnd'),
      value: formatReportVnd(report.totals.grandTotalVnd),
      tone: 'text-[var(--color-brand-700)]',
    },
  ] as const;

  return (
    <div className="space-y-5" data-testid="cashier-report-body">
      {/* Totals KPI strip from API totals (no client arithmetic) */}
      <div
        data-testid="cashier-totals-grid"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        {summaryItems.map((item) => (
          <Card key={item.id} data-testid={`cashier-total-${item.id}`}>
            <CardContent className="py-3">
              <div className="text-xs font-medium text-[var(--color-text-secondary)]">
                {item.label}
              </div>
              <div
                className={`mt-1 font-[var(--font-mono)] text-lg font-bold tabular-nums ${item.tone}`}
              >
                {item.value} ₫
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* 3 Sections grouped by payment method */}
      {SECTION_ORDER.map((section) => {
        const sectionGroups = report.groups.filter((g) => g.section === section);
        return (
          <section
            key={section}
            data-testid={`cashier-section-${section}`}
            className="space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--color-text)]">
                {t(`sections.${section}`)}
              </h3>
              <Badge variant="outline" size="sm">
                {tCommon('groupCount', { count: sectionGroups.length })}
              </Badge>
            </div>

            {sectionGroups.length === 0 ? (
              <Card>
                <CardContent className="py-6">
                  <EmptyState
                    icon={<Receipt className="h-5 w-5 text-[var(--color-text-muted)]" />}
                    title={t('emptySectionTitle')}
                    description={t('emptySectionDesc')}
                  />
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {sectionGroups.map((group) => {
                  const groupRows = report.rows.filter(
                    (r) => r.section === section && r.methodId === group.methodId,
                  );
                  return (
                    <div
                      key={`${section}-${group.methodId}`}
                      data-testid={`cashier-group-${section}-${group.methodId}`}
                      className="space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 py-2">
                        <span className="text-sm font-semibold text-[var(--color-text)]">
                          {group.methodName}
                        </span>
                        <span className="font-[var(--font-mono)] text-xs font-bold tabular-nums text-[var(--color-brand-700)]">
                          {t('groupNetAmount', { amount: formatReportVnd(group.amountVnd) })}
                        </span>
                      </div>
                      <ReportTable
                        columns={buildColumnsForSection(section, group)}
                        rows={groupRows}
                        getRowKey={(row, idx) => `${row.code}-${row.documentDate}-${idx}`}
                        hasFooter
                        dense
                        stickyFirstColumn
                        maxHeightClassName="max-h-[48vh]"
                        testId={`cashier-table-${section}-${group.methodId}`}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        );
      })}

      {/* Final totals summary table */}
      <Card data-testid="cashier-final-totals-card">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{t('finalTotalsTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]">
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                    {t('metricCol')}
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                    {t('valueCol')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)]">
                {summaryItems.map((item) => {
                  const isGrand = item.id === 'grandTotalVnd';
                  return (
                    <tr
                      key={item.id}
                      className={isGrand ? 'bg-[var(--color-brand-50)]/50 font-bold' : undefined}
                    >
                      <td className="px-3 py-2">{item.label}</td>
                      <td
                        className={`px-3 py-2 text-right font-[var(--font-mono)] tabular-nums ${item.tone}`}
                      >
                        {item.value} ₫
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
