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
import type { CatalogResponse, Company } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DatePicker,
  FormField,
  Input,
  MoneyInput,
  Select,
  type SelectOption,
  Textarea,
  formatVnd,
} from '@tpn/ui';
import { Banknote, Building2, Plus, UserPlus, Users } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import type { GroupReservationFormValues } from './group-reservation-schema';
import { computeStayNights, isDayUseStay } from './individual-reservation-schema';

export interface GroupInfoTabProps {
  control: Control<GroupReservationFormValues>;
  register: UseFormRegister<GroupReservationFormValues>;
  errors: FieldErrors<GroupReservationFormValues>;
  setValue: UseFormSetValue<GroupReservationFormValues>;
  catalog: CatalogResponse;
  onOpenQuickCompany: () => void;
  onOpenQuickContact: (company: Company) => void;
}

export function GroupInfoTab({
  control,
  register,
  errors,
  setValue,
  catalog,
  onOpenQuickCompany,
  onOpenQuickContact,
}: GroupInfoTabProps) {
  const t = useTranslations('reservations.group');
  const tInd = useTranslations('reservations.individual');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const arrivalDate = useWatch({ control, name: 'arrivalDate' });
  const departureDate = useWatch({ control, name: 'departureDate' });
  const companyId = useWatch({ control, name: 'companyId' });
  const currency = useWatch({ control, name: 'currency' });
  const bookerName = useWatch({ control, name: 'bookerName' });
  const bookerPhone = useWatch({ control, name: 'bookerPhone' });
  const bookerEmail = useWatch({ control, name: 'bookerEmail' });

  const nights = computeStayNights(arrivalDate, departureDate);
  const dayUse = isDayUseStay(arrivalDate, departureDate);

  const selectedCompany = React.useMemo(
    () => catalog.companies.find((c) => c.id === companyId) ?? null,
    [catalog.companies, companyId],
  );

  const companyOptions = React.useMemo<SelectOption[]>(
    () =>
      catalog.companies.map((c) => ({
        value: c.id,
        label: c.name,
        description: c.isOta ? 'OTA' : c.taxCode ?? undefined,
        keywords: `${c.code} ${c.name}`,
      })),
    [catalog.companies],
  );

  const contactOptions = React.useMemo<SelectOption[]>(
    () =>
      (selectedCompany?.contacts ?? []).map((ct) => ({
        value: ct.id,
        label: ct.name,
        description: [ct.phone, ct.email].filter(Boolean).join(' · ') || undefined,
      })),
    [selectedCompany],
  );

  const paymentMethodOptions = React.useMemo<SelectOption[]>(
    () =>
      catalog.paymentMethods.map((pm) => ({
        value: pm.id,
        label: pm.name,
        description: pm.isDebt ? tInd('pricing.debtMethodHint') : undefined,
      })),
    [catalog.paymentMethods, tInd],
  );

  const currencyOptions = React.useMemo<SelectOption<'VND' | 'USD'>[]>(
    () =>
      catalog.currencies.map((c) => ({
        value: c.code,
        label: c.code === 'VND' ? 'VNĐ (VND)' : `USD (${formatVnd(c.rateToVnd)} ₫)`,
      })),
    [catalog.currencies],
  );

  const marketOptions = React.useMemo<SelectOption[]>(
    () => catalog.markets.map((m) => ({ value: m.id, label: m.name })),
    [catalog.markets],
  );

  const customerTypeOptions = React.useMemo<SelectOption[]>(
    () => catalog.customerTypes.map((ct) => ({ value: ct.id, label: ct.name })),
    [catalog.customerTypes],
  );

  const provinceOptions = React.useMemo<SelectOption[]>(
    () => catalog.provinces.map((p) => ({ value: p.id, label: p.name })),
    [catalog.provinces],
  );

  const salePlaceOptions = React.useMemo<SelectOption[]>(
    () => catalog.salePlaces.map((sp) => ({ value: sp.id, label: sp.name })),
    [catalog.salePlaces],
  );

  const handleCurrencyChange = (nextCurrency: 'VND' | 'USD' | null) => {
    const code = nextCurrency ?? 'VND';
    setValue('currency', code, { shouldDirty: true, shouldValidate: true });
    const match = catalog.currencies.find((c) => c.code === code);
    if (match) {
      setValue('exchangeRate', match.rateToVnd, { shouldDirty: true, shouldValidate: true });
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
              <Users className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
              <span>{t('info.groupSectionTitle')}</span>
            </CardTitle>
            <div data-testid="group-stay-nights-badge">
              {nights > 0 ? (
                <Badge variant={dayUse ? 'warning' : 'brand'}>
                  {dayUse ? tCommon('dayUse') : tCommon('nightCount', { count: nights })}
                </Badge>
              ) : (
                <Badge variant="danger">{t('info.invalidStayBadge')}</Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <FormField
              label={t('info.groupNameLabel')}
              htmlFor="grp-name"
              required
              error={errors.groupName?.message}
              className="md:col-span-2"
            >
              <Input
                id="grp-name"
                data-testid="group-name-input"
                placeholder={t('info.groupNamePlaceholder')}
                error={Boolean(errors.groupName)}
                {...register('groupName')}
              />
            </FormField>

            <FormField
              label={t('info.groupCodeLabel')}
              htmlFor="grp-code"
              error={errors.groupCode?.message}
            >
              <Input
                id="grp-code"
                data-testid="group-code-input"
                placeholder={t('info.groupCodePlaceholder')}
                {...register('groupCode')}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
              <FormField
                label={t('info.arrivalDateLabel')}
                htmlFor="grp-arrival-date"
                required
                error={errors.arrivalDate?.message}
              >
                <Controller
                  control={control}
                  name="arrivalDate"
                  render={({ field }) => (
                    <DatePicker
                      id="grp-arrival-date"
                      value={field.value}
                      onValueChange={(iso) => field.onChange(iso)}
                      locale={locale}
                      clearable={false}
                      error={Boolean(errors.arrivalDate)}
                    />
                  )}
                />
              </FormField>

              <FormField
                label={t('info.arrivalTimeLabel')}
                htmlFor="grp-arrival-time"
                error={errors.arrivalTime?.message}
              >
                <Input
                  id="grp-arrival-time"
                  type="time"
                  error={Boolean(errors.arrivalTime)}
                  {...register('arrivalTime')}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
              <FormField
                label={t('info.departureDateLabel')}
                htmlFor="grp-departure-date"
                required
                error={errors.departureDate?.message}
              >
                <Controller
                  control={control}
                  name="departureDate"
                  render={({ field }) => (
                    <DatePicker
                      id="grp-departure-date"
                      value={field.value}
                      minDate={arrivalDate ?? undefined}
                      onValueChange={(iso) => field.onChange(iso)}
                      locale={locale}
                      clearable={false}
                      error={Boolean(errors.departureDate)}
                    />
                  )}
                />
              </FormField>

              <FormField
                label={t('info.departureTimeLabel')}
                htmlFor="grp-departure-time"
                error={errors.departureTime?.message}
              >
                <Input
                  id="grp-departure-time"
                  type="time"
                  error={Boolean(errors.departureTime)}
                  {...register('departureTime')}
                />
              </FormField>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
            <Banknote className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('info.paymentSectionTitle')}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField
              label={t('info.paymentMethodLabel')}
              htmlFor="grp-payment-method"
              required
              error={errors.paymentMethodId?.message}
            >
              <Controller
                control={control}
                name="paymentMethodId"
                render={({ field }) => (
                  <Select
                    id="grp-payment-method"
                    options={paymentMethodOptions}
                    value={field.value || null}
                    onValueChange={(next) => field.onChange(next ?? '')}
                    placeholder={tInd('info.selectPlaceholder')}
                    error={Boolean(errors.paymentMethodId)}
                  />
                )}
              />
            </FormField>

            <FormField
              label={t('info.currencyLabel')}
              htmlFor="grp-currency"
              error={errors.currency?.message}
            >
              <Select
                id="grp-currency"
                options={currencyOptions}
                value={currency}
                onValueChange={handleCurrencyChange}
              />
            </FormField>

            <FormField
              label={t('info.exchangeRateLabel')}
              htmlFor="grp-exchange-rate"
              required
              error={errors.exchangeRate?.message}
            >
              <Controller
                control={control}
                name="exchangeRate"
                render={({ field }) => (
                  <MoneyInput
                    id="grp-exchange-rate"
                    currency="VND"
                    min={1}
                    value={field.value}
                    onValueChange={(val) => field.onChange(val ?? 1)}
                    error={Boolean(errors.exchangeRate)}
                  />
                )}
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
            <Building2 className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('info.sourceSectionTitle')}</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="flex items-end gap-1.5">
              <FormField
                label={tInd('info.companyLabel')}
                htmlFor="grp-company"
                error={errors.companyId?.message}
                className="min-w-0 flex-1"
              >
                <Controller
                  control={control}
                  name="companyId"
                  render={({ field }) => (
                    <Select
                      id="grp-company"
                      options={companyOptions}
                      value={field.value}
                      onValueChange={(next) => {
                        field.onChange(next);
                        setValue('contactId', null, { shouldDirty: true });
                      }}
                      placeholder={tInd('info.companyPlaceholder')}
                      searchPlaceholder={tInd('info.searchPlaceholder')}
                      searchable
                      clearable
                    />
                  )}
                />
              </FormField>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={onOpenQuickCompany}
                leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="open-quick-company"
              >
                <span className="hidden sm:inline">{tInd('info.addCompanyBtn')}</span>
              </Button>
            </div>

            <div className="flex items-end gap-1.5">
              <FormField
                label={tInd('info.contactLabel')}
                htmlFor="grp-contact"
                error={errors.contactId?.message}
                className="min-w-0 flex-1"
              >
                <Controller
                  control={control}
                  name="contactId"
                  render={({ field }) => (
                    <Select
                      id="grp-contact"
                      options={contactOptions}
                      value={field.value}
                      onValueChange={(next) => {
                        field.onChange(next);
                        if (next && selectedCompany) {
                          const ct = selectedCompany.contacts.find((c) => c.id === next);
                          if (ct) {
                            if (!bookerName.trim()) setValue('bookerName', ct.name);
                            if (!bookerPhone.trim() && ct.phone) setValue('bookerPhone', ct.phone);
                            if (!bookerEmail.trim() && ct.email) setValue('bookerEmail', ct.email);
                          }
                        }
                      }}
                      placeholder={
                        selectedCompany
                          ? tInd('info.contactPlaceholder')
                          : tInd('info.contactSelectCompanyFirst')
                      }
                      emptyMessage={tInd('info.contactEmpty')}
                      disabled={!selectedCompany}
                      clearable
                    />
                  )}
                />
              </FormField>
              <Button
                type="button"
                variant="outline"
                size="md"
                disabled={!selectedCompany}
                onClick={() => {
                  if (selectedCompany) onOpenQuickContact(selectedCompany);
                }}
                leftIcon={<UserPlus className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="open-quick-contact"
              >
                <span className="hidden sm:inline">{tInd('info.addContactBtn')}</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <FormField label={tInd('info.customerTypeLabel')} htmlFor="grp-customer-type">
              <Controller
                control={control}
                name="customerTypeId"
                render={({ field }) => (
                  <Select
                    id="grp-customer-type"
                    options={customerTypeOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={tInd('info.selectPlaceholder')}
                    clearable
                  />
                )}
              />
            </FormField>

            <FormField label={tInd('info.marketLabel')} htmlFor="grp-market">
              <Controller
                control={control}
                name="marketId"
                render={({ field }) => (
                  <Select
                    id="grp-market"
                    options={marketOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={tInd('info.selectPlaceholder')}
                    clearable
                  />
                )}
              />
            </FormField>

            <FormField label={tInd('info.salePlaceLabel')} htmlFor="grp-sale-place">
              <Controller
                control={control}
                name="salePlaceId"
                render={({ field }) => (
                  <Select
                    id="grp-sale-place"
                    options={salePlaceOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={tInd('info.selectPlaceholder')}
                    clearable
                  />
                )}
              />
            </FormField>

            <FormField label={tInd('info.provinceLabel')} htmlFor="grp-province">
              <Controller
                control={control}
                name="provinceId"
                render={({ field }) => (
                  <Select
                    id="grp-province"
                    options={provinceOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={tInd('info.selectPlaceholder')}
                    clearable
                  />
                )}
              />
            </FormField>

            <FormField label={tInd('info.otaRefLabel')} htmlFor="grp-ota-ref">
              <Input
                id="grp-ota-ref"
                placeholder={tInd('info.otaRefPlaceholder')}
                {...register('otaRef')}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 border-t border-[var(--color-border-subtle)] pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <FormField
              label={tInd('info.bookerNameLabel')}
              htmlFor="grp-booker-name"
              error={errors.bookerName?.message}
            >
              <Input
                id="grp-booker-name"
                placeholder={tInd('info.bookerNamePlaceholder')}
                {...register('bookerName')}
              />
            </FormField>

            <FormField
              label={tInd('info.bookerPhoneLabel')}
              htmlFor="grp-booker-phone"
              error={errors.bookerPhone?.message}
            >
              <Input
                id="grp-booker-phone"
                placeholder={tInd('info.bookerPhonePlaceholder')}
                {...register('bookerPhone')}
              />
            </FormField>

            <FormField
              label={tInd('info.bookerEmailLabel')}
              htmlFor="grp-booker-email"
              error={errors.bookerEmail?.message}
            >
              <Input
                id="grp-booker-email"
                type="email"
                placeholder={tInd('info.bookerEmailPlaceholder')}
                error={Boolean(errors.bookerEmail)}
                {...register('bookerEmail')}
              />
            </FormField>

            <FormField label={tInd('info.faxLabel')} htmlFor="grp-fax">
              <Input id="grp-fax" placeholder={tInd('info.faxPlaceholder')} {...register('fax')} />
            </FormField>
          </div>

          <FormField label={tInd('info.noteLabel')} htmlFor="grp-note" error={errors.note?.message}>
            <Textarea
              id="grp-note"
              rows={2}
              placeholder={t('info.notePlaceholder')}
              {...register('note')}
            />
          </FormField>
        </CardContent>
      </Card>
    </div>
  );
}
