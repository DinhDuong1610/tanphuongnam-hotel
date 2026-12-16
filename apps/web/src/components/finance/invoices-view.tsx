'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { Invoice } from '@tpn/contracts';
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
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  PageHeader,
  Select,
  Spinner,
  cn,
  formatDisplayDateTime,
  formatVnd,
  toast,
} from '@tpn/ui';
import {
  AlertCircle,
  Ban,
  Building2,
  CreditCard,
  Printer,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  type InvoiceSearchQueryInput,
  formatApiErrorMessage,
  isApiClientError,
  useCancelInvoice,
  useCatalog,
  useDebts,
  useInvoices,
} from '@/lib/api';
import { FinanceCancelDialog } from './finance-cancel-dialog';
import { getInvoiceStatusBadgeVariant } from './finance-helpers';
import { InvoicePrintDialog } from './invoice-print-sheet';

interface InvoiceFilterState {
  code: string;
  reservationCode: string;
  guestName: string;
  groupName: string;
  arrivalFrom: string;
  arrivalTo: string;
  departureFrom: string;
  departureTo: string;
  paidFrom: string;
  paidTo: string;
  companyId: string;
  paymentMethodId: string;
  roomId: string;
  status: string;
  createdBy: string;
}

const EMPTY_FILTERS: InvoiceFilterState = {
  code: '',
  reservationCode: '',
  guestName: '',
  groupName: '',
  arrivalFrom: '',
  arrivalTo: '',
  departureFrom: '',
  departureTo: '',
  paidFrom: '',
  paidTo: '',
  companyId: 'ALL',
  paymentMethodId: 'ALL',
  roomId: 'ALL',
  status: 'ALL',
  createdBy: 'ALL',
};

export function InvoicesView() {
  const t = useTranslations('finance.invoices');
  const tCommon = useTranslations('finance.common');
  const tPages = useTranslations('pages.invoices');
  const tNav = useTranslations('nav.items');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const [draft, setDraft] = React.useState<InvoiceFilterState>(EMPTY_FILTERS);
  const [applied, setApplied] = React.useState<InvoiceFilterState>(EMPTY_FILTERS);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [filterError, setFilterError] = React.useState<string | null>(null);

  const [cancelTarget, setCancelTarget] = React.useState<Invoice | null>(null);
  const [cancelError, setCancelError] = React.useState<string | null>(null);
  const [printTarget, setPrintTarget] = React.useState<Invoice | null>(null);
  const [debtsOpen, setDebtsOpen] = React.useState(false);

  const catalogQuery = useCatalog();
  const debtsQuery = useDebts({}, { enabled: debtsOpen });

  const queryParams = React.useMemo<InvoiceSearchQueryInput>(() => {
    const out: InvoiceSearchQueryInput = { page, pageSize };
    if (applied.code.trim()) out.code = applied.code.trim();
    if (applied.reservationCode.trim()) out.reservationCode = applied.reservationCode.trim();
    if (applied.guestName.trim()) out.guestName = applied.guestName.trim();
    if (applied.groupName.trim()) out.groupName = applied.groupName.trim();
    if (applied.arrivalFrom) out.arrivalFrom = applied.arrivalFrom;
    if (applied.arrivalTo) out.arrivalTo = applied.arrivalTo;
    if (applied.departureFrom) out.departureFrom = applied.departureFrom;
    if (applied.departureTo) out.departureTo = applied.departureTo;
    if (applied.paidFrom) out.paidFrom = applied.paidFrom;
    if (applied.paidTo) out.paidTo = applied.paidTo;
    if (applied.companyId !== 'ALL') out.companyId = applied.companyId;
    if (applied.paymentMethodId !== 'ALL') out.paymentMethodId = applied.paymentMethodId;
    if (applied.roomId !== 'ALL') out.roomId = applied.roomId;
    if (applied.status !== 'ALL') out.status = applied.status as Invoice['status'];
    if (applied.createdBy !== 'ALL') out.createdBy = applied.createdBy;
    return out;
  }, [applied, page, pageSize]);

  const invoicesQuery = useInvoices(queryParams);
  const cancelInvoice = useCancelInvoice();

  const companyMap = React.useMemo(
    () => new Map((catalogQuery.data?.companies ?? []).map((c) => [c.id, c.name])),
    [catalogQuery.data?.companies],
  );
  const methodMap = React.useMemo(
    () => new Map((catalogQuery.data?.paymentMethods ?? []).map((m) => [m.id, m.name])),
    [catalogQuery.data?.paymentMethods],
  );

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      (draft.arrivalFrom && draft.arrivalTo && draft.arrivalFrom > draft.arrivalTo) ||
      (draft.departureFrom && draft.departureTo && draft.departureFrom > draft.departureTo) ||
      (draft.paidFrom && draft.paidTo && draft.paidFrom > draft.paidTo)
    ) {
      setFilterError(tCommon('dateRangeInvalid'));
      return;
    }
    setFilterError(null);
    setPage(1);
    setApplied({ ...draft });
  };

  const handleResetFilters = () => {
    setFilterError(null);
    setDraft(EMPTY_FILTERS);
    setApplied(EMPTY_FILTERS);
    setPage(1);
  };

  const columns = React.useMemo<readonly DataTableColumn<Invoice>[]>(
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
        id: 'folio',
        header: tCommon('reservation'),
        cell: (row) => (
          <Link
            href={`/payments/${row.reservationId}?tab=invoices`}
            className="inline-flex max-xl:min-h-[44px] max-xl:min-w-[44px] items-center gap-1 text-xs font-semibold text-[var(--color-brand-700)] hover:underline"
          >
            <CreditCard className="h-3 w-3" aria-hidden="true" />
            <span>{t('openFolioLink')}</span>
          </Link>
        ),
      },
      {
        id: 'paidAt',
        header: t('colPaidAt'),
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap">
            {formatDisplayDateTime(row.paidAt)}
          </span>
        ),
      },
      {
        id: 'customer',
        header: t('colCustomerCompany'),
        cell: (row) => (
          <div className="max-w-[190px] text-xs">
            <div className="truncate font-medium">{row.customerName ?? '—'}</div>
            {row.companyId ? (
              <div className="truncate text-[11px] text-[var(--color-text-muted)]">
                {companyMap.get(row.companyId) ?? '—'}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'type',
        header: t('colType'),
        cell: (row) => (
          <Badge variant="outline" size="sm">
            {row.receiptType}
          </Badge>
        ),
      },
      {
        id: 'methods',
        header: tCommon('paymentMethod'),
        cell: (row) => {
          if (row.payments.length === 0) {
            return <span className="text-xs text-[var(--color-text-muted)]">—</span>;
          }
          return (
            <div className="space-y-0.5 text-xs">
              {row.payments.map((p) => (
                <div key={p.id} className="whitespace-nowrap">
                  {methodMap.get(p.paymentMethodId) ?? '—'} (
                  {p.currencyCode === 'USD' ? `$${p.amountUsd}` : `${formatVnd(p.amountVnd)} ₫`})
                </div>
              ))}
            </div>
          );
        },
      },
      {
        id: 'totalVnd',
        header: t('colTotal'),
        align: 'right',
        cell: (row) => (
          <span className="font-[var(--font-mono)] whitespace-nowrap tabular-nums">
            {formatVnd(row.totalVnd)} ₫
          </span>
        ),
      },
      {
        id: 'paidVnd',
        header: t('colPaid'),
        align: 'right',
        cell: (row) => (
          <span className="font-[var(--font-mono)] font-semibold whitespace-nowrap tabular-nums">
            {formatVnd(row.paidVnd)} ₫
          </span>
        ),
      },
      {
        id: 'remainingVnd',
        header: t('colRemaining'),
        align: 'right',
        cell: (row) => (
          <span
            className={cn(
              'font-[var(--font-mono)] font-semibold whitespace-nowrap tabular-nums',
              row.remainingVnd < 0 && 'text-[var(--color-warning-700)]',
            )}
          >
            {formatVnd(row.remainingVnd)} ₫
          </span>
        ),
      },
      {
        id: 'status',
        header: tCommon('status'),
        cell: (row) => (
          <Badge variant={getInvoiceStatusBadgeVariant(row.status)} size="sm">
            {t(`status.${row.status}`)}
          </Badge>
        ),
      },
      {
        id: 'actors',
        header: `${tCommon('creator')} / ${tCommon('canceller')}`,
        cell: (row) => (
          <div className="text-xs">
            <div>{row.cashierName ?? row.createdByName ?? '—'}</div>
            {row.status === 'CANCELLED' ? (
              <div className="text-[11px] text-[var(--color-danger-700)]">
                {row.cancelledByName ?? '—'} (
                {row.cancelledAt ? formatDisplayDateTime(row.cancelledAt) : ''}) ·{' '}
                {row.cancelReason ?? ''}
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
              variant="outline"
              onClick={() => setPrintTarget(row)}
              leftIcon={<Printer className="h-3 w-3" aria-hidden="true" />}
              data-testid={`invoice-print-${row.code}`}
            >
              {tCommon('print')}
            </Button>
            {row.status === 'PAID' ? (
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
                data-testid={`invoice-cancel-${row.code}`}
              >
                {t('cancelBtn')}
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [companyMap, methodMap, t, tCommon],
  );

  const items = invoicesQuery.data?.items ?? [];
  const total = invoicesQuery.data?.total ?? 0;

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tRoot('home'), href: '/frontdesk' },
          { label: tNav('invoices') },
        ]}
        badge={
          <Badge variant="brand" data-testid="invoices-total-badge">
            {t('totalCountBadge', { count: total })}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setDebtsOpen(true)}
              leftIcon={<Building2 className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="invoices-debts-btn"
            >
              {t('debtsBtn')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void invoicesQuery.refetch()}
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
                <FormField label={t('filterCodeLabel')} htmlFor="inv-f-code">
                  <Input
                    id="inv-f-code"
                    data-testid="invoices-filter-code"
                    value={draft.code}
                    onChange={(e) => setDraft((p) => ({ ...p, code: e.target.value }))}
                    placeholder="P022..."
                  />
                </FormField>

                <FormField label={t('filterResCodeLabel')} htmlFor="inv-f-res">
                  <Input
                    id="inv-f-res"
                    data-testid="invoices-filter-res-code"
                    value={draft.reservationCode}
                    onChange={(e) => setDraft((p) => ({ ...p, reservationCode: e.target.value }))}
                    placeholder="W032..., B000..."
                  />
                </FormField>

                <FormField label={t('filterGuestLabel')} htmlFor="inv-f-guest">
                  <Input
                    id="inv-f-guest"
                    data-testid="invoices-filter-guest"
                    value={draft.guestName}
                    onChange={(e) => setDraft((p) => ({ ...p, guestName: e.target.value }))}
                    placeholder={t('filterGuestPlaceholder')}
                  />
                </FormField>

                <FormField label={t('filterGroupLabel')} htmlFor="inv-f-group">
                  <Input
                    id="inv-f-group"
                    data-testid="invoices-filter-group"
                    value={draft.groupName}
                    onChange={(e) => setDraft((p) => ({ ...p, groupName: e.target.value }))}
                    placeholder={t('filterGroupPlaceholder')}
                  />
                </FormField>

                <FormField label={t('filterCompanyLabel')} htmlFor="inv-f-company">
                  <Select
                    id="inv-f-company"
                    value={draft.companyId}
                    onValueChange={(v) => setDraft((p) => ({ ...p, companyId: v ?? 'ALL' }))}
                    options={[
                      { value: 'ALL', label: t('allOption') },
                      ...(catalogQuery.data?.companies ?? []).map((c) => ({
                        value: c.id,
                        label: c.name,
                      })),
                    ]}
                  />
                </FormField>

                <FormField label={tCommon('paymentMethod')} htmlFor="inv-f-method">
                  <Select
                    id="inv-f-method"
                    value={draft.paymentMethodId}
                    onValueChange={(v) => setDraft((p) => ({ ...p, paymentMethodId: v ?? 'ALL' }))}
                    options={[
                      { value: 'ALL', label: t('allOption') },
                      ...(catalogQuery.data?.paymentMethods ?? []).map((m) => ({
                        value: m.id,
                        label: m.name,
                      })),
                    ]}
                  />
                </FormField>

                <FormField label={tCommon('room')} htmlFor="inv-f-room">
                  <Select
                    id="inv-f-room"
                    value={draft.roomId}
                    onValueChange={(v) => setDraft((p) => ({ ...p, roomId: v ?? 'ALL' }))}
                    options={[
                      { value: 'ALL', label: t('allOption') },
                      ...(catalogQuery.data?.rooms ?? []).map((r) => ({
                        value: r.id,
                        label: `${r.number} (${r.roomClassCode})`,
                      })),
                    ]}
                  />
                </FormField>

                <FormField label={tCommon('status')} htmlFor="inv-f-status">
                  <Select
                    id="inv-f-status"
                    value={draft.status}
                    onValueChange={(v) => setDraft((p) => ({ ...p, status: v ?? 'ALL' }))}
                    options={[
                      { value: 'ALL', label: t('allOption') },
                      { value: 'PAID', label: t('status.PAID') },
                      { value: 'CANCELLED', label: t('status.CANCELLED') },
                    ]}
                  />
                </FormField>

                <FormField label={tCommon('creator')} htmlFor="inv-f-creator">
                  <Select
                    id="inv-f-creator"
                    value={draft.createdBy}
                    onValueChange={(v) => setDraft((p) => ({ ...p, createdBy: v ?? 'ALL' }))}
                    options={[
                      { value: 'ALL', label: t('allOption') },
                      ...(catalogQuery.data?.users ?? []).map((u) => ({
                        value: u.id,
                        label: `${u.fullName} (@${u.username})`,
                      })),
                    ]}
                  />
                </FormField>

                <FormField label={t('filterPaidFromLabel')} htmlFor="inv-f-paid-from">
                  <DatePicker
                    id="inv-f-paid-from"
                    value={draft.paidFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, paidFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterPaidToLabel')} htmlFor="inv-f-paid-to">
                  <DatePicker
                    id="inv-f-paid-to"
                    value={draft.paidTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, paidTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterArrivalFromLabel')} htmlFor="inv-f-arr-from">
                  <DatePicker
                    id="inv-f-arr-from"
                    value={draft.arrivalFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, arrivalFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterArrivalToLabel')} htmlFor="inv-f-arr-to">
                  <DatePicker
                    id="inv-f-arr-to"
                    value={draft.arrivalTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, arrivalTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterDepartureFromLabel')} htmlFor="inv-f-dep-from">
                  <DatePicker
                    id="inv-f-dep-from"
                    value={draft.departureFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, departureFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterDepartureToLabel')} htmlFor="inv-f-dep-to">
                  <DatePicker
                    id="inv-f-dep-to"
                    value={draft.departureTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, departureTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <div className="flex items-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleResetFilters}
                    data-testid="invoices-reset-filter"
                  >
                    {tCommon('resetFilter')}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={invoicesQuery.isFetching}
                    leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="invoices-apply-filter"
                  >
                    {tCommon('filter')}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {invoicesQuery.isError ? (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3 text-xs text-[var(--color-danger-700)]"
          >
            {isApiClientError(invoicesQuery.error)
              ? formatApiErrorMessage(invoicesQuery.error, tErrors, { context: 'finance', locale })
              : tErrors('UNKNOWN')}
          </div>
        ) : null}

        <DataTable
          dense
          stickyHeader
          loading={invoicesQuery.isLoading || catalogQuery.isLoading}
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
        <InvoicePrintDialog
          open={Boolean(printTarget)}
          onOpenChange={(open) => !open && setPrintTarget(null)}
          invoiceId={printTarget?.id ?? null}
          fallbackInvoice={printTarget}
          catalog={catalogQuery.data}
        />
      ) : null}

      <FinanceCancelDialog
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => !open && setCancelTarget(null)}
        title={t('cancelTitle', { code: cancelTarget?.code ?? '' })}
        description={t('cancelDesc')}
        loading={cancelInvoice.isPending}
        errorMessage={cancelError}
        testId="cancel-invoice-dialog"
        onConfirm={async (reason) => {
          if (!cancelTarget) return;
          setCancelError(null);
          try {
            const updated = await cancelInvoice.mutateAsync({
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

      {/* Company Debts Summary Dialog */}
      <Dialog open={debtsOpen} onOpenChange={setDebtsOpen}>
        <DialogContent size="md" closeLabel={tRoot('close')} data-testid="company-debts-dialog">
          <DialogHeader>
            <DialogTitle>{t('debtsDialogTitle')}</DialogTitle>
            <DialogDescription>{t('debtsDialogDesc')}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            {debtsQuery.isLoading ? (
              <div className="flex justify-center py-6">
                <Spinner size="md" />
              </div>
            ) : (debtsQuery.data?.items ?? []).length === 0 ? (
              <div className="py-6 text-center text-sm text-[var(--color-text-muted)]">
                {t('debtsEmpty')}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                      <th className="px-3 py-2">{t('filterCompanyLabel')}</th>
                      <th className="px-3 py-2 text-right">{t('debtsAmountCol')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {(debtsQuery.data?.items ?? []).map((item, idx) => (
                      <tr key={item.companyId ?? `none-${idx}`}>
                        <td className="px-3 py-2 font-medium">
                          {item.companyName ?? t('noCompanyLabel')}
                        </td>
                        <td className="px-3 py-2 text-right font-[var(--font-mono)] font-bold text-[var(--color-danger-700)] tabular-nums">
                          {formatVnd(item.amountVnd)} ₫
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDebtsOpen(false)}>
              {tRoot('close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
