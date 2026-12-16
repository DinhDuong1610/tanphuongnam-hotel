'use client';

import * as React from 'react';
import { Controller, type Control, type FieldErrors, type UseFormRegister, type UseFormSetValue, useWatch } from 'react-hook-form';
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
  NumberInput,
  Select,
  type SelectOption,
  Textarea,
  formatVnd,
} from '@tpn/ui';
import { Building2, CalendarClock, Plus, UserPlus } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import type { AvailabilityData } from '@/lib/api';
import {
  type IndividualReservationFormValues,
  computeStayNights,
  isDayUseStay,
} from './individual-reservation-schema';

export interface IndividualInfoTabProps {
  control: Control<IndividualReservationFormValues>;
  register: UseFormRegister<IndividualReservationFormValues>;
  errors: FieldErrors<IndividualReservationFormValues>;
  setValue: UseFormSetValue<IndividualReservationFormValues>;
  catalog: CatalogResponse;
  availability: AvailabilityData | undefined;
  availabilityLoading: boolean;
  onOpenQuickCompany: () => void;
  onOpenQuickContact: (company: Company) => void;
  prefillWarning: string | null;
}

export function IndividualInfoTab({
  control,
  register,
  errors,
  setValue,
  catalog,
  availability,
  availabilityLoading,
  onOpenQuickCompany,
  onOpenQuickContact,
  prefillWarning,
}: IndividualInfoTabProps) {
  const t = useTranslations('reservations.individual');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const arrivalDate = useWatch({ control, name: 'arrivalDate' });
  const departureDate = useWatch({ control, name: 'departureDate' });
  const roomClassId = useWatch({ control, name: 'roomClassId' });
  const roomId = useWatch({ control, name: 'roomId' });
  const companyId = useWatch({ control, name: 'companyId' });
  const bookerName = useWatch({ control, name: 'bookerName' });
  const bookerPhone = useWatch({ control, name: 'bookerPhone' });
  const bookerEmail = useWatch({ control, name: 'bookerEmail' });

  const nights = computeStayNights(arrivalDate, departureDate);
  const dayUse = isDayUseStay(arrivalDate, departureDate);

  const selectedCompany = React.useMemo(
    () => catalog.companies.find((c) => c.id === companyId) ?? null,
    [catalog.companies, companyId],
  );

  const selectedRoomClass = React.useMemo(
    () => catalog.roomClasses.find((rc) => rc.id === roomClassId) ?? null,
    [catalog.roomClasses, roomClassId],
  );

  const selectedRoomMeta = React.useMemo(
    () => (roomId ? catalog.rooms.find((r) => r.id === roomId) ?? null : null),
    [catalog.rooms, roomId],
  );

  const hiddenRoomIds = React.useMemo(
    () => new Set(catalog.rooms.filter((r) => r.hidden).map((r) => r.id)),
    [catalog.rooms],
  );

  const visibleClassIds = React.useMemo(
    () => new Set(catalog.rooms.filter((r) => !r.hidden).map((r) => r.roomClassId)),
    [catalog.rooms],
  );

  const roomClassOptions = React.useMemo<SelectOption[]>(() => {
    if (availability) {
      const availableClasses = availability.byClass.filter((item) => item.free > 0);
      return availableClasses.map((item) => ({
        value: item.roomClassId,
        label: `${item.code} — ${item.name}`,
        description: t('info.classAvailabilityDesc', {
          free: item.free,
          total: item.total,
          rate: formatVnd(item.rackRateVnd),
        }),
        keywords: `${item.code} ${item.name}`,
      }));
    }

    return catalog.roomClasses
      .filter((rc) => catalog.rooms.length === 0 || visibleClassIds.has(rc.id))
      .map((rc) => ({
        value: rc.id,
        label: `${rc.code} — ${rc.name}`,
        description: `${formatVnd(rc.rackRateVnd)} ₫`,
        keywords: `${rc.code} ${rc.name}`,
      }));
  }, [availability, catalog.roomClasses, catalog.rooms.length, t, visibleClassIds]);

  const roomOptions = React.useMemo<SelectOption[]>(() => {
    const classCode = selectedRoomClass?.code;
    if (!classCode) return [];

    if (availability) {
      return availability.freeRooms
        .filter((room) => room.roomClassCode === classCode && !hiddenRoomIds.has(room.roomId))
        .map((room) => {
          const catalogRoom = catalog.rooms.find((r) => r.id === room.roomId);
          return {
            value: room.roomId,
            label: `${t('info.roomOptionPrefix')} ${room.number}`,
            description: t('info.roomOptionDesc', {
              floor: room.floor,
              area: catalogRoom?.area ?? '—',
            }),
            keywords: `${room.number} ${room.floor} ${catalogRoom?.area ?? ''}`,
          };
        });
    }

    return catalog.rooms
      .filter(
        (room) =>
          !room.hidden &&
          room.roomClassCode === classCode &&
          room.hkStatus !== 'OUT_OF_ORDER' &&
          room.hkStatus !== 'REPAIR' &&
          room.hkStatus !== 'LOCKED',
      )
      .map((room) => ({
        value: room.id,
        label: `${t('info.roomOptionPrefix')} ${room.number}`,
        description: t('info.roomOptionDesc', {
          floor: room.floor,
          area: room.area ?? '—',
        }),
        keywords: `${room.number} ${room.floor}`,
      }));
  }, [availability, catalog.rooms, hiddenRoomIds, selectedRoomClass?.code, t]);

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

  return (
    <div className="space-y-4">
      {/* Section 1: Stay dates, Room class, Specific room, Occupancy */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
              <CalendarClock className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
              <span>{t('info.staySectionTitle')}</span>
            </CardTitle>
            <div className="flex items-center gap-2" data-testid="stay-nights-badge">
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
          {prefillWarning ? (
            <div
              role="status"
              data-testid="prefill-room-warning"
              className="rounded-[var(--radius-sm)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-2 text-[var(--text-sm)] font-medium text-[var(--color-warning-700)]"
            >
              {prefillWarning}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
              <FormField
                label={t('info.arrivalDateLabel')}
                htmlFor="res-arrival-date"
                required
                error={errors.arrivalDate?.message}
              >
                <Controller
                  control={control}
                  name="arrivalDate"
                  render={({ field }) => (
                    <DatePicker
                      id="res-arrival-date"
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
                htmlFor="res-arrival-time"
                error={errors.arrivalTime?.message}
              >
                <Input
                  id="res-arrival-time"
                  type="time"
                  error={Boolean(errors.arrivalTime)}
                  {...register('arrivalTime')}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_104px] gap-2">
              <FormField
                label={t('info.departureDateLabel')}
                htmlFor="res-departure-date"
                required
                error={errors.departureDate?.message}
              >
                <Controller
                  control={control}
                  name="departureDate"
                  render={({ field }) => (
                    <DatePicker
                      id="res-departure-date"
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
                htmlFor="res-departure-time"
                error={errors.departureTime?.message}
              >
                <Input
                  id="res-departure-time"
                  type="time"
                  error={Boolean(errors.departureTime)}
                  {...register('departureTime')}
                />
              </FormField>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <FormField
              label={t('info.roomClassLabel')}
              htmlFor="res-room-class"
              required
              error={errors.roomClassId?.message}
              hint={
                availability && roomClassOptions.length === 0
                  ? t('info.noAvailableClasses')
                  : undefined
              }
            >
              <Controller
                control={control}
                name="roomClassId"
                render={({ field }) => (
                  <Select
                    id="res-room-class"
                    options={roomClassOptions}
                    value={field.value || null}
                    onValueChange={(next) => {
                      const nextId = next ?? '';
                      if (nextId !== field.value) {
                        field.onChange(nextId);
                        setValue('roomId', null, { shouldDirty: true, shouldValidate: true });
                      }
                    }}
                    placeholder={t('info.roomClassPlaceholder')}
                    searchPlaceholder={t('info.searchPlaceholder')}
                    emptyMessage={t('info.noAvailableClasses')}
                    searchable
                    loading={availabilityLoading}
                    error={Boolean(errors.roomClassId)}
                  />
                )}
              />
            </FormField>

            <FormField
              label={t('info.roomLabel')}
              htmlFor="res-room"
              error={errors.roomId?.message}
              hint={
                selectedRoomMeta
                  ? t('info.roomAreaHint', {
                      area: selectedRoomMeta.area ?? '—',
                      floor: selectedRoomMeta.floor,
                    })
                  : t('info.unassignedHint')
              }
            >
              <Controller
                control={control}
                name="roomId"
                render={({ field }) => (
                  <Select
                    id="res-room"
                    options={roomOptions}
                    value={field.value}
                    onValueChange={(next) => field.onChange(next)}
                    placeholder={t('info.roomPlaceholder')}
                    searchPlaceholder={t('info.searchPlaceholder')}
                    emptyMessage={t('info.noAvailableRooms')}
                    searchable
                    clearable
                    disabled={!roomClassId}
                    loading={availabilityLoading}
                    error={Boolean(errors.roomId)}
                  />
                )}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField
              label={t('info.adultsLabel')}
              htmlFor="res-adults"
              error={errors.adults?.message}
            >
              <Controller
                control={control}
                name="adults"
                render={({ field }) => (
                  <NumberInput
                    id="res-adults"
                    min={0}
                    max={20}
                    showSteppers
                    value={field.value}
                    onValueChange={(val) => field.onChange(val ?? 0)}
                    error={Boolean(errors.adults)}
                  />
                )}
              />
            </FormField>

            <FormField
              label={t('info.childrenLabel')}
              htmlFor="res-children"
              error={errors.children?.message}
            >
              <Controller
                control={control}
                name="children"
                render={({ field }) => (
                  <NumberInput
                    id="res-children"
                    min={0}
                    max={20}
                    showSteppers
                    value={field.value}
                    onValueChange={(val) => field.onChange(val ?? 0)}
                    error={Boolean(errors.children)}
                  />
                )}
              />
            </FormField>

            <FormField
              label={t('info.breakfastLabel')}
              htmlFor="res-breakfast"
              error={errors.breakfast?.message}
            >
              <Controller
                control={control}
                name="breakfast"
                render={({ field }) => (
                  <NumberInput
                    id="res-breakfast"
                    min={0}
                    max={40}
                    showSteppers
                    value={field.value}
                    onValueChange={(val) => field.onChange(val ?? 0)}
                    error={Boolean(errors.breakfast)}
                  />
                )}
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      {/* Section 2: Market, Company + Contact, Customer Type, Group Link */}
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
                label={t('info.companyLabel')}
                htmlFor="res-company"
                error={errors.companyId?.message}
                className="min-w-0 flex-1"
              >
                <Controller
                  control={control}
                  name="companyId"
                  render={({ field }) => (
                    <Select
                      id="res-company"
                      options={companyOptions}
                      value={field.value}
                      onValueChange={(next) => {
                        field.onChange(next);
                        setValue('contactId', null, { shouldDirty: true });
                      }}
                      placeholder={t('info.companyPlaceholder')}
                      searchPlaceholder={t('info.searchPlaceholder')}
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
                title={t('info.addCompanyTitle')}
              >
                <span className="hidden sm:inline">{t('info.addCompanyBtn')}</span>
              </Button>
            </div>

            <div className="flex items-end gap-1.5">
              <FormField
                label={t('info.contactLabel')}
                htmlFor="res-contact"
                error={errors.contactId?.message}
                className="min-w-0 flex-1"
              >
                <Controller
                  control={control}
                  name="contactId"
                  render={({ field }) => (
                    <Select
                      id="res-contact"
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
                          ? t('info.contactPlaceholder')
                          : t('info.contactSelectCompanyFirst')
                      }
                      emptyMessage={t('info.contactEmpty')}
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
                title={t('info.addContactTitle')}
              >
                <span className="hidden sm:inline">{t('info.addContactBtn')}</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FormField label={t('info.customerTypeLabel')} htmlFor="res-customer-type">
              <Controller
                control={control}
                name="customerTypeId"
                render={({ field }) => (
                  <Select
                    id="res-customer-type"
                    options={customerTypeOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={t('info.selectPlaceholder')}
                    clearable
                  />
                )}
              />
            </FormField>

            <FormField label={t('info.marketLabel')} htmlFor="res-market">
              <Controller
                control={control}
                name="marketId"
                render={({ field }) => (
                  <Select
                    id="res-market"
                    options={marketOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={t('info.selectPlaceholder')}
                    clearable
                  />
                )}
              />
            </FormField>

            <FormField label={t('info.salePlaceLabel')} htmlFor="res-sale-place">
              <Controller
                control={control}
                name="salePlaceId"
                render={({ field }) => (
                  <Select
                    id="res-sale-place"
                    options={salePlaceOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={t('info.selectPlaceholder')}
                    clearable
                  />
                )}
              />
            </FormField>

            <FormField label={t('info.provinceLabel')} htmlFor="res-province">
              <Controller
                control={control}
                name="provinceId"
                render={({ field }) => (
                  <Select
                    id="res-province"
                    options={provinceOptions}
                    value={field.value}
                    onValueChange={field.onChange}
                    placeholder={t('info.selectPlaceholder')}
                    clearable
                  />
                )}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField
              label={t('info.groupNameLabel')}
              htmlFor="res-group-name"
              error={errors.groupName?.message}
            >
              <Input
                id="res-group-name"
                placeholder={t('info.groupNamePlaceholder')}
                {...register('groupName')}
              />
            </FormField>

            <FormField
              label={t('info.groupCodeLabel')}
              htmlFor="res-group-code"
              error={errors.groupCode?.message}
            >
              <Input
                id="res-group-code"
                placeholder={t('info.groupCodePlaceholder')}
                {...register('groupCode')}
              />
            </FormField>

            <FormField label={t('info.otaRefLabel')} htmlFor="res-ota-ref" error={errors.otaRef?.message}>
              <Input
                id="res-ota-ref"
                placeholder={t('info.otaRefPlaceholder')}
                {...register('otaRef')}
              />
            </FormField>
          </div>
        </CardContent>
      </Card>

      {/* Section 3: Booker & Notes */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-[var(--text-md)]">{t('info.bookerSectionTitle')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <FormField
              label={t('info.bookerNameLabel')}
              htmlFor="res-booker-name"
              error={errors.bookerName?.message}
            >
              <Input
                id="res-booker-name"
                placeholder={t('info.bookerNamePlaceholder')}
                {...register('bookerName')}
              />
            </FormField>

            <FormField
              label={t('info.bookerPhoneLabel')}
              htmlFor="res-booker-phone"
              error={errors.bookerPhone?.message}
            >
              <Input
                id="res-booker-phone"
                placeholder={t('info.bookerPhonePlaceholder')}
                {...register('bookerPhone')}
              />
            </FormField>

            <FormField
              label={t('info.bookerEmailLabel')}
              htmlFor="res-booker-email"
              error={errors.bookerEmail?.message}
            >
              <Input
                id="res-booker-email"
                type="email"
                placeholder={t('info.bookerEmailPlaceholder')}
                error={Boolean(errors.bookerEmail)}
                {...register('bookerEmail')}
              />
            </FormField>

            <FormField label={t('info.faxLabel')} htmlFor="res-fax" error={errors.fax?.message}>
              <Input id="res-fax" placeholder={t('info.faxPlaceholder')} {...register('fax')} />
            </FormField>
          </div>

          <FormField label={t('info.noteLabel')} htmlFor="res-note" error={errors.note?.message}>
            <Textarea
              id="res-note"
              rows={3}
              placeholder={t('info.notePlaceholder')}
              {...register('note')}
            />
          </FormField>
        </CardContent>
      </Card>
    </div>
  );
}
