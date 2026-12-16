'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { Deposit } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DataTable,
  type DataTableColumn,
  DatePicker,
  FormField,
  Input,
  PageHeader,
  Select,
  formatDisplayDateTime,
  formatVnd,
  toast,
} from '@tpn/ui';
import {
  AlertCircle,
  Ban,
  CreditCard,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  type DepositSearchQueryInput,
  formatApiErrorMessage,
  isApiClientError,
  useCancelDeposit,
  useCatalog,
  useDeposits,
  useReservation,
} from '@/lib/api';
import { CollectDepositDialog, RefundDepositDialog } from './deposit-dialogs';
import { DepositPrintDialog } from './deposit-print-sheet';
import { FinanceCancelDialog } from './finance-cancel-dialog';
import { getDepositStatusBadgeVariant } from './finance-helpers';

interface DepositFilterState {
  code: string;
  reservationCode: string;
  invoiceCode: string;
  receivedFrom: string;
  receivedTo: string;
  createdFrom: string;
  createdTo: string;
  status: string;
  cancelled: string;
  reservationId: string;
}

export interface DepositsViewProps {
  initialReservationId?: string | null;
}

export function DepositsView({ initialReservationId }: DepositsViewProps) {
  const t = useTranslations('finance.deposits');
  const tCommon = useTranslations('finance.common');
  const tPages = useTranslations('pages.deposits');
  const tNav = useTranslations('nav.items');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const initialFilters: DepositFilterState = {
    code: '',
    reservationCode: '',
    invoiceCode: '',
    receivedFrom: '',
    receivedTo: '',
    createdFrom: '',
    createdTo: '',
    status: 'ALL',
    cancelled: 'ALL',
    reservationId: initialReservationId ?? '',
  };

  const [draft, setDraft] = React.useState<DepositFilterState>(initialFilters);
  const [applied, setApplied] = React.useState<DepositFilterState>(initialFilters);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [filterError, setFilterError] = React.useState<string | null>(null);

  const [collectOpen, setCollectOpen] = React.useState(false);
  const [refundTarget, setRefundTarget] = React.useState<Deposit | null>(null);
  const [cancelTarget, setCancelTarget] = React.useState<Deposit | null>(null);
  const [cancelError, setCancelError] = React.useState<string | null>(null);
  const [printTarget, setPrintTarget] = React.useState<Deposit | null>(null);

  const catalogQuery = useCatalog();
  const initialReservationQuery = useReservation(applied.reservationId, {
    enabled: Boolean(applied.reservationId),
  });

  const queryParams = React.useMemo<DepositSearchQueryInput>(() => {
    const out: DepositSearchQueryInput = { page, pageSize };
    if (applied.code.trim()) out.code = applied.code.trim();
    if (applied.reservationId.trim()) out.reservationId = applied.reservationId.trim();
    if (applied.reservationCode.trim()) out.reservationCode = applied.reservationCode.trim();
    if (applied.invoiceCode.trim()) out.invoiceCode = applied.invoiceCode.trim();
    if (applied.receivedFrom) out.receivedFrom = applied.receivedFrom;
    if (applied.receivedTo) out.receivedTo = applied.receivedTo;
    if (applied.createdFrom) out.createdFrom = applied.createdFrom;
    if (applied.createdTo) out.createdTo = applied.createdTo;
    if (applied.status !== 'ALL') {
      out.status = applied.status as Deposit['status'];
    } else if (applied.cancelled === 'true') {
      out.cancelled = true;
    } else if (applied.cancelled === 'false') {
      out.cancelled = false;
    }
    return out;
  }, [applied, page, pageSize]);

  const depositsQuery = useDeposits(queryParams);
  const cancelDeposit = useCancelDeposit();

  const methodMap = React.useMemo(
    () => new Map((catalogQuery.data?.paymentMethods ?? []).map((m) => [m.id, m.name])),
    [catalogQuery.data?.paymentMethods],
  );

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      (draft.receivedFrom && draft.receivedTo && draft.receivedFrom > draft.receivedTo) ||
      (draft.createdFrom && draft.createdTo && draft.createdFrom > draft.createdTo)
    ) {
      setFilterError(tCommon('dateRangeInvalid'));
      return;
    }
    setFilterError(null);
    setPage(1);
    setApplied({ ...draft });
  };

  const handleResetFilters = () => {
    const empty: DepositFilterState = {
      code: '',
      reservationCode: '',
      invoiceCode: '',
      receivedFrom: '',
      receivedTo: '',
      createdFrom: '',
      createdTo: '',
      status: 'ALL',
      cancelled: 'ALL',
      reservationId: '',
    };
    setFilterError(null);
    setDraft(empty);
    setApplied(empty);
    setPage(1);
  };

  const columns = React.useMemo<readonly DataTableColumn<Deposit>[]>(
    () => [
      {
        id: 'code',
        header: t('colCode'),
        cell: (row) => (
          <span className="font-[var(--font-mono)] font-bold text-[var(--color-text)]">
            {row.code}
          </span>
        ),
      },
      {
        id: 'reservation',
        header: tCommon('reservation'),
        cell: (row) => (
          <Link
            href={`/payments/${row.reservationId}?tab=deposits`}
            className="inline-flex max-xl:min-h-[44px] max-xl:min-w-[44px] items-center gap-1 font-[var(--font-mono)] text-xs font-semibold text-[var(--color-brand-700)] hover:underline"
          >
            <CreditCard className="h-3 w-3" aria-hidden="true" />
            <span>{t('openFolioLink')}</span>
          </Link>
        ),
      },
      {
        id: 'receivedAt',
        header: t('colReceivedAt'),
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap">
            {formatDisplayDateTime(row.receivedAt)}
          </span>
        ),
      },
      {
        id: 'method',
        header: tCommon('paymentMethod'),
        cell: (row) => methodMap.get(row.paymentMethodId) ?? '—',
      },
      {
        id: 'amount',
        header: t('colAmount'),
        align: 'right',
        cell: (row) => (
          <div className="font-[var(--font-mono)] tabular-nums">
            <div className="font-semibold">
              {row.currencyCode === 'USD'
                ? `$${row.amountUsd}`
                : `${formatVnd(row.amountVnd)} ₫`}
            </div>
            {row.currencyCode === 'USD' ? (
              <div className="text-[11px] text-[var(--color-text-muted)]">
                {formatVnd(row.amountVnd)} ₫ (×{formatVnd(row.exchangeRate)})
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'available',
        header: t('colAvailable'),
        align: 'right',
        cell: (row) => (
          <span className="font-[var(--font-mono)] font-bold text-[var(--color-brand-700)] tabular-nums">
            {formatVnd(row.availableVnd)} ₫
          </span>
        ),
      },
      {
        id: 'refunded',
        header: t('colRefunded'),
        align: 'right',
        cell: (row) => {
          const hasRefund = row.refundAmount > 0 || row.refundAmountUsd !== '0.00';
          if (!hasRefund) return <span className="text-[var(--color-text-muted)]">—</span>;
          return (
            <div className="text-right text-xs">
              <div className="font-[var(--font-mono)] font-medium">
                {row.currencyCode === 'USD'
                  ? `$${row.refundAmountUsd}`
                  : `${formatVnd(row.refundAmount)} ₫`}
              </div>
              {row.refundedByName ? (
                <div className="text-[11px] text-[var(--color-text-muted)]">
                  {row.refundedByName}
                </div>
              ) : null}
            </div>
          );
        },
      },
      {
        id: 'status',
        header: tCommon('status'),
        cell: (row) => (
          <div className="space-y-0.5">
            <Badge variant={getDepositStatusBadgeVariant(row.status)} size="sm">
              {t(`status.${row.status}`)}
            </Badge>
            {row.cancelledByName ? (
              <div className="text-[11px] text-[var(--color-danger-700)]">
                {row.cancelledByName} ({row.cancelledAt ? formatDisplayDateTime(row.cancelledAt) : ''})
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'cashier',
        header: tCommon('cashier'),
        cell: (row) => (
          <div className="text-xs">
            <div>{row.cashierName ?? row.createdByName ?? '—'}</div>
            {row.note ? (
              <div className="max-w-[160px] truncate text-[11px] text-[var(--color-text-muted)]">
                {row.note}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'actions',
        header: tCommon('actions'),
        align: 'right',
        cell: (row) => (
          <div className="flex items-center justify-end gap-1 whitespace-nowrap">
            <Button
              type="button"
              size="xs"
              variant="ghost"
              onClick={() => setPrintTarget(row)}
              leftIcon={<Printer className="h-3 w-3" aria-hidden="true" />}
              data-testid={`deposit-print-${row.code}`}
            >
              {tCommon('print')}
            </Button>
            {row.availableVnd > 0 && row.status !== 'CANCELLED' ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => setRefundTarget(row)}
                leftIcon={<RotateCcw className="h-3 w-3" aria-hidden="true" />}
                data-testid={`deposit-refund-${row.code}`}
              >
                {t('refundBtn')}
              </Button>
            ) : null}
            {row.status === 'ACTIVE' &&
            row.availableVnd === row.amountVnd &&
            row.refundAmount === 0 &&
            row.refundAmountUsd === '0.00' ? (
              <Button
                type="button"
                size="xs"
                variant="ghost"
                className="text-[var(--color-danger-600)]"
                onClick={() => {
                  setCancelError(null);
                  setCancelTarget(row);
                }}
                leftIcon={<Ban className="h-3 w-3" aria-hidden="true" />}
                data-testid={`deposit-cancel-${row.code}`}
              >
                {t('cancelBtn')}
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [methodMap, t, tCommon],
  );

  const items = depositsQuery.data?.items ?? [];
  const total = depositsQuery.data?.total ?? 0;

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tRoot('home'), href: '/frontdesk' },
          { label: tNav('deposits') },
        ]}
        badge={
          <Badge variant="brand" data-testid="deposits-total-badge">
            {t('totalCountBadge', { count: total })}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!catalogQuery.data}
              onClick={() => setCollectOpen(true)}
              leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="deposits-collect-btn"
            >
              {t('collectBtn')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void depositsQuery.refetch()}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {tCommon('refresh')}
            </Button>
          </div>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 py-4 sm:px-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-[var(--text-md)]">{t('filtersTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleApplyFilters} className="space-y-3">
              {filterError ? (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-xs font-medium text-[var(--color-danger-700)]"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{filterError}</span>
                </div>
              ) : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <FormField label={t('filterCodeLabel')} htmlFor="dep-f-code">
                  <Input
                    id="dep-f-code"
                    data-testid="deposits-filter-code"
                    value={draft.code}
                    onChange={(e) => setDraft((p) => ({ ...p, code: e.target.value }))}
                    placeholder="C001..."
                  />
                </FormField>

                <FormField label={t('filterReservationCodeLabel')} htmlFor="dep-f-res">
                  <Input
                    id="dep-f-res"
                    data-testid="deposits-filter-res-code"
                    value={draft.reservationCode}
                    onChange={(e) => setDraft((p) => ({ ...p, reservationCode: e.target.value }))}
                    placeholder="W032..., B000..."
                  />
                </FormField>

                <FormField label={t('filterInvoiceCodeLabel')} htmlFor="dep-f-inv">
                  <Input
                    id="dep-f-inv"
                    data-testid="deposits-filter-inv-code"
                    value={draft.invoiceCode}
                    onChange={(e) => setDraft((p) => ({ ...p, invoiceCode: e.target.value }))}
                    placeholder="P022..."
                  />
                </FormField>

                <FormField label={tCommon('status')} htmlFor="dep-f-status">
                  <Select
                    id="dep-f-status"
                    value={draft.status}
                    onValueChange={(v) => setDraft((p) => ({ ...p, status: v ?? 'ALL' }))}
                    options={[
                      { value: 'ALL', label: t('statusAll') },
                      { value: 'ACTIVE', label: t('status.ACTIVE') },
                      { value: 'APPLIED', label: t('status.APPLIED') },
                      { value: 'REFUNDED', label: t('status.REFUNDED') },
                      { value: 'CANCELLED', label: t('status.CANCELLED') },
                    ]}
                  />
                </FormField>

                <FormField label={t('filterCancelledLabel')} htmlFor="dep-f-cancelled">
                  <Select
                    id="dep-f-cancelled"
                    value={draft.cancelled}
                    onValueChange={(v) => setDraft((p) => ({ ...p, cancelled: v ?? 'ALL' }))}
                    options={[
                      { value: 'ALL', label: t('cancelledAll') },
                      { value: 'false', label: t('cancelledFalse') },
                      { value: 'true', label: t('cancelledTrue') },
                    ]}
                  />
                </FormField>

                <FormField label={t('filterReceivedFromLabel')} htmlFor="dep-f-rec-from">
                  <DatePicker
                    id="dep-f-rec-from"
                    value={draft.receivedFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, receivedFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterReceivedToLabel')} htmlFor="dep-f-rec-to">
                  <DatePicker
                    id="dep-f-rec-to"
                    value={draft.receivedTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, receivedTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <div className="flex items-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleResetFilters}
                    data-testid="deposits-reset-filter"
                  >
                    {tCommon('resetFilter')}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={depositsQuery.isFetching}
                    leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="deposits-apply-filter"
                  >
                    {tCommon('filter')}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {depositsQuery.isError ? (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3 text-xs text-[var(--color-danger-700)]"
          >
            {isApiClientError(depositsQuery.error)
              ? formatApiErrorMessage(depositsQuery.error, tErrors, { context: 'finance', locale })
              : tErrors('UNKNOWN')}
          </div>
        ) : null}

        <DataTable
          dense
          stickyHeader
          loading={depositsQuery.isLoading || catalogQuery.isLoading}
          data={items}
          columns={columns}
          getRowId={(row) => row.id}
          emptyTitle={t('emptyTitle')}
          emptyDescription={t('emptyDesc')}
          pagination={{
            page,
            pageSize,
            total,
            onPageChange: setPage,
            pageSizeOptions: [20, 50, 100],
            onPageSizeChange: (next) => {
              setPageSize(next);
              setPage(1);
            },
          }}
        />
      </div>

      {catalogQuery.data ? (
        <>
          <CollectDepositDialog
            open={collectOpen}
            onOpenChange={setCollectOpen}
            catalog={catalogQuery.data}
            initialReservation={initialReservationQuery.data ?? null}
          />

          <RefundDepositDialog
            open={Boolean(refundTarget)}
            onOpenChange={(open) => !open && setRefundTarget(null)}
            deposit={refundTarget}
          />

          <DepositPrintDialog
            open={Boolean(printTarget)}
            onOpenChange={(open) => !open && setPrintTarget(null)}
            deposit={printTarget}
            catalog={catalogQuery.data}
          />
        </>
      ) : null}

      <FinanceCancelDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title={t('cancelTitle', { code: cancelTarget?.code ?? '' })}
        description={t('cancelDesc')}
        loading={cancelDeposit.isPending}
        errorMessage={cancelError}
        testId="cancel-deposit-dialog"
        onConfirm={async (reason) => {
          if (!cancelTarget) return;
          setCancelError(null);
          try {
            const updated = await cancelDeposit.mutateAsync({
              id: cancelTarget.id,
              input: { reason },
            });
            toast({ title: t('cancelSuccess', { code: updated.code }), variant: 'success' });
            setCancelTarget(null);
          } catch (err) {
            setCancelError(formatApiErrorMessage(err, tErrors, { context: 'finance', locale }));
          }
        }}
      />
    </div>
  );
}
