'use client';

import * as React from 'react';
import {
  Controller,
  type Control,
  type FieldErrors,
  type UseFormClearErrors,
  type UseFormRegister,
  type UseFormSetValue,
  type UseFormTrigger,
  useFieldArray,
  useWatch,
} from 'react-hook-form';
import { useTranslations } from 'next-intl';
import type { CatalogResponse, Guest } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  DatePicker,
  EmptyState,
  FormField,
  Input,
  Select,
  type SelectOption,
  Spinner,
  cn,
} from '@tpn/ui';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import { features } from '@/lib/features';
import { useGuestSearch } from '@/lib/api';
import {
  type IndividualReservationFormValues,
  createEmptyGuestRow,
  getNationsSorted,
  guestToFormRow,
} from './individual-reservation-schema';

export interface IndividualGuestsTabProps {
  control: Control<IndividualReservationFormValues>;
  register: UseFormRegister<IndividualReservationFormValues>;
  errors: FieldErrors<IndividualReservationFormValues>;
  setValue: UseFormSetValue<IndividualReservationFormValues>;
  clearErrors: UseFormClearErrors<IndividualReservationFormValues>;
  trigger: UseFormTrigger<IndividualReservationFormValues>;
  catalog: CatalogResponse;
}

export function IndividualGuestsTab({
  control,
  register,
  errors,
  setValue,
  clearErrors,
  trigger,
  catalog,
}: IndividualGuestsTabProps) {
  const t = useTranslations('reservations.individual.guests');
  const { locale } = useAppLocale();

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'guests',
  });

  const watchedGuests = useWatch({ control, name: 'guests' });
  const [expandedRows, setExpandedRows] = React.useState<Record<number, boolean>>({});
  const [showAllF12ByRow, setShowAllF12ByRow] = React.useState<Record<number, boolean>>({});
  const [searchTerm, setSearchTerm] = React.useState('');
  const [debouncedSearch, setDebouncedSearch] = React.useState('');

  React.useEffect(() => {
    const trimmed = searchTerm.trim();
    const timer = window.setTimeout(
      () => {
        setDebouncedSearch(trimmed);
      },
      trimmed ? 150 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const effectiveSearch = searchTerm.trim() ? debouncedSearch : '';
  const guestSearchQuery = useGuestSearch(effectiveSearch, {
    enabled: effectiveSearch.length >= 1,
  });

  const nationOptions = React.useMemo<SelectOption[]>(
    () =>
      getNationsSorted(catalog.nations, locale).map((n) => ({
        value: n.iso3,
        label: locale === 'en' ? `${n.nameEn} (${n.iso3})` : `${n.nameVi} (${n.iso3})`,
        keywords: `${n.iso3} ${n.nameVi} ${n.nameEn}`,
      })),
    [catalog.nations, locale],
  );

  const genderOptions = React.useMemo<SelectOption<'MALE' | 'FEMALE'>[]>(
    () => [
      { value: 'MALE', label: t('genderMale') },
      { value: 'FEMALE', label: t('genderFemale') },
    ],
    [t],
  );

  const ageGroupOptions = React.useMemo<SelectOption<'ADULT' | 'CHILD'>[]>(
    () => [
      { value: 'ADULT', label: t('adultLabel') },
      { value: 'CHILD', label: t('childLabel') },
    ],
    [t],
  );

  const idTypeOptions = React.useMemo<SelectOption<'CCCD' | 'CMND' | 'PASSPORT' | 'OTHER'>[]>(
    () => [
      { value: 'CCCD', label: 'CCCD' },
      { value: 'CMND', label: 'CMND' },
      { value: 'PASSPORT', label: t('idPassport') },
      { value: 'OTHER', label: t('idOther') },
    ],
    [t],
  );

  const handleAddBlankGuest = () => {
    const nextIndex = fields.length;
    append(createEmptyGuestRow({ isRepresentative: false, nationalityIso3: 'VNM' }));
    setExpandedRows((prev) => ({ ...prev, [nextIndex]: true }));
    clearErrors('guests');
  };

  const handleReuseGuest = (guest: Guest) => {
    const currentList = watchedGuests ?? [];
    const existingIndex = currentList.findIndex((g) => g.id && g.id === guest.id);
    if (existingIndex >= 0) {
      setExpandedRows((prev) => ({ ...prev, [existingIndex]: true }));
      setSearchTerm('');
      return;
    }

    const nextIndex = fields.length;
    append(guestToFormRow(guest, false));
    setExpandedRows((prev) => ({ ...prev, [nextIndex]: true }));
    setSearchTerm('');
    clearErrors('guests');
  };

  const handleRepresentativeToggle = (targetIndex: number, checked: boolean) => {
    const currentList = watchedGuests ?? [];
    currentList.forEach((_, idx) => {
      const nextVal = checked ? idx === targetIndex : false;
      setValue(`guests.${idx}.isRepresentative`, nextVal, {
        shouldDirty: true,
        shouldValidate: false,
      });
    });
    if (checked) {
      clearErrors('guests');
    } else {
      void trigger('guests');
    }
  };

  const toggleRowExpanded = (idx: number) => {
    setExpandedRows((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const guestsListError =
    errors.guests?.message ||
    errors.guests?.root?.message ||
    undefined;

  const existingGuestIds = React.useMemo(
    () => new Set((watchedGuests ?? []).map((g) => g.id).filter(Boolean)),
    [watchedGuests],
  );

  return (
    <div className="space-y-4">
      {/* Guest profile search + Add button */}
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
              <Users className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
              <span>{t('sectionTitle')}</span>
              <Badge variant="default">{fields.length}</Badge>
            </CardTitle>

            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handleAddBlankGuest}
              leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="add-guest-button"
            >
              {t('addGuestButton')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative">
            <FormField
              label={t('searchExistingLabel')}
              htmlFor="guest-profile-search"
              hint={t('searchExistingHint')}
            >
              <Input
                id="guest-profile-search"
                data-testid="guest-search-input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t('searchExistingPlaceholder')}
                leftAddon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                rightAddon={guestSearchQuery.isFetching ? <Spinner size="xs" /> : undefined}
              />
            </FormField>

            {searchTerm.trim().length > 0 ? (
              <div
                data-testid="guest-search-results"
                className="mt-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-1.5 shadow-[var(--shadow-sm)]"
              >
                {guestSearchQuery.isLoading ? (
                  <div className="flex items-center gap-2 px-3 py-2 text-[var(--text-sm)] text-[var(--color-text-muted)]">
                    <Spinner size="xs" />
                    <span>{t('searching')}</span>
                  </div>
                ) : (guestSearchQuery.data?.items.length ?? 0) === 0 ? (
                  <p className="px-3 py-2 text-[var(--text-sm)] text-[var(--color-text-muted)]">
                    {t('searchEmpty')}
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--color-border-subtle)]">
                    {guestSearchQuery.data!.items.map((guest) => {
                      const alreadyAdded = existingGuestIds.has(guest.id);
                      return (
                        <li
                          key={guest.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 hover:bg-[var(--color-surface-hover)] rounded-[var(--radius-sm)]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-[var(--color-text)]">
                                {guest.fullName}
                              </span>
                              {guest.nationalityIso3 ? (
                                <Badge variant="default">{guest.nationalityIso3}</Badge>
                              ) : null}
                            </div>
                            <div className="text-xs text-[var(--color-text-muted)]">
                              {[
                                guest.phone,
                                guest.idType && guest.idNumber
                                  ? `${guest.idType}: ${guest.idNumber}`
                                  : guest.idNumber,
                                guest.province,
                              ]
                                .filter(Boolean)
                                .join(' · ') || '—'}
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant={alreadyAdded ? 'ghost' : 'outline'}
                            disabled={alreadyAdded}
                            onClick={() => handleReuseGuest(guest)}
                            data-testid={`pick-guest-${guest.id}`}
                          >
                            {alreadyAdded ? t('alreadyInRoom') : t('pickGuestButton')}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : null}
          </div>

          {guestsListError ? (
            <div
              role="alert"
              data-testid="guests-list-error"
              className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{guestsListError}</span>
            </div>
          ) : null}

          {fields.length === 0 ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title={t('emptyTitle')}
              description={t('emptyDesc')}
              action={
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddBlankGuest}
                  leftIcon={<Plus className="h-3.5 w-3.5" />}
                >
                  {t('addGuestButton')}
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {fields.map((fieldItem, idx) => {
                const row = watchedGuests?.[idx];
                const rowErrors = Array.isArray(errors.guests) ? errors.guests[idx] : undefined;
                const hasRowErrors = Boolean(rowErrors && Object.keys(rowErrors).length > 0);
                const isExpanded = expandedRows[idx] ?? hasRowErrors ?? idx === 0;
                const isRep = Boolean(row?.isRepresentative);
                const isForeigner = Boolean(row?.nationalityIso3 && row.nationalityIso3 !== 'VNM');
                const showAllF12 = Boolean(showAllF12ByRow[idx]);

                return (
                  <div
                    key={fieldItem.id}
                    data-testid={`guest-row-${idx}`}
                    className={cn(
                      'rounded-[var(--radius-md)] border bg-[var(--color-surface)] transition-colors',
                      hasRowErrors
                        ? 'border-[var(--color-danger-600)]'
                        : isRep
                          ? 'border-[var(--color-brand-300)]'
                          : 'border-[var(--color-border)]',
                    )}
                  >
                    {/* Guest Card Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 py-2 rounded-t-[var(--radius-md)]">
                      <div className="flex flex-wrap items-center gap-3 min-w-0">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-surface)] border border-[var(--color-border)] text-xs font-semibold text-[var(--color-text-secondary)]">
                          {idx + 1}
                        </span>

                        <Checkbox
                          id={`guest-rep-${idx}`}
                          data-testid={`guest-rep-checkbox-${idx}`}
                          label={t('representativeLabel')}
                          checked={isRep}
                          onCheckedChange={(checked) =>
                            handleRepresentativeToggle(idx, checked === true)
                          }
                        />

                        <span className="truncate font-medium text-[var(--color-text)]">
                          {row?.fullName?.trim() || t('unnamedGuest')}
                        </span>

                        {isRep ? (
                          <Badge variant="brand" className="gap-1">
                            <UserCheck className="h-3 w-3" aria-hidden="true" />
                            <span>{t('representativeBadge')}</span>
                          </Badge>
                        ) : null}

                        <Badge variant="default">
                          {row?.isAdult === false ? t('childLabel') : t('adultLabel')}
                        </Badge>

                        {row?.id ? <Badge variant="info">{t('reusedProfileBadge')}</Badge> : null}
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => toggleRowExpanded(idx)}
                          rightIcon={
                            isExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                            )
                          }
                        >
                          {isExpanded ? t('collapse') : t('expand')}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => remove(idx)}
                          aria-label={t('removeGuestAria', { index: idx + 1 })}
                          data-testid={`remove-guest-${idx}`}
                          className="text-[var(--color-danger-600)] hover:bg-[var(--color-danger-50)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>

                    {/* Guest Card Body */}
                    {isExpanded ? (
                      <div className="space-y-4 p-3.5">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <FormField
                            label={t('fullNameLabel')}
                            htmlFor={`guest-fullname-${idx}`}
                            required
                            className="sm:col-span-2"
                            error={rowErrors?.fullName?.message}
                          >
                            <Input
                              id={`guest-fullname-${idx}`}
                              data-testid={`guest-fullname-${idx}`}
                              placeholder={t('fullNamePlaceholder')}
                              error={Boolean(rowErrors?.fullName)}
                              {...register(`guests.${idx}.fullName`)}
                            />
                          </FormField>

                          <FormField label={t('ageGroupLabel')} htmlFor={`guest-adult-${idx}`}>
                            <Controller
                              control={control}
                              name={`guests.${idx}.isAdult`}
                              render={({ field }) => (
                                <Select
                                  id={`guest-adult-${idx}`}
                                  options={ageGroupOptions}
                                  value={field.value ? 'ADULT' : 'CHILD'}
                                  onValueChange={(val) => field.onChange(val !== 'CHILD')}
                                />
                              )}
                            />
                          </FormField>

                          <FormField label={t('genderLabel')} htmlFor={`guest-gender-${idx}`}>
                            <Controller
                              control={control}
                              name={`guests.${idx}.gender`}
                              render={({ field }) => (
                                <Select
                                  id={`guest-gender-${idx}`}
                                  options={genderOptions}
                                  value={field.value}
                                  onValueChange={field.onChange}
                                  placeholder={t('selectPlaceholder')}
                                  clearable
                                />
                              )}
                            />
                          </FormField>

                          <FormField
                            label={t('nationalityLabel')}
                            htmlFor={`guest-nation-${idx}`}
                            error={rowErrors?.nationalityIso3?.message}
                          >
                            <Controller
                              control={control}
                              name={`guests.${idx}.nationalityIso3`}
                              render={({ field }) => (
                                <Select
                                  id={`guest-nation-${idx}`}
                                  options={nationOptions}
                                  value={field.value}
                                  onValueChange={field.onChange}
                                  placeholder={t('selectPlaceholder')}
                                  searchPlaceholder={t('searchNationPlaceholder')}
                                  searchable
                                  clearable
                                />
                              )}
                            />
                          </FormField>

                          <FormField
                            label={t('dobLabel')}
                            htmlFor={`guest-dob-${idx}`}
                            error={rowErrors?.dob?.message}
                          >
                            <Controller
                              control={control}
                              name={`guests.${idx}.dob`}
                              render={({ field }) => (
                                <DatePicker
                                  id={`guest-dob-${idx}`}
                                  value={field.value}
                                  onValueChange={field.onChange}
                                  locale={locale}
                                  error={Boolean(rowErrors?.dob)}
                                />
                              )}
                            />
                          </FormField>

                          <FormField label={t('idTypeLabel')} htmlFor={`guest-id-type-${idx}`}>
                            <Controller
                              control={control}
                              name={`guests.${idx}.idType`}
                              render={({ field }) => (
                                <Select
                                  id={`guest-id-type-${idx}`}
                                  options={idTypeOptions}
                                  value={field.value}
                                  onValueChange={field.onChange}
                                  placeholder={t('selectPlaceholder')}
                                  clearable
                                />
                              )}
                            />
                          </FormField>

                          <FormField
                            label={t('idNumberLabel')}
                            htmlFor={`guest-id-number-${idx}`}
                            error={rowErrors?.idNumber?.message}
                          >
                            <Input
                              id={`guest-id-number-${idx}`}
                              data-testid={`guest-id-number-${idx}`}
                              placeholder={t('idNumberPlaceholder')}
                              {...register(`guests.${idx}.idNumber`)}
                            />
                          </FormField>

                          <FormField
                            label={t('phoneLabel')}
                            htmlFor={`guest-phone-${idx}`}
                            error={rowErrors?.phone?.message}
                          >
                            <Input
                              id={`guest-phone-${idx}`}
                              placeholder={t('phonePlaceholder')}
                              {...register(`guests.${idx}.phone`)}
                            />
                          </FormField>

                          <FormField
                            label={t('emailLabel')}
                            htmlFor={`guest-email-${idx}`}
                            error={rowErrors?.email?.message}
                          >
                            <Input
                              id={`guest-email-${idx}`}
                              type="email"
                              placeholder={t('emailPlaceholder')}
                              error={Boolean(rowErrors?.email)}
                              {...register(`guests.${idx}.email`)}
                            />
                          </FormField>
                        </div>

                        {/* Residence declaration F12 */}
                        <div className="rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-3 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 text-[var(--text-sm)] font-semibold text-[var(--color-text)]">
                              <FileCheck2
                                className="h-4 w-4 text-[var(--color-brand)]"
                                aria-hidden="true"
                              />
                              <span>
                                {features.residence
                                  ? t('residenceTitle')
                                  : t('residenceTitleGeneric')}
                              </span>
                              <Badge variant={isForeigner ? 'info' : 'default'}>
                                {isForeigner ? t('residenceForeignBadge') : t('residenceVnBadge')}
                              </Badge>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() =>
                                setShowAllF12ByRow((prev) => ({ ...prev, [idx]: !prev[idx] }))
                              }
                            >
                              {showAllF12 ? t('hideSecondaryF12') : t('showAllF12')}
                            </Button>
                          </div>

                          {!isForeigner || showAllF12 ? (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <FormField
                                label={t('provinceLabel')}
                                htmlFor={`guest-province-${idx}`}
                              >
                                <Input
                                  id={`guest-province-${idx}`}
                                  placeholder={t('provincePlaceholder')}
                                  {...register(`guests.${idx}.province`)}
                                />
                              </FormField>
                              <FormField label={t('wardLabel')} htmlFor={`guest-ward-${idx}`}>
                                <Input
                                  id={`guest-ward-${idx}`}
                                  placeholder={t('wardPlaceholder')}
                                  {...register(`guests.${idx}.ward`)}
                                />
                              </FormField>
                              <FormField
                                label={t('addressLineLabel')}
                                htmlFor={`guest-address-${idx}`}
                              >
                                <Input
                                  id={`guest-address-${idx}`}
                                  placeholder={t('addressLinePlaceholder')}
                                  {...register(`guests.${idx}.addressLine`)}
                                />
                              </FormField>
                            </div>
                          ) : null}

                          {isForeigner || showAllF12 ? (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                              <FormField
                                label={t('visaTypeLabel')}
                                htmlFor={`guest-visa-type-${idx}`}
                              >
                                <Input
                                  id={`guest-visa-type-${idx}`}
                                  placeholder={t('visaTypePlaceholder')}
                                  {...register(`guests.${idx}.visaType`)}
                                />
                              </FormField>
                              <FormField
                                label={t('visaNumberLabel')}
                                htmlFor={`guest-visa-num-${idx}`}
                              >
                                <Input
                                  id={`guest-visa-num-${idx}`}
                                  placeholder={t('visaNumberPlaceholder')}
                                  {...register(`guests.${idx}.visaNumber`)}
                                />
                              </FormField>
                              <FormField
                                label={t('entryDateLabel')}
                                htmlFor={`guest-entry-date-${idx}`}
                                error={rowErrors?.entryDate?.message}
                              >
                                <Controller
                                  control={control}
                                  name={`guests.${idx}.entryDate`}
                                  render={({ field }) => (
                                    <DatePicker
                                      id={`guest-entry-date-${idx}`}
                                      value={field.value}
                                      onValueChange={field.onChange}
                                      locale={locale}
                                      error={Boolean(rowErrors?.entryDate)}
                                    />
                                  )}
                                />
                              </FormField>
                              <FormField
                                label={t('entryPortLabel')}
                                htmlFor={`guest-entry-port-${idx}`}
                              >
                                <Input
                                  id={`guest-entry-port-${idx}`}
                                  placeholder={t('entryPortPlaceholder')}
                                  {...register(`guests.${idx}.entryPort`)}
                                />
                              </FormField>
                              <FormField
                                label={t('entryPurposeLabel')}
                                htmlFor={`guest-entry-purpose-${idx}`}
                              >
                                <Input
                                  id={`guest-entry-purpose-${idx}`}
                                  placeholder={t('entryPurposePlaceholder')}
                                  {...register(`guests.${idx}.entryPurpose`)}
                                />
                              </FormField>
                            </div>
                          ) : null}

                          <FormField label={t('guestNoteLabel')} htmlFor={`guest-note-${idx}`}>
                            <Input
                              id={`guest-note-${idx}`}
                              placeholder={t('guestNotePlaceholder')}
                              {...register(`guests.${idx}.note`)}
                            />
                          </FormField>
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
