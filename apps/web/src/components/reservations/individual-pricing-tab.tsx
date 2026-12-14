'use client';

import * as React from 'react';
import {
  Controller,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormSetValue,
  useWatch,
} from 'react-hook-form';
import { useTranslations } from 'next-intl';
import type { CatalogResponse } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  MoneyInput,
  NumberInput,
  Select,
  type SelectOption,
  Spinner,
  Switch,
  formatDisplayDate,
  formatVnd,
} from '@tpn/ui';
import { AlertCircle, Banknote, ReceiptText, RefreshCw } from 'lucide-react';
import type { PriceQuoteData } from '@/lib/api';
import {
  type IndividualReservationFormValues,
  type ReservationPricingSummary,
} from './individual-reservation-schema';

export interface IndividualPricingTabProps {
  control: Control<IndividualReservationFormValues>;
  register: UseFormRegister<IndividualReservationFormValues>;
  errors: FieldErrors<IndividualReservationFormValues>;
  setValue: UseFormSetValue<IndividualReservationFormValues>;
  catalog: CatalogResponse;
  isFoc: boolean;
  quoteData: PriceQuoteData | undefined;
  quoteLoading: boolean;
  quoteError: string | null;
  onRetryQuote: () => void;
  summary: ReservationPricingSummary;
}

export function IndividualPricingTab({
  control,
  register,
  errors,
  setValue,
  catalog,
  isFoc,
  quoteData,
  quoteLoading,
  quoteError,
  onRetryQuote,
  summary,
}: IndividualPricingTabProps) {
  const t = useTranslations('reservations.individual.pricing');
  const tCommon = useTranslations('common');

  const currency = useWatch({ control, name: 'currency' });
  const exchangeRate = useWatch({ control, name: 'exchangeRate' });
  const roomClassId = useWatch({ control, name: 'roomClassId' });
  const fixedPrice = useWatch({ control, name: 'fixedPrice' });
  const discountPercent = useWatch({ control, name: 'discountPercent' });

  const selectedRoomClass = React.useMemo(
    () => catalog.roomClasses.find((rc) => rc.id === roomClassId) ?? null,
    [catalog.roomClasses, roomClassId],
  );

  const paymentMethodOptions = React.useMemo<SelectOption[]>(
    () =>
      catalog.paymentMethods.map((pm) => ({
        value: pm.id,
        label: pm.name,
        description: pm.isDebt ? t('debtMethodHint') : undefined,
      })),
    [catalog.paymentMethods, t],
  );

  const currencyOptions = React.useMemo<SelectOption<'VND' | 'USD'>[]>(
    () =>
      catalog.currencies.map((c) => ({
        value: c.code,
        label: c.code === 'VND' ? 'VNĐ (VND)' : `USD (${formatVnd(c.rateToVnd)} ₫)`,
      })),
    [catalog.currencies],
  );

  const priceTypeOptions = React.useMemo<SelectOption[]>(
    () =>
      catalog.priceTypes.map((pt) => ({
        value: pt.id,
        label: pt.name,
        description: pt.isFoc ? t('focOptionHint') : undefined,
      })),
    [catalog.priceTypes, t],
  );

  const handleCurrencyChange = (nextCurrency: 'VND' | 'USD' | null) => {
    const code = nextCurrency ?? 'VND';
    setValue('currency', code, { shouldDirty: true, shouldValidate: true });
    const match = catalog.currencies.find((c) => c.code === code);
    if (match) {
      setValue('exchangeRate', match.rateToVnd, { shouldDirty: true, shouldValidate: true });
    }
  };

  const handlePriceTypeChange = (nextId: string | null) => {
    const id = nextId ?? '';
    setValue('priceTypeId', id, { shouldDirty: true, shouldValidate: true });
    const nextPt = catalog.priceTypes.find((pt) => pt.id === id);
    if (nextPt?.isFoc) {
      setValue('fixedPrice', false, { shouldDirty: true, shouldValidate: true });
      setValue('priceVnd', null, { shouldDirty: true, shouldValidate: true });
      setValue('priceUsd', '', { shouldDirty: true, shouldValidate: true });
    }
  };

  const handleFixedPriceToggle = (checked: boolean) => {
    setValue('fixedPrice', checked, { shouldDirty: true, shouldValidate: true });
    if (checked) {
      if (selectedRoomClass) {
        setValue('priceVnd', selectedRoomClass.rackRateVnd, {
          shouldDirty: true,
          shouldValidate: true,
        });
        setValue('priceUsd', selectedRoomClass.rackRateUsd, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    } else {
      setValue('priceVnd', null, { shouldDirty: true, shouldValidate: true });
      setValue('priceUsd', '', { shouldDirty: true, shouldValidate: true });
    }
  };

  return (
    <div className="space-y-4">
      {/* Payment & Rate Controls */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
            <Banknote className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('sectionTitle')}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FormField
              label={t('paymentMethodLabel')}
              htmlFor="res-payment-method"
              required
              error={errors.paymentMethodId?.message}
            >
              <Controller
                control={control}
                name="paymentMethodId"
                render={({ field }) => (
                  <Select
                    id="res-payment-method"
                    options={paymentMethodOptions}
                    value={field.value || null}
                    onValueChange={(next) => field.onChange(next ?? '')}
                    placeholder={t('selectPlaceholder')}
                    error={Boolean(errors.paymentMethodId)}
                  />
                )}
              />
            </FormField>

            <FormField
              label={t('currencyLabel')}
              htmlFor="res-currency"
              error={errors.currency?.message}
            >
              <Select
                id="res-currency"
                options={currencyOptions}
                value={currency}
                onValueChange={handleCurrencyChange}
              />
            </FormField>

            <FormField
              label={t('exchangeRateLabel')}
              htmlFor="res-exchange-rate"
              required
              error={errors.exchangeRate?.message}
            >
              <Controller
                control={control}
                name="exchangeRate"
                render={({ field }) => (
                  <MoneyInput
                    id="res-exchange-rate"
                    currency="VND"
                    min={1}
                    value={field.value}
                    onValueChange={(val) => field.onChange(val ?? 1)}
                    error={Boolean(errors.exchangeRate)}
                  />
                )}
              />
            </FormField>

            <FormField
              label={t('priceTypeLabel')}
              htmlFor="res-price-type"
              required
              error={errors.priceTypeId?.message}
            >
              <Controller
                control={control}
                name="priceTypeId"
                render={({ field }) => (
                  <Select
                    id="res-price-type"
                    options={priceTypeOptions}
                    value={field.value || null}
                    onValueChange={handlePriceTypeChange}
                    placeholder={t('selectPlaceholder')}
                    error={Boolean(errors.priceTypeId)}
                  />
                )}
              />
            </FormField>
          </div>

          {/* Rack rate & Fixed price override */}
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-[var(--text-sm)] font-medium text-[var(--color-text-secondary)]">
                  {t('rackRateLabel')}
                </div>
                <div className="font-[var(--font-mono)] text-[var(--text-md)] font-semibold text-[var(--color-text)] tabular-nums">
                  {selectedRoomClass
                    ? `${formatVnd(selectedRoomClass.rackRateVnd)} ₫ (${selectedRoomClass.rackRateUsd} USD)`
                    : '—'}
                </div>
              </div>

              {!isFoc ? (
                <Controller
                  control={control}
                  name="fixedPrice"
                  render={({ field }) => (
                    <Switch
                      id="res-fixed-price-switch"
                      data-testid="fixed-price-switch"
                      label={t('fixedPriceLabel')}
                      description={t('fixedPriceHint')}
                      checked={field.value}
                      onCheckedChange={handleFixedPriceToggle}
                    />
                  )}
                />
              ) : (
                <Badge variant="brand" data-testid="foc-active-badge">
                  {t('focActiveBadge')}
                </Badge>
              )}
            </div>

            {isFoc ? (
              <div
                data-testid="foc-notice"
                className="rounded-[var(--radius-sm)] border border-[var(--color-info-200)] bg-[var(--color-info-50)] px-3 py-2 text-[var(--text-sm)] text-[var(--color-info-700)]"
              >
                {t('focNotice')}
              </div>
            ) : fixedPrice ? (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <FormField
                  label={t('manualPriceVndLabel')}
                  htmlFor="res-manual-price-vnd"
                  required
                  error={errors.priceVnd?.message}
                >
                  <Controller
                    control={control}
                    name="priceVnd"
                    render={({ field }) => (
                      <MoneyInput
                        id="res-manual-price-vnd"
                        data-testid="manual-price-vnd-input"
                        currency="VND"
                        min={0}
                        value={field.value}
                        onValueChange={field.onChange}
                        error={Boolean(errors.priceVnd)}
                      />
                    )}
                  />
                </FormField>

                <FormField
                  label={t('manualPriceUsdLabel')}
                  htmlFor="res-manual-price-usd"
                  error={errors.priceUsd?.message}
                  hint={t('manualPriceUsdHint')}
                >
                  <Input
                    id="res-manual-price-usd"
                    placeholder="0.00"
                    className="font-[var(--font-mono)] tabular-nums text-right"
                    error={Boolean(errors.priceUsd)}
                    {...register('priceUsd')}
                  />
                </FormField>
              </div>
            ) : null}
          </div>

          {/* Discounts */}
          {!isFoc ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <FormField
                  label={t('discountPercentLabel')}
                  htmlFor="res-discount-percent"
                  error={errors.discountPercent?.message}
                >
                  <Controller
                    control={control}
                    name="discountPercent"
                    render={({ field }) => (
                      <NumberInput
                        id="res-discount-percent"
                        data-testid="discount-percent-input"
                        min={0}
                        max={100}
                        value={field.value}
                        onValueChange={(val) => field.onChange(val ?? 0)}
                        error={Boolean(errors.discountPercent)}
                      />
                    )}
                  />
                </FormField>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant={discountPercent === 0 ? 'primary' : 'outline'}
                    onClick={() =>
                      setValue('discountPercent', 0, { shouldDirty: true, shouldValidate: true })
                    }
                  >
                    0%
                  </Button>
                  {catalog.discountPresets.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      size="xs"
                      variant={discountPercent === preset.percent ? 'primary' : 'outline'}
                      onClick={() =>
                        setValue('discountPercent', preset.percent, {
                          shouldDirty: true,
                          shouldValidate: true,
                        })
                      }
                    >
                      {preset.percent}%
                    </Button>
                  ))}
                </div>
              </div>

              <FormField
                label={t('discountAmountLabel')}
                htmlFor="res-discount-amount"
                error={errors.discountAmountVnd?.message}
              >
                <Controller
                  control={control}
                  name="discountAmountVnd"
                  render={({ field }) => (
                    <MoneyInput
                      id="res-discount-amount"
                      data-testid="discount-amount-input"
                      currency="VND"
                      min={0}
                      value={field.value}
                      onValueChange={(val) => field.onChange(val ?? 0)}
                      error={Boolean(errors.discountAmountVnd)}
                    />
                  )}
                />
              </FormField>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Nightly Quote Breakdown */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
              <ReceiptText className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
              <span>{t('quoteTitle')}</span>
              {quoteData ? (
                <Badge variant="default">
                  {tCommon('nightCount', { count: quoteData.nights.length })}
                </Badge>
              ) : null}
            </CardTitle>
            {quoteLoading ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
                <Spinner size="xs" />
                <span>{t('quoteLoading')}</span>
              </span>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {quoteError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] text-[var(--color-danger-700)]"
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{quoteError}</span>
              </span>
              <Button
                type="button"
                size="xs"
                variant="outline"
                onClick={onRetryQuote}
                leftIcon={<RefreshCw className="h-3 w-3" />}
              >
                {tCommon('retry')}
              </Button>
            </div>
          ) : null}

          {quoteData && quoteData.nights.length > 0 ? (
            <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--color-border)]">
              <table className="w-full border-collapse text-left text-[var(--text-sm)]" data-testid="quote-nights-table">
                <thead className="bg-[var(--color-surface-muted)] text-[var(--color-text-secondary)]">
                  <tr>
                    <th className="px-3 py-2 font-semibold">{t('colStayDate')}</th>
                    <th className="px-3 py-2 font-semibold">{t('colSource')}</th>
                    <th className="px-3 py-2 text-right font-semibold">{t('colPriceVnd')}</th>
                    <th className="px-3 py-2 text-right font-semibold">{t('colPriceUsd')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {quoteData.nights.map((night) => (
                    <tr key={night.stayDate}>
                      <td className="px-3 py-1.5 font-[var(--font-mono)] tabular-nums">
                        {formatDisplayDate(night.stayDate)}
                      </td>
                      <td className="px-3 py-1.5">
                        {isFoc ? (
                          <Badge variant="brand">FOC</Badge>
                        ) : fixedPrice ? (
                          <Badge variant="warning">{t('sourceManual')}</Badge>
                        ) : (
                          <Badge variant="default">{t('sourceRack')}</Badge>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-right font-[var(--font-mono)] font-medium tabular-nums">
                        {formatVnd(night.priceVnd)} ₫
                      </td>
                      <td className="px-3 py-1.5 text-right font-[var(--font-mono)] text-[var(--color-text-muted)] tabular-nums">
                        {night.priceUsd}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : !quoteLoading ? (
            <p className="text-[var(--text-sm)] text-[var(--color-text-muted)]">{t('quoteEmpty')}</p>
          ) : null}

          {/* Totals summary grid inside Pricing tab */}
          <div className="grid grid-cols-2 gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-3 text-[var(--text-sm)] sm:grid-cols-5">
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">{t('subtotalLabel')}</div>
              <div className="font-[var(--font-mono)] font-semibold tabular-nums">
                {formatVnd(summary.subtotalVnd)} ₫
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">{t('discountTotalLabel')}</div>
              <div className="font-[var(--font-mono)] font-semibold text-[var(--color-warning-700)] tabular-nums">
                -{formatVnd(summary.totalDiscountVnd)} ₫
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">{t('netTotalLabel')}</div>
              <div
                className="font-[var(--font-mono)] font-bold text-[var(--color-text)] tabular-nums"
                data-testid="pricing-tab-total"
              >
                {formatVnd(summary.totalVnd)} ₫
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">{t('depositLabel')}</div>
              <div className="font-[var(--font-mono)] font-semibold tabular-nums">0 ₫</div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)]">{t('remainingLabel')}</div>
              <div className="font-[var(--font-mono)] font-bold text-[var(--color-brand-700)] tabular-nums">
                {formatVnd(summary.remainingVnd)} ₫
              </div>
            </div>
          </div>

          {currency === 'USD' && exchangeRate > 0 ? (
            <p className="text-xs text-[var(--color-text-muted)]">
              {t('usdEquivalentNote', {
                usd: (summary.totalVnd / exchangeRate).toFixed(2),
                rate: formatVnd(exchangeRate),
              })}
            </p>
          ) : null}
          <p className="text-xs text-[var(--color-text-muted)]">{t('depositHint')}</p>
        </CardContent>
      </Card>
    </div>
  );
}
