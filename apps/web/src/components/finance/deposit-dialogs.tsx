'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type {
  CatalogResponse,
  CurrencyCode,
  Deposit,
  Reservation,
} from '@tpn/contracts';
import {
  Badge,
  Button,
  DateTimePicker,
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
  Select,
  Textarea,
  formatVnd,
  toast,
} from '@tpn/ui';
import { AlertCircle } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  formatApiErrorMessage,
  useCreateDeposit,
  useRefundDeposit,
  useReservation,
  useReservationsSearch,
} from '@/lib/api';
import {
  convertUsdToVndBigInt,
  formatUsdCents,
  isValidUsdInput,
  normalizeUsd2,
  usdCentsBigInt,
} from './finance-helpers';

export interface CollectDepositDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  catalog: CatalogResponse;
  initialReservation?: Reservation | null;
  onCreated?: (deposit: Deposit) => void;
}

export function CollectDepositDialog({
  open,
  onOpenChange,
  catalog,
  initialReservation = null,
  onCreated,
}: CollectDepositDialogProps) {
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
        data-testid="collect-deposit-dialog"
      >
        {open ? (
          <CollectDepositDialogBody
            key={initialReservation?.id ?? 'search'}
            onOpenChange={onOpenChange}
            catalog={catalog}
            initialReservation={initialReservation}
            onCreated={onCreated}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function CollectDepositDialogBody({
  onOpenChange,
  catalog,
  initialReservation = null,
  onCreated,
  onBusyChange,
}: Omit<CollectDepositDialogProps, 'open'> & { onBusyChange: (busy: boolean) => void }) {
  const t = useTranslations('finance.deposits');
  const tCommon = useTranslations('finance.common');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const createDeposit = useCreateDeposit();
  const defaultUsdRate =
    catalog.currencies.find((c) => c.code === 'USD')?.rateToVnd ?? 25_000;
  const nonDebtMethod =
    catalog.paymentMethods.find((m) => !m.isDebt)?.id ??
    catalog.paymentMethods[0]?.id ??
    '';

  const [resSearchText, setResSearchText] = React.useState('');
  const [selectedReservationId, setSelectedReservationId] = React.useState<string>(
    () => initialReservation?.id ?? '',
  );
  const [reservationRoomId, setReservationRoomId] = React.useState<string>('__ALL__');
  const [paymentMethodId, setPaymentMethodId] = React.useState<string>(() =>
    initialReservation?.paymentMethodId &&
    catalog.paymentMethods.some((m) => m.id === initialReservation.paymentMethodId)
      ? initialReservation.paymentMethodId
      : nonDebtMethod,
  );
  const [currencyCode, setCurrencyCode] = React.useState<CurrencyCode>('VND');
  const [amountVnd, setAmountVnd] = React.useState<number | null>(null);
  const [amountUsd, setAmountUsd] = React.useState<string>('0.00');
  const [exchangeRate, setExchangeRate] = React.useState<number | null>(() =>
    initialReservation &&
    initialReservation.currency === 'USD' &&
    initialReservation.exchangeRate > 1
      ? initialReservation.exchangeRate
      : defaultUsdRate,
  );
  const [receivedAt, setReceivedAt] = React.useState<string | null>(null);
  const [note, setNote] = React.useState<string>('');
  const [formError, setFormError] = React.useState<string | null>(null);

  const searchQuery = useReservationsSearch(
    {
      code: resSearchText.trim() || undefined,
      page: 1,
      pageSize: 20,
    },
    { enabled: !initialReservation },
  );

  const selectedReservationQuery = useReservation(selectedReservationId, {
    enabled: !initialReservation && Boolean(selectedReservationId),
  });

  const activeReservation = initialReservation ?? selectedReservationQuery.data ?? null;

  const reservationOptions = React.useMemo(() => {
    const seen = new Map<string, string>();
    for (const item of searchQuery.data?.items ?? []) {
      if (item.status === 'CANCELLED' || item.status === 'NO_SHOW') continue;
      if (!seen.has(item.reservationId)) {
        const label = [
          item.code,
          item.guestName ?? item.bookerName ?? item.groupCode ?? '',
          item.roomNumber ? `P.${item.roomNumber}` : item.roomClassCode,
        ]
          .filter(Boolean)
          .join(' · ');
        seen.set(item.reservationId, label);
      }
    }
    return Array.from(seen.entries()).map(([value, label]) => ({ value, label }));
  }, [searchQuery.data?.items]);

  const activeRooms = React.useMemo(
    () =>
      (activeReservation?.rooms ?? []).filter(
        (r) => r.status !== 'CANCELLED' && r.status !== 'NO_SHOW',
      ),
    [activeReservation],
  );

  const convertedPreviewVnd = React.useMemo(() => {
    if (currencyCode === 'VND') return amountVnd ?? 0;
    if (!isValidUsdInput(amountUsd)) return 0;
    return Number(convertUsdToVndBigInt(amountUsd, exchangeRate ?? 0));
  }, [amountUsd, amountVnd, currencyCode, exchangeRate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetResId = activeReservation?.id ?? selectedReservationId;
    if (!targetResId) {
      setFormError(t('reservationRequired'));
      return;
    }
    if (!paymentMethodId) {
      setFormError(t('methodRequired'));
      return;
    }
    if (currencyCode === 'VND') {
      if (amountVnd === null || !Number.isInteger(amountVnd) || amountVnd <= 0) {
        setFormError(t('invalidVndAmount'));
        return;
      }
    } else {
      const trimmedUsd = amountUsd.trim();
      if (!isValidUsdInput(trimmedUsd) || usdCentsBigInt(trimmedUsd) <= BigInt(0)) {
        setFormError(t('invalidUsdAmount'));
        return;
      }
      if (exchangeRate === null || !Number.isInteger(exchangeRate) || exchangeRate <= 0) {
        setFormError(t('invalidExchangeRate'));
        return;
      }
    }

    setFormError(null);
    onBusyChange(true);
    try {
      const created = await createDeposit.mutateAsync({
        reservationId: targetResId,
        reservationRoomId: reservationRoomId !== '__ALL__' ? reservationRoomId : undefined,
        paymentMethodId,
        currencyCode,
        amount: currencyCode === 'VND' ? amountVnd! : 0,
        amountUsd: currencyCode === 'USD' ? normalizeUsd2(amountUsd) : '0.00',
        exchangeRate: currencyCode === 'USD' ? exchangeRate! : 1,
        receivedAt: receivedAt || undefined,
        note: note.trim() || undefined,
      });
      toast({
        title: t('collectSuccess', { code: created.code }),
        variant: 'success',
      });
      onCreated?.(created);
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
            <DialogTitle>{t('collectTitle')}</DialogTitle>
            <DialogDescription>{t('collectDesc')}</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {formError ? (
              <div
                role="alert"
                data-testid="collect-deposit-error"
                className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-xs font-medium text-[var(--color-danger-700)]"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            ) : null}

            {initialReservation ? (
              <div className="rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 py-2 text-xs">
                <span className="text-[var(--color-text-muted)]">{tCommon('reservation')}: </span>
                <strong className="font-[var(--font-mono)]">{initialReservation.code}</strong>
                {initialReservation.groupName ? (
                  <span className="ml-1.5 font-medium">· {initialReservation.groupName}</span>
                ) : initialReservation.bookerName ? (
                  <span className="ml-1.5">· {initialReservation.bookerName}</span>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2">
                <FormField label={t('searchReservationLabel')} htmlFor="dep-res-search">
                  <Input
                    id="dep-res-search"
                    data-testid="collect-deposit-res-search"
                    value={resSearchText}
                    onChange={(e) => setResSearchText(e.target.value)}
                    placeholder={t('searchReservationPlaceholder')}
                  />
                </FormField>
                <FormField
                  label={t('selectReservationLabel')}
                  required
                  htmlFor="dep-res-select"
                >
                  <Select
                    id="dep-res-select"
                    value={selectedReservationId || null}
                    onValueChange={(v) => {
                      setSelectedReservationId(v ?? '');
                      setReservationRoomId('__ALL__');
                    }}
                    placeholder={t('selectReservationPlaceholder')}
                    options={reservationOptions}
                  />
                </FormField>
              </div>
            )}

            {activeRooms.length > 0 ? (
              <FormField label={t('roomScopeLabel')} htmlFor="dep-room-scope">
                <Select
                  id="dep-room-scope"
                  value={reservationRoomId}
                  onValueChange={(v) => setReservationRoomId(v ?? '__ALL__')}
                  options={[
                    { value: '__ALL__', label: t('roomScopeWholeBooking') },
                    ...activeRooms.map((rm, idx) => ({
                      value: rm.id,
                      label: `#${idx + 1} · ${rm.roomNumber ? `${tCommon('room')} ${rm.roomNumber}` : rm.roomClassCode} (${formatVnd(rm.remainingVnd)} ₫)`,
                    })),
                  ]}
                />
              </FormField>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={tCommon('paymentMethod')} required htmlFor="dep-method">
                <Select
                  id="dep-method"
                  value={paymentMethodId || null}
                  onValueChange={(v) => setPaymentMethodId(v ?? '')}
                  options={catalog.paymentMethods.map((m) => ({
                    value: m.id,
                    label: m.name,
                  }))}
                />
              </FormField>

              <FormField label={tCommon('currency')} required htmlFor="dep-currency">
                <Select
                  id="dep-currency"
                  value={currencyCode}
                  onValueChange={(v) => setCurrencyCode((v as CurrencyCode) ?? 'VND')}
                  options={[
                    { value: 'VND', label: 'VND (₫)' },
                    { value: 'USD', label: 'USD ($)' },
                  ]}
                />
              </FormField>
            </div>

            {currencyCode === 'VND' ? (
              <FormField label={tCommon('amountVnd')} required htmlFor="dep-amount-vnd">
                <MoneyInput
                  id="dep-amount-vnd"
                  data-testid="collect-deposit-amount-vnd"
                  currency="VND"
                  min={1}
                  value={amountVnd}
                  onValueChange={setAmountVnd}
                />
              </FormField>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label={tCommon('amountUsd')} required htmlFor="dep-amount-usd">
                  <Input
                    id="dep-amount-usd"
                    data-testid="collect-deposit-amount-usd"
                    value={amountUsd}
                    onChange={(e) => setAmountUsd(e.target.value)}
                    className="text-right font-[var(--font-mono)] tabular-nums"
                  />
                </FormField>
                <FormField label={tCommon('exchangeRate')} required htmlFor="dep-rate">
                  <MoneyInput
                    id="dep-rate"
                    data-testid="collect-deposit-rate"
                    currency="VND"
                    min={1}
                    value={exchangeRate}
                    onValueChange={setExchangeRate}
                  />
                </FormField>
                <div className="sm:col-span-2 flex items-center justify-between rounded-[var(--radius-sm)] bg-[var(--color-surface-muted)] px-3 py-1.5 text-xs">
                  <span className="text-[var(--color-text-muted)]">{t('convertedVndLabel')}</span>
                  <Badge variant="brand" className="font-[var(--font-mono)]">
                    {formatVnd(convertedPreviewVnd)} ₫
                  </Badge>
                </div>
              </div>
            )}

            <FormField label={t('receivedAtLabel')} htmlFor="dep-received-at">
              <DateTimePicker
                id="dep-received-at"
                value={receivedAt}
                onValueChange={setReceivedAt}
                locale={locale}
              />
            </FormField>

            <FormField label={tCommon('note')} htmlFor="dep-note">
              <Textarea
                id="dep-note"
                data-testid="collect-deposit-note"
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
              disabled={createDeposit.isPending}
              onClick={() => onOpenChange(false)}
            >
              {tRoot('cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={createDeposit.isPending}
              data-testid="collect-deposit-submit"
            >
              {t('collectSubmit')}
            </Button>
      </DialogFooter>
    </form>
  );
}

export interface RefundDepositDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deposit: Deposit | null;
  onRefunded?: (deposit: Deposit) => void;
}

export function RefundDepositDialog({
  open,
  onOpenChange,
  deposit,
  onRefunded,
}: RefundDepositDialogProps) {
  const tRoot = useTranslations('common');
  const [busy, setBusy] = React.useState(false);

  return (
    <Dialog
      open={open && Boolean(deposit)}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent
        size="sm"
        closeLabel={tRoot('close')}
        data-testid="refund-deposit-dialog"
      >
        {open && deposit ? (
          <RefundDepositDialogBody
            key={deposit.id}
            onOpenChange={onOpenChange}
            deposit={deposit}
            onRefunded={onRefunded}
            onBusyChange={setBusy}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function RefundDepositDialogBody({
  onOpenChange,
  deposit,
  onRefunded,
  onBusyChange,
}: {
  onOpenChange: (open: boolean) => void;
  deposit: Deposit;
  onRefunded?: (deposit: Deposit) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations('finance.deposits');
  const tRoot = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const refundDeposit = useRefundDeposit();
  const remainingNativeUsdCents = React.useMemo(() => {
    if (deposit.currencyCode !== 'USD') return BigInt(0);
    return usdCentsBigInt(deposit.amountUsd) - usdCentsBigInt(deposit.refundAmountUsd);
  }, [deposit]);

  const [amountVnd, setAmountVnd] = React.useState<number | null>(() =>
    deposit.currencyCode === 'VND' ? deposit.availableVnd : 0,
  );
  const [amountUsd, setAmountUsd] = React.useState<string>(() =>
    deposit.currencyCode === 'USD' ? formatUsdCents(remainingNativeUsdCents) : '0.00',
  );
  const [refundedAt, setRefundedAt] = React.useState<string | null>(null);
  const [formError, setFormError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deposit) return;

    if (deposit.currencyCode === 'VND') {
      if (amountVnd === null || !Number.isInteger(amountVnd) || amountVnd <= 0) {
        setFormError(t('invalidVndAmount'));
        return;
      }
      if (amountVnd > deposit.availableVnd) {
        setFormError(t('refundExceedsAvailable'));
        return;
      }
    } else {
      if (!isValidUsdInput(amountUsd) || usdCentsBigInt(amountUsd) <= BigInt(0)) {
        setFormError(t('invalidUsdAmount'));
        return;
      }
      if (usdCentsBigInt(amountUsd) > remainingNativeUsdCents) {
        setFormError(t('refundExceedsAvailable'));
        return;
      }
    }

    setFormError(null);
    onBusyChange(true);
    try {
      const updated = await refundDeposit.mutateAsync({
        id: deposit.id,
        input: {
          amount: deposit.currencyCode === 'VND' ? amountVnd! : 0,
          amountUsd: deposit.currencyCode === 'USD' ? normalizeUsd2(amountUsd) : '0.00',
          refundedAt: refundedAt || undefined,
        },
      });
      toast({
        title: t('refundSuccess', { code: updated.code }),
        variant: 'success',
      });
      onRefunded?.(updated);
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
        <DialogTitle>{t('refundTitle', { code: deposit.code })}</DialogTitle>
        <DialogDescription>{t('refundDesc')}</DialogDescription>
      </DialogHeader>
      <DialogBody className="space-y-3">
              {formError ? (
                <div
                  role="alert"
                  data-testid="refund-deposit-error"
                  className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-xs font-medium text-[var(--color-danger-700)]"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{formError}</span>
                </div>
              ) : null}

              <div className="space-y-1 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--color-text-muted)]">{t('collectedLabel')}</span>
                  <span className="font-[var(--font-mono)] font-semibold">
                    {deposit.currencyCode === 'USD'
                      ? `$${deposit.amountUsd} (${formatVnd(deposit.amountVnd)} ₫)`
                      : `${formatVnd(deposit.amountVnd)} ₫`}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[var(--color-text-muted)]">{t('availableLabel')}</span>
                  <span className="font-[var(--font-mono)] font-bold text-[var(--color-brand-700)]">
                    {formatVnd(deposit.availableVnd)} ₫
                    {deposit.currencyCode === 'USD'
                      ? ` ($${formatUsdCents(remainingNativeUsdCents)})`
                      : ''}
                  </span>
                </div>
              </div>

              {deposit.currencyCode === 'VND' ? (
                <FormField label={t('refundAmountVndLabel')} required htmlFor="ref-vnd">
                  <div className="flex items-center gap-2">
                    <MoneyInput
                      id="ref-vnd"
                      data-testid="refund-deposit-amount-vnd"
                      currency="VND"
                      min={1}
                      max={deposit.availableVnd}
                      value={amountVnd}
                      onValueChange={setAmountVnd}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAmountVnd(deposit.availableVnd)}
                    >
                      {t('refundMaxBtn')}
                    </Button>
                  </div>
                </FormField>
              ) : (
                <FormField label={t('refundAmountUsdLabel')} required htmlFor="ref-usd">
                  <div className="flex items-center gap-2">
                    <Input
                      id="ref-usd"
                      data-testid="refund-deposit-amount-usd"
                      value={amountUsd}
                      onChange={(e) => setAmountUsd(e.target.value)}
                      className="text-right font-[var(--font-mono)] tabular-nums"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setAmountUsd(formatUsdCents(remainingNativeUsdCents))}
                    >
                      {t('refundMaxBtn')}
                    </Button>
                  </div>
                </FormField>
              )}

              <FormField label={t('refundedAtLabel')} htmlFor="ref-date">
                <DateTimePicker
                  id="ref-date"
                  value={refundedAt}
                  onValueChange={setRefundedAt}
                  locale={locale}
                />
              </FormField>
            </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={refundDeposit.isPending}
              onClick={() => onOpenChange(false)}
            >
              {tRoot('cancel')}
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={refundDeposit.isPending}
              data-testid="refund-deposit-submit"
            >
              {t('refundSubmit')}
            </Button>
          </DialogFooter>
        </form>
  );
}
