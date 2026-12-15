'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, PaymentVoucher } from '@tpn/contracts';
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
  MoneyInput,
  PageHeader,
  Select,
  Textarea,
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
  todayHotelIso,
  toast,
} from '@tpn/ui';
import {
  AlertCircle,
  Ban,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  type PaymentVoucherSearchQueryInput,
  type UpdatePaymentVoucherInput,
  formatApiErrorMessage,
  isApiClientError,
  useCancelPaymentVoucher,
  useCatalog,
  useCreatePaymentVoucher,
  useDeletePaymentVoucher,
  usePaymentVouchers,
  useUpdatePaymentVoucher,
} from '@/lib/api';
import { FinanceCancelDialog } from './finance-cancel-dialog';
import { VoucherPrintDialog } from './voucher-print-sheet';

interface VoucherFilterState {
  code: string;
  createdFrom: string;
  createdTo: string;
  accountingFrom: string;
  accountingTo: string;
  reasonId: string;
  deleted: 'false' | 'true';
}

const EMPTY_VOUCHER_FILTERS: VoucherFilterState = {
  code: '',
  createdFrom: '',
  createdTo: '',
  accountingFrom: '',
  accountingTo: '',
  reasonId: 'ALL',
  deleted: 'false',
};

interface VoucherFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: CatalogResponse;
  editing: PaymentVoucher | null;
}

function VoucherFormDialog({
  open,
  onOpenChange,
  catalog,
  editing,
}: VoucherFormDialogProps) {
  const tRoot = useTranslations('common');
  const [busy, setBusy] = React.useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent
        size="md"
        closeLabel={tRoot('close')}
        data-testid="voucher-form-dialog"
      >
        {open ? (
          <VoucherFormBody
            key={editing?.id ?? 'new'}
            onOpenChange={onOpenChange}
            catalog={catalog}
            editing={editing}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function VoucherFormBody({
  onOpenChange,
  catalog,
  editing,
  onBusyChange,
}: Omit<VoucherFormDialogProps, 'open'> & { onBusyChange: (busy: boolean) => void }) {
  const t = useTranslations('finance.vouchers');
  const tCommon = useTranslations('finance.common');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const createVoucher = useCreatePaymentVoucher();
  const updateVoucher = useUpdatePaymentVoucher();

  const defaultMethodId =
    catalog.paymentMethods.find((m) => !m.isDebt)?.id ??
    catalog.paymentMethods[0]?.id ??
    '';
  const defaultReasonId = catalog.voucherReasons[0]?.id ?? '';

  const [receiver, setReceiver] = React.useState(() => editing?.receiver ?? '');
  const [address, setAddress] = React.useState(() => editing?.address ?? '');
  const [accountingDate, setAccountingDate] = React.useState(
    () => editing?.accountingDate ?? todayHotelIso(),
  );
  const [paymentMethodId, setPaymentMethodId] = React.useState(
    () => editing?.paymentMethodId ?? defaultMethodId,
  );
  const [reasonId, setReasonId] = React.useState(() => editing?.reasonId ?? defaultReasonId);
  const [amount, setAmount] = React.useState<number | null>(() => editing?.amount ?? null);
  const [note, setNote] = React.useState(() => editing?.note ?? '');
  const [formError, setFormError] = React.useState<string | null>(null);

  const isPending = createVoucher.isPending || updateVoucher.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiver.trim()) {
      setFormError(t('receiverRequired'));
      return;
    }
    if (!accountingDate) {
      setFormError(t('accountingDateRequired'));
      return;
    }
    if (!paymentMethodId) {
      setFormError(t('methodRequired'));
      return;
    }
    if (!reasonId) {
      setFormError(t('reasonRequired'));
      return;
    }
    if (amount === null || !Number.isInteger(amount) || amount <= 0) {
      setFormError(t('invalidAmount'));
      return;
    }

    setFormError(null);
    onBusyChange(true);
    try {
      if (editing) {
        const patch: UpdatePaymentVoucherInput = {};
        if (receiver.trim() !== editing.receiver) patch.receiver = receiver.trim();
        if ((address.trim() || null) !== editing.address && address.trim()) {
          patch.address = address.trim();
        }
        if (accountingDate !== editing.accountingDate) patch.accountingDate = accountingDate;
        if (paymentMethodId !== editing.paymentMethodId) patch.paymentMethodId = paymentMethodId;
        if (reasonId !== editing.reasonId) patch.reasonId = reasonId;
        if (amount !== editing.amount) patch.amount = amount;
        if ((note.trim() || null) !== editing.note && note.trim()) {
          patch.note = note.trim();
        }
        const updated = await updateVoucher.mutateAsync({
          id: editing.id,
          input: patch,
        });
        toast({ title: t('updateSuccess', { code: updated.code }), variant: 'success' });
      } else {
        const created = await createVoucher.mutateAsync({
          receiver: receiver.trim(),
          address: address.trim() || undefined,
          accountingDate,
          paymentMethodId,
          reasonId,
          amount,
          note: note.trim() || undefined,
        });
        toast({ title: t('createSuccess', { code: created.code }), variant: 'success' });
      }
      onOpenChange(false);
    } catch (err) {
      setFormError(formatApiErrorMessage(err, tErrors, { context: 'finance', locale }));
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
          <DialogHeader>
            <DialogTitle>
              {editing ? t('editTitle', { code: editing.code }) : t('createTitle')}
            </DialogTitle>
            <DialogDescription>{t('formDesc')}</DialogDescription>
          </DialogHeader>

          <DialogBody className="space-y-3">
            {formError ? (
              <div
                role="alert"
                data-testid="voucher-form-error"
                className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-xs font-medium text-[var(--color-danger-700)]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={t('receiverLabel')} required htmlFor="v-receiver">
                <Input
                  id="v-receiver"
                  data-testid="voucher-receiver-input"
                  value={receiver}
                  onChange={(e) => setReceiver(e.target.value)}
                  placeholder={t('receiverPlaceholder')}
                />
              </FormField>

              <FormField label={t('accountingDateLabel')} required htmlFor="v-acc-date">
                <DatePicker
                  id="v-acc-date"
                  value={accountingDate || null}
                  onValueChange={(v) => setAccountingDate(v ?? '')}
                  locale={locale}
                />
              </FormField>
            </div>

            <FormField label={t('addressLabel')} htmlFor="v-address">
              <Input
                id="v-address"
                data-testid="voucher-address-input"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={t('addressPlaceholder')}
              />
            </FormField>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={tCommon('paymentMethod')} required htmlFor="v-method">
                <Select
                  id="v-method"
                  value={paymentMethodId || null}
                  onValueChange={(v) => setPaymentMethodId(v ?? '')}
                  options={catalog.paymentMethods.map((m) => ({
                    value: m.id,
                    label: m.name,
                  }))}
                />
              </FormField>

              <FormField label={t('amountLabel')} required htmlFor="v-amount">
                <MoneyInput
                  id="v-amount"
                  data-testid="voucher-amount-input"
                  currency="VND"
                  min={1}
                  value={amount}
                  onValueChange={setAmount}
                />
              </FormField>
            </div>

            <FormField label={t('reasonLabel')} required htmlFor="v-reason">
              <Select
                id="v-reason"
                value={reasonId || null}
                onValueChange={(v) => setReasonId(v ?? '')}
                options={catalog.voucherReasons.map((r) => ({
                  value: r.id,
                  label: r.name,
                }))}
              />
            </FormField>

            <FormField label={tCommon('note')} htmlFor="v-note">
              <Textarea
                id="v-note"
                data-testid="voucher-note-input"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('notePlaceholder')}
              />
            </FormField>
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              {tRoot('cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={isPending}
              data-testid="voucher-form-submit"
            >
              {editing ? t('saveEditBtn') : t('createSubmitBtn')}
            </Button>
      </DialogFooter>
    </form>
  );
}

export function VouchersView() {
  const t = useTranslations('finance.vouchers');
  const tCommon = useTranslations('finance.common');
  const tPages = useTranslations('pages.vouchers');
  const tNav = useTranslations('nav.items');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const [draft, setDraft] = React.useState<VoucherFilterState>(EMPTY_VOUCHER_FILTERS);
  const [applied, setApplied] = React.useState<VoucherFilterState>(EMPTY_VOUCHER_FILTERS);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [filterError, setFilterError] = React.useState<string | null>(null);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingTarget, setEditingTarget] = React.useState<PaymentVoucher | null>(null);
  const [removeTarget, setRemoveTarget] = React.useState<{
    voucher: PaymentVoucher;
    mode: 'delete' | 'cancel';
  } | null>(null);
  const [removeError, setRemoveError] = React.useState<string | null>(null);
  const [printTarget, setPrintTarget] = React.useState<PaymentVoucher | null>(null);

  const catalogQuery = useCatalog();
  const deleteVoucher = useDeletePaymentVoucher();
  const cancelVoucher = useCancelPaymentVoucher();

  const queryParams = React.useMemo<PaymentVoucherSearchQueryInput>(() => {
    const out: PaymentVoucherSearchQueryInput = {
      page,
      pageSize,
      deleted: applied.deleted === 'true',
    };
    if (applied.code.trim()) out.code = applied.code.trim();
    if (applied.createdFrom) out.createdFrom = applied.createdFrom;
    if (applied.createdTo) out.createdTo = applied.createdTo;
    if (applied.accountingFrom) out.accountingFrom = applied.accountingFrom;
    if (applied.accountingTo) out.accountingTo = applied.accountingTo;
    if (applied.reasonId !== 'ALL') out.reasonId = applied.reasonId;
    return out;
  }, [applied, page, pageSize]);

  const vouchersQuery = usePaymentVouchers(queryParams);

  const reasonMap = React.useMemo(
    () => new Map((catalogQuery.data?.voucherReasons ?? []).map((r) => [r.id, r.name])),
    [catalogQuery.data?.voucherReasons],
  );
  const methodMap = React.useMemo(
    () => new Map((catalogQuery.data?.paymentMethods ?? []).map((m) => [m.id, m.name])),
    [catalogQuery.data?.paymentMethods],
  );

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      (draft.createdFrom && draft.createdTo && draft.createdFrom > draft.createdTo) ||
      (draft.accountingFrom && draft.accountingTo && draft.accountingFrom > draft.accountingTo)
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
    setDraft(EMPTY_VOUCHER_FILTERS);
    setApplied(EMPTY_VOUCHER_FILTERS);
    setPage(1);
  };

  const columns = React.useMemo<readonly DataTableColumn<PaymentVoucher>[]>(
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
        id: 'accountingDate',
        header: t('colAccountingDate'),
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap">
            {formatDisplayDate(row.accountingDate)}
          </span>
        ),
      },
      {
        id: 'receiver',
        header: t('colReceiver'),
        cell: (row) => (
          <div className="max-w-[200px] text-xs">
            <div className="truncate font-semibold">{row.receiver}</div>
            {row.address ? (
              <div className="truncate text-[11px] text-[var(--color-text-muted)]">
                {row.address}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: 'reason',
        header: t('colReason'),
        cell: (row) => (
          <div className="max-w-[210px] text-xs">
            <div className="font-medium">{reasonMap.get(row.reasonId) ?? '—'}</div>
            {row.note ? (
              <div className="truncate text-[11px] text-[var(--color-text-muted)]">
                {row.note}
              </div>
            ) : null}
          </div>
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
          <span className="font-[var(--font-mono)] font-bold whitespace-nowrap tabular-nums">
            {formatVnd(row.amount)} ₫
          </span>
        ),
      },
      {
        id: 'status',
        header: tCommon('status'),
        cell: (row) => {
          if (row.deletedAt) {
            return <Badge variant="danger" size="sm">{t('statusDeleted')}</Badge>;
          }
          if (row.cancelledAt) {
            return <Badge variant="warning" size="sm">{t('statusCancelled')}</Badge>;
          }
          return <Badge variant="success" size="sm">{t('statusActive')}</Badge>;
        },
      },
      {
        id: 'actors',
        header: `${tCommon('creator')} / ${tCommon('deleter')}`,
        cell: (row) => (
          <div className="text-xs">
            <div>
              {row.createdByName ?? '—'} ·{' '}
              <span className="text-[11px] text-[var(--color-text-muted)]">
                {formatDisplayDateTime(row.createdAt)}
              </span>
            </div>
            {row.deletedAt || row.cancelledAt ? (
              <div className="text-[11px] text-[var(--color-danger-700)]">
                {row.deletedByName ?? row.cancelledByName ?? '—'} (
                {formatDisplayDateTime(row.deletedAt ?? row.cancelledAt)}) ·{' '}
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
        cell: (row) => {
          const isActive = !row.deletedAt && !row.cancelledAt;
          return (
            <div className="flex items-center justify-end gap-1 whitespace-nowrap">
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={() => setPrintTarget(row)}
                leftIcon={<Printer className="h-3 w-3" aria-hidden="true" />}
                data-testid={`voucher-print-${row.code}`}
              >
                {tCommon('print')}
              </Button>
              {isActive ? (
                <>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => {
                      setEditingTarget(row);
                      setFormOpen(true);
                    }}
                    leftIcon={<Pencil className="h-3 w-3" aria-hidden="true" />}
                    data-testid={`voucher-edit-${row.code}`}
                  >
                    {t('editBtn')}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    className="text-[var(--color-warning-700)]"
                    onClick={() => {
                      setRemoveError(null);
                      setRemoveTarget({ voucher: row, mode: 'cancel' });
                    }}
                    leftIcon={<Ban className="h-3 w-3" aria-hidden="true" />}
                    data-testid={`voucher-cancel-${row.code}`}
                  >
                    {t('cancelBtn')}
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    className="text-[var(--color-danger-600)]"
                    onClick={() => {
                      setRemoveError(null);
                      setRemoveTarget({ voucher: row, mode: 'delete' });
                    }}
                    leftIcon={<Trash2 className="h-3 w-3" aria-hidden="true" />}
                    data-testid={`voucher-delete-${row.code}`}
                  >
                    {t('deleteBtn')}
                  </Button>
                </>
              ) : null}
            </div>
          );
        },
      },
    ],
    [methodMap, reasonMap, t, tCommon],
  );

  const items = vouchersQuery.data?.items ?? [];
  const total = vouchersQuery.data?.total ?? 0;

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tRoot('home'), href: '/frontdesk' },
          { label: tNav('vouchers') },
        ]}
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="brand" data-testid="vouchers-total-badge">
              {t('totalCountBadge', { count: total })}
            </Badge>
            {catalogQuery.data ? (
              <Badge variant="default" data-testid="vouchers-reasons-count-badge">
                {t('reasonsCatalogBadge', { count: catalogQuery.data.voucherReasons.length })}
              </Badge>
            ) : null}
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={!catalogQuery.data}
              onClick={() => {
                setEditingTarget(null);
                setFormOpen(true);
              }}
              leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="vouchers-create-btn"
            >
              {t('createBtn')}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void vouchersQuery.refetch()}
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
                <FormField label={t('filterCodeLabel')} htmlFor="v-f-code">
                  <Input
                    id="v-f-code"
                    data-testid="vouchers-filter-code"
                    value={draft.code}
                    onChange={(e) => setDraft((p) => ({ ...p, code: e.target.value }))}
                    placeholder="002660, PC..."
                  />
                </FormField>

                <FormField label={t('reasonLabel')} htmlFor="v-f-reason">
                  <Select
                    id="v-f-reason"
                    value={draft.reasonId}
                    onValueChange={(v) => setDraft((p) => ({ ...p, reasonId: v ?? 'ALL' }))}
                    options={[
                      { value: 'ALL', label: t('allReasonsOption') },
                      ...(catalogQuery.data?.voucherReasons ?? []).map((r) => ({
                        value: r.id,
                        label: r.name,
                      })),
                    ]}
                  />
                </FormField>

                <FormField label={t('filterDeletedLabel')} htmlFor="v-f-deleted">
                  <Select
                    id="v-f-deleted"
                    value={draft.deleted}
                    onValueChange={(v) =>
                      setDraft((p) => ({ ...p, deleted: (v as 'true' | 'false') ?? 'false' }))
                    }
                    options={[
                      { value: 'false', label: t('deletedFalseOption') },
                      { value: 'true', label: t('deletedTrueOption') },
                    ]}
                  />
                </FormField>

                <FormField label={t('filterAccountingFromLabel')} htmlFor="v-f-acc-from">
                  <DatePicker
                    id="v-f-acc-from"
                    value={draft.accountingFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, accountingFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterAccountingToLabel')} htmlFor="v-f-acc-to">
                  <DatePicker
                    id="v-f-acc-to"
                    value={draft.accountingTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, accountingTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterCreatedFromLabel')} htmlFor="v-f-cr-from">
                  <DatePicker
                    id="v-f-cr-from"
                    value={draft.createdFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, createdFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <FormField label={t('filterCreatedToLabel')} htmlFor="v-f-cr-to">
                  <DatePicker
                    id="v-f-cr-to"
                    value={draft.createdTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, createdTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>

                <div className="flex items-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleResetFilters}
                    data-testid="vouchers-reset-filter"
                  >
                    {tCommon('resetFilter')}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={vouchersQuery.isFetching}
                    leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="vouchers-apply-filter"
                  >
                    {tCommon('filter')}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {vouchersQuery.isError ? (
          <div
            role="alert"
            className="rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3 text-xs text-[var(--color-danger-700)]"
          >
            {isApiClientError(vouchersQuery.error)
              ? formatApiErrorMessage(vouchersQuery.error, tErrors, { context: 'finance', locale })
              : tErrors('UNKNOWN')}
          </div>
        ) : null}

        <DataTable
          dense
          stickyHeader
          loading={vouchersQuery.isLoading || catalogQuery.isLoading}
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
          <VoucherFormDialog
            open={formOpen}
            onOpenChange={(open) => {
              setFormOpen(open);
              if (!open) setEditingTarget(null);
            }}
            catalog={catalogQuery.data}
            editing={editingTarget}
          />

          <VoucherPrintDialog
            open={Boolean(printTarget)}
            onOpenChange={(open) => !open && setPrintTarget(null)}
            voucher={printTarget}
            catalog={catalogQuery.data}
          />
        </>
      ) : null}

      <FinanceCancelDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => !open && setRemoveTarget(null)}
        title={
          removeTarget?.mode === 'delete'
            ? t('deleteTitle', { code: removeTarget.voucher.code })
            : t('cancelTitle', { code: removeTarget?.voucher.code ?? '' })
        }
        description={
          removeTarget?.mode === 'delete' ? t('deleteDesc') : t('cancelDesc')
        }
        confirmLabel={removeTarget?.mode === 'delete' ? t('confirmDeleteBtn') : t('confirmCancelBtn')}
        loading={deleteVoucher.isPending || cancelVoucher.isPending}
        errorMessage={removeError}
        testId="voucher-remove-dialog"
        onConfirm={async (reason) => {
          if (!removeTarget) return;
          setRemoveError(null);
          try {
            if (removeTarget.mode === 'delete') {
              const updated = await deleteVoucher.mutateAsync({
                id: removeTarget.voucher.id,
                input: { reason },
              });
              toast({ title: t('deleteSuccess', { code: updated.code }), variant: 'success' });
            } else {
              const updated = await cancelVoucher.mutateAsync({
                id: removeTarget.voucher.id,
                input: { reason },
              });
              toast({ title: t('cancelSuccess', { code: updated.code }), variant: 'success' });
            }
            setRemoveTarget(null);
          } catch (err) {
            setRemoveError(formatApiErrorMessage(err, tErrors, { context: 'finance', locale }));
          }
        }}
      />
    </div>
  );
}
