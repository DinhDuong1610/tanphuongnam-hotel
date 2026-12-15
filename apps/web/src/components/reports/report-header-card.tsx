'use client';

import { useTranslations } from 'next-intl';
import type { ReportHeader } from '@tpn/contracts';
import { Button, Card, CardContent } from '@tpn/ui';
import { FileDown, FileSpreadsheet, Printer, RefreshCw } from 'lucide-react';
import { formatReportDateTimeValue, formatReportDateValue } from './report-formatters';

export interface ReportHeaderCardProps {
  header?: ReportHeader | null;
  fallbackTitle: string;
  isFetching: boolean;
  exportingFormat: 'xlsx' | 'pdf' | 'print' | null;
  actionsDisabled: boolean;
  onRefresh: () => void;
  onExportExcel: () => void;
  onExportPdf: () => void;
  onPrintA4: () => void;
}

export function ReportHeaderCard({
  header,
  fallbackTitle,
  isFetching,
  exportingFormat,
  actionsDisabled,
  onRefresh,
  onExportExcel,
  onExportPdf,
  onPrintA4,
}: ReportHeaderCardProps) {
  const t = useTranslations('reports.detail');
  const busy = exportingFormat !== null;

  return (
    <Card data-testid="report-header-card">
      <CardContent className="flex flex-col gap-4 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1.5">
          {header ? (
            <>
              <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-brand-700)]">
                {header.hotelName}
              </div>
              <div className="text-xs text-[var(--color-text-secondary)]">{header.address}</div>
              <h2
                data-testid="report-header-title"
                className="text-lg font-bold text-[var(--color-text)]"
              >
                {header.title}
              </h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-text-secondary)]">
                <span data-testid="report-header-period">
                  <strong className="font-semibold text-[var(--color-text)]">
                    {t('periodLabel')}:
                  </strong>{' '}
                  {formatReportDateValue(header.period.from)} —{' '}
                  {formatReportDateValue(header.period.to)}
                </span>
                <span data-testid="report-header-generated">
                  <strong className="font-semibold text-[var(--color-text)]">
                    {t('generatedByLabel')}:
                  </strong>{' '}
                  {header.generatedByName} · {formatReportDateTimeValue(header.generatedAt)}
                </span>
              </div>
            </>
          ) : (
            <h2 className="text-lg font-bold text-[var(--color-text)]">{fallbackTitle}</h2>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="md"
            className="min-h-[44px]"
            data-testid="report-refresh-btn"
            loading={isFetching}
            disabled={actionsDisabled || busy}
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={onRefresh}
          >
            {t('refreshBtn')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="md"
            className="min-h-[44px]"
            data-testid="report-export-xlsx-btn"
            loading={exportingFormat === 'xlsx'}
            disabled={actionsDisabled || busy}
            leftIcon={<FileSpreadsheet className="h-4 w-4 text-emerald-700" aria-hidden="true" />}
            onClick={onExportExcel}
          >
            {t('exportExcelBtn')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="md"
            className="min-h-[44px]"
            data-testid="report-export-pdf-btn"
            loading={exportingFormat === 'pdf'}
            disabled={actionsDisabled || busy}
            leftIcon={<FileDown className="h-4 w-4 text-rose-700" aria-hidden="true" />}
            onClick={onExportPdf}
          >
            {t('exportPdfBtn')}
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            className="min-h-[44px]"
            data-testid="report-print-a4-btn"
            loading={exportingFormat === 'print'}
            disabled={actionsDisabled || busy}
            leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
            onClick={onPrintA4}
          >
            {t('printA4Btn')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
