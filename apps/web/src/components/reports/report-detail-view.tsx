'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { CashierReportResponse, ReportName } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  PageHeader,
  Select,
  type SelectOption,
  Skeleton,
  todayHotelIso,
  toast,
} from '@tpn/ui';
import { AlertTriangle, ArrowLeft, FileWarning, X } from 'lucide-react';
import { PrintPreviewDialog } from '@/components/finance/print-preview-dialog';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  formatApiErrorMessage,
  reportsApi,
  useCatalog,
  useReport,
} from '@/lib/api';
import { CashierReportBody } from './cashier-report-body';
import { ReportFiltersBar } from './report-filters-bar';
import { ReportHeaderCard } from './report-header-card';
import {
  REPORT_META_BY_SLUG,
  REPORT_REGISTRY,
  type ReportFilterState,
  type ReportFilterValidationError,
  buildReportQueryInput,
  isReportSlug,
  parseReportFiltersFromSearchParams,
  serializeReportSearchParams,
  validateReportFilterState,
} from './report-registry';
import { StandardReportBody } from './standard-report-body';

export interface ReportDetailViewProps {
  slug: string;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ReportDetailView({ slug }: ReportDetailViewProps) {
  const t = useTranslations('reports');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();

  const [todayIso] = React.useState<string>(() => todayHotelIso());
  const validSlug = isReportSlug(slug);
  const reportName: ReportName = validSlug ? slug : 'cashier';

  const parsedFromUrl = React.useMemo(
    () =>
      parseReportFiltersFromSearchParams(
        reportName,
        new URLSearchParams(searchKey),
        todayIso,
      ),
    [reportName, searchKey, todayIso],
  );

  const syncKey = `${reportName}:${searchKey}`;
  const [prevSyncKey, setPrevSyncKey] = React.useState(syncKey);
  const [draft, setDraft] = React.useState<ReportFilterState>(parsedFromUrl);
  const [applied, setApplied] = React.useState<ReportFilterState>(parsedFromUrl);
  const [validationError, setValidationError] =
    React.useState<ReportFilterValidationError | null>(() =>
      validateReportFilterState(reportName, parsedFromUrl),
    );
  const [exportingFormat, setExportingFormat] = React.useState<'xlsx' | 'pdf' | 'print' | null>(
    null,
  );
  const [exportError, setExportError] = React.useState<string | null>(null);
  const [pdfPreview, setPdfPreview] = React.useState<{ url: string; filename: string } | null>(
    null,
  );

  if (prevSyncKey !== syncKey) {
    setPrevSyncKey(syncKey);
    setDraft(parsedFromUrl);
    setApplied(parsedFromUrl);
    setValidationError(validateReportFilterState(reportName, parsedFromUrl));
  }

  const pdfUrlRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    pdfUrlRef.current = pdfPreview?.url ?? null;
  }, [pdfPreview]);

  React.useEffect(() => {
    return () => {
      if (pdfUrlRef.current) {
        URL.revokeObjectURL(pdfUrlRef.current);
      }
    };
  }, []);

  const closePdfPreview = React.useCallback(() => {
    setPdfPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
  }, []);

  const catalogQuery = useCatalog();
  const appliedValidation = validateReportFilterState(reportName, applied);
  const queryParams = React.useMemo(() => {
    if (!validSlug || appliedValidation) return null;
    return buildReportQueryInput(reportName, applied);
  }, [applied, appliedValidation, reportName, validSlug]);

  const reportQuery = useReport(
    reportName,
    queryParams as Parameters<typeof useReport<typeof reportName>>[1],
    { enabled: validSlug && queryParams !== null },
  );

  const switcherOptions = React.useMemo<SelectOption<ReportName>[]>(
    () =>
      REPORT_REGISTRY.map((meta, idx) => ({
        value: meta.slug,
        label: `${idx + 1}. ${t(`items.${meta.slug}.title`)}`,
      })),
    [t],
  );

  if (!validSlug) {
    return (
      <div className="flex flex-col">
        <PageHeader
          breadcrumbs={[
            { label: tCommon('home'), href: '/frontdesk' },
            { label: t('breadcrumbLabel'), href: '/reports' },
          ]}
          title={t('detail.notFoundTitle')}
        />
        <div className="mx-auto w-full max-w-[1600px] p-4 sm:p-5">
          <Card>
            <CardContent className="py-12">
              <EmptyState
                icon={<FileWarning className="h-6 w-6 text-[var(--color-warning-600)]" />}
                title={t('detail.notFoundTitle')}
                description={t('detail.notFoundDesc')}
                action={
                  <Link href="/reports">
                    <Button variant="primary" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                      {t('detail.backToIndex')}
                    </Button>
                  </Link>
                }
              />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const meta = REPORT_META_BY_SLUG[reportName];

  const applyAndSyncUrl = (nextState: ReportFilterState) => {
    const err = validateReportFilterState(reportName, nextState);
    setValidationError(err);
    if (err) return;
    setExportError(null);
    setApplied(nextState);
    const qs = serializeReportSearchParams(reportName, nextState).toString();
    router.replace(qs ? `/reports/${reportName}?${qs}` : `/reports/${reportName}`, {
      scroll: false,
    });
  };

  const handleReset = () => {
    const defaults = parseReportFiltersFromSearchParams(
      reportName,
      new URLSearchParams(),
      todayIso,
    );
    setDraft(defaults);
    applyAndSyncUrl(defaults);
  };

  const handleExport = async (mode: 'xlsx' | 'pdf' | 'print') => {
    const currentParams = buildReportQueryInput(reportName, applied);
    setExportError(null);
    setExportingFormat(mode);
    try {
      const result = await reportsApi.downloadExport(
        reportName,
        currentParams as Parameters<typeof reportsApi.downloadExport<typeof reportName>>[1],
        mode === 'xlsx' ? 'xlsx' : 'pdf',
      );
      if (mode === 'print') {
        const nextUrl = URL.createObjectURL(result.blob);
        setPdfPreview((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { url: nextUrl, filename: result.filename };
        });
      } else {
        triggerBlobDownload(result.blob, result.filename);
        toast({
          title:
            mode === 'xlsx'
              ? t('detail.exportExcelSuccess', { filename: result.filename })
              : t('detail.exportPdfSuccess', { filename: result.filename }),
          variant: 'success',
        });
      }
    } catch (err) {
      const message = formatApiErrorMessage(err, tErrors, {
        context: 'reports',
        locale,
      });
      setExportError(message);
      toast({ title: message, variant: 'danger' });
    } finally {
      setExportingFormat(null);
    }
  };

  const reportData = reportQuery.data;

  return (
    <div className="flex flex-col">
      <PageHeader
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: t('breadcrumbLabel'), href: '/reports' },
          { label: t(`items.${reportName}.title`) },
        ]}
        title={t(`items.${reportName}.title`)}
        description={t(`items.${reportName}.description`)}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" size="sm">
              {t(`filterBadges.${meta.filterKind}`)}
            </Badge>
            {meta.needsConfirmation ? (
              <Badge variant="warning" size="sm">
                {t('index.confirmBadge')}
              </Badge>
            ) : null}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-60 sm:w-72">
              <Select
                aria-label={t('detail.switchReportLabel')}
                options={switcherOptions}
                value={reportName}
                onValueChange={(nextSlug) => {
                  if (nextSlug && nextSlug !== reportName) {
                    router.push(`/reports/${nextSlug}`);
                  }
                }}
              />
            </div>
            <Link href="/reports">
              <Button
                type="button"
                variant="outline"
                size="md"
                className="min-h-[44px]"
                data-testid="report-back-to-index-btn"
                leftIcon={<ArrowLeft className="h-4 w-4" aria-hidden="true" />}
              >
                {t('detail.backToIndex')}
              </Button>
            </Link>
          </div>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 p-4 sm:p-5">
        <ReportFiltersBar
          slug={reportName}
          draft={draft}
          locale={locale}
          companies={catalogQuery.data?.companies ?? []}
          validationError={validationError}
          onDraftChange={(patch) => {
            setValidationError(null);
            setDraft((prev) => ({ ...prev, ...patch }));
          }}
          onSubmit={() => applyAndSyncUrl(draft)}
          onReset={handleReset}
        />

        <ReportHeaderCard
          header={reportData?.header ?? null}
          fallbackTitle={t(`items.${reportName}.title`)}
          isFetching={reportQuery.isFetching}
          exportingFormat={exportingFormat}
          actionsDisabled={Boolean(appliedValidation)}
          onRefresh={() => void reportQuery.refetch()}
          onExportExcel={() => void handleExport('xlsx')}
          onExportPdf={() => void handleExport('pdf')}
          onPrintA4={() => void handleExport('print')}
        />

        {exportError ? (
          <div
            role="alert"
            data-testid="report-export-error"
            className="flex items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3.5 text-sm text-[var(--color-danger-800)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-danger-600)]"
                aria-hidden="true"
              />
              <span className="font-medium">{exportError}</span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={tCommon('close')}
              onClick={() => setExportError(null)}
              className="min-h-[44px] min-w-[44px] text-[var(--color-danger-700)] hover:bg-[var(--color-danger-100)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        ) : null}

        {reportQuery.isPending ? (
          <div className="space-y-4" data-testid="report-loading-skeleton">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 4 }).map((_, idx) => (
                <Card key={idx}>
                  <CardContent className="space-y-2 py-3">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-6 w-32" />
                  </CardContent>
                </Card>
              ))}
            </div>
            <Card>
              <CardContent className="space-y-2.5 py-4">
                <Skeleton className="h-8 w-full" />
                {Array.from({ length: 5 }).map((_, idx) => (
                  <Skeleton key={idx} className="h-7 w-full" />
                ))}
              </CardContent>
            </Card>
          </div>
        ) : reportQuery.isError ? (
          <Card data-testid="report-load-error">
            <CardContent className="py-10">
              <EmptyState
                icon={<AlertTriangle className="h-6 w-6 text-[var(--color-danger-600)]" />}
                title={t('detail.errorTitle')}
                description={formatApiErrorMessage(reportQuery.error, tErrors, {
                  context: 'reports',
                  locale,
                })}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px]"
                    onClick={() => void reportQuery.refetch()}
                  >
                    {tCommon('retry')}
                  </Button>
                }
              />
            </CardContent>
          </Card>
        ) : reportData ? (
          reportName === 'cashier' ? (
            <CashierReportBody report={reportData as CashierReportResponse} />
          ) : (
            <StandardReportBody
              slug={reportName}
              report={reportData as Exclude<typeof reportData, CashierReportResponse>}
            />
          )
        ) : null}
      </div>

      <PrintPreviewDialog
        open={Boolean(pdfPreview)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closePdfPreview();
        }}
        title={t('detail.printPreviewTitle', { title: t(`items.${reportName}.title`) })}
        description={t('detail.printPreviewDesc')}
        pdfUrl={pdfPreview?.url ?? null}
        landscape
        testId="report-print-preview-dialog"
        iframeTestId="report-print-preview-iframe"
      />
    </div>
  );
}
