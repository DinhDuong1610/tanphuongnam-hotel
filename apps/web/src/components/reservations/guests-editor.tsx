'use client';

import * as React from 'react';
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
import { useGuestSearch } from '@/lib/api';
import { features } from '@/lib/features';
import {
  type GuestFormRow,
  createEmptyGuestRow,
  getNationsSorted,
  guestToFormRow,
} from './individual-reservation-schema';

export interface GuestRowFieldErrors {
  fullName?: string;
  dob?: string;
  email?: string;
  entryDate?: string;
}

export interface GuestsEditorProps {
  guests: GuestFormRow[];
  onChange: (nextGuests: GuestFormRow[]) => void;
  catalog: CatalogResponse;
  listError?: string;
  rowErrors?: Record<number, GuestRowFieldErrors>;
  highlightedFieldPaths?: ReadonlySet<string>;
  headerHint?: string;
  footerAction?: React.ReactNode;
}

export function GuestsEditor({
  guests,
  onChange,
  catalog,
  listError,
  rowErrors,
  highlightedFieldPaths,
  headerHint,
  footerAction,
}: GuestsEditorProps) {
  const t = useTranslations('reservations.individual.guests');
  const { locale } = useAppLocale();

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

  const updateRow = <K extends keyof GuestFormRow>(
    idx: number,
    key: K,
    value: GuestFormRow[K],
  ) => {
    onChange(guests.map((row, i) => (i === idx ? { ...row, [key]: value } : row)));
  };

  const handleAddBlankGuest = () => {
    const nextIndex = guests.length;
    onChange([
      ...guests,
      createEmptyGuestRow({ isRepresentative: guests.length === 0, nationalityIso3: 'VNM' }),
    ]);
    setExpandedRows((prev) => ({ ...prev, [nextIndex]: true }));
  };

  const handleReuseGuest = (guest: Guest) => {
    const existingIndex = guests.findIndex((g) => g.id && g.id === guest.id);
    if (existingIndex >= 0) {
      setExpandedRows((prev) => ({ ...prev, [existingIndex]: true }));
      setSearchTerm('');
      return;
    }
    const nextIndex = guests.length;
    onChange([...guests, guestToFormRow(guest, guests.length === 0)]);
    setExpandedRows((prev) => ({ ...prev, [nextIndex]: true }));
    setSearchTerm('');
  };

  const handleRepresentativeToggle = (targetIndex: number, checked: boolean) => {
    onChange(
      guests.map((row, idx) => ({
        ...row,
        isRepresentative: checked ? idx === targetIndex : false,
      })),
    );
  };

  const handleRemove = (idx: number) => {
    onChange(guests.filter((_, i) => i !== idx));
  };

  const toggleRowExpanded = (idx: number) => {
    setExpandedRows((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const existingGuestIds = React.useMemo(
    () => new Set(guests.map((g) => g.id).filter(Boolean)),
    [guests],
  );

  const isFieldHighlighted = (idx: number, fieldName: string) =>
    Boolean(highlightedFieldPaths?.has(`guests.${idx}.guest.${fieldName}`));

  const repHighlighted = Boolean(highlightedFieldPaths?.has('guests'));

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
            <Users className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('sectionTitle')}</span>
            <Badge variant="default">{guests.length}</Badge>
          </CardTitle>

          <div className="flex flex-wrap items-center gap-2">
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
            {footerAction}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {headerHint ? (
          <div className="rounded-[var(--radius-sm)] border border-[var(--color-info-200)] bg-[var(--color-info-50)] px-3 py-2 text-[var(--text-sm)] text-[var(--color-info-700)]">
            {headerHint}
          </div>
        ) : null}

        <div className="relative">
          <FormField
            label={t('searchExistingLabel')}
            htmlFor="shared-guest-profile-search"
            hint={t('searchExistingHint')}
          >
            <Input
              id="shared-guest-profile-search"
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
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 hover:bg-[var(--color-surface-hover)]"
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

        {listError || repHighlighted ? (
          <div
            role="alert"
            data-testid="guests-list-error"
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{listError ?? t('emptyDesc')}</span>
          </div>
        ) : null}

        {guests.length === 0 ? (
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
            {guests.map((row, idx) => {
              const rowErr = rowErrors?.[idx];
              const rowHighlighted = Boolean(
                highlightedFieldPaths &&
                  Array.from(highlightedFieldPaths).some((p) =>
                    p.startsWith(`guests.${idx}.guest.`),
                  ),
              );
              const hasRowErrors = Boolean(
                rowHighlighted || (rowErr && Object.values(rowErr).some(Boolean)),
              );
              const isExpanded = expandedRows[idx] ?? hasRowErrors ?? idx === 0;
              const isRep = row.isRepresentative;
              const isForeigner = Boolean(row.nationalityIso3 && row.nationalityIso3 !== 'VNM');
              const showAllF12 = Boolean(showAllF12ByRow[idx]);

              return (
                <div
                  key={row.id ?? `guest-slot-${idx}`}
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
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-[var(--radius-md)] border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 py-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-3">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-text-secondary)]">
                        {idx + 1}
                      </span>

                      <Checkbox
                        id={`shared-guest-rep-${idx}`}
                        data-testid={`guest-rep-checkbox-${idx}`}
                        label={t('representativeLabel')}
                        checked={isRep}
                        onCheckedChange={(checked) =>
                          handleRepresentativeToggle(idx, checked === true)
                        }
                      />

                      <span className="truncate font-medium text-[var(--color-text)]">
                        {row.fullName.trim() || t('unnamedGuest')}
                      </span>

                      {isRep ? (
                        <Badge variant="brand" className="gap-1">
                          <UserCheck className="h-3 w-3" aria-hidden="true" />
                          <span>{t('representativeBadge')}</span>
                        </Badge>
                      ) : null}

                      <Badge variant="default">
                        {row.isAdult ? t('adultLabel') : t('childLabel')}
                      </Badge>

                      {row.id ? <Badge variant="info">{t('reusedProfileBadge')}</Badge> : null}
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
                        onClick={() => handleRemove(idx)}
                        aria-label={t('removeGuestAria', { index: idx + 1 })}
                        data-testid={`remove-guest-${idx}`}
                        className="text-[var(--color-danger-600)] hover:bg-[var(--color-danger-50)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {isExpanded ? (
                    <div className="space-y-4 p-3.5">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        <FormField
                          label={t('fullNameLabel')}
                          htmlFor={`shared-guest-fullname-${idx}`}
                          required
                          className="sm:col-span-2"
                          error={rowErr?.fullName}
                        >
                          <Input
                            id={`shared-guest-fullname-${idx}`}
                            data-testid={`guest-fullname-${idx}`}
                            placeholder={t('fullNamePlaceholder')}
                            value={row.fullName}
                            onChange={(e) => updateRow(idx, 'fullName', e.target.value)}
                            error={Boolean(rowErr?.fullName) || isFieldHighlighted(idx, 'fullName')}
                          />
                        </FormField>

                        <FormField label={t('ageGroupLabel')} htmlFor={`shared-guest-adult-${idx}`}>
                          <Select
                            id={`shared-guest-adult-${idx}`}
                            options={ageGroupOptions}
                            value={row.isAdult ? 'ADULT' : 'CHILD'}
                            onValueChange={(val) => updateRow(idx, 'isAdult', val !== 'CHILD')}
                          />
                        </FormField>

                        <FormField label={t('genderLabel')} htmlFor={`shared-guest-gender-${idx}`}>
                          <Select
                            id={`shared-guest-gender-${idx}`}
                            options={genderOptions}
                            value={row.gender}
                            onValueChange={(val) => updateRow(idx, 'gender', val)}
                            placeholder={t('selectPlaceholder')}
                            error={isFieldHighlighted(idx, 'gender')}
                            clearable
                          />
                        </FormField>

                        <FormField
                          label={t('nationalityLabel')}
                          htmlFor={`shared-guest-nation-${idx}`}
                        >
                          <Select
                            id={`shared-guest-nation-${idx}`}
                            options={nationOptions}
                            value={row.nationalityIso3}
                            onValueChange={(val) => updateRow(idx, 'nationalityIso3', val)}
                            placeholder={t('selectPlaceholder')}
                            searchPlaceholder={t('searchNationPlaceholder')}
                            error={isFieldHighlighted(idx, 'nationalityIso3')}
                            searchable
                            clearable
                          />
                        </FormField>

                        <FormField
                          label={t('dobLabel')}
                          htmlFor={`shared-guest-dob-${idx}`}
                          error={rowErr?.dob}
                        >
                          <DatePicker
                            id={`shared-guest-dob-${idx}`}
                            value={row.dob}
                            onValueChange={(val) => updateRow(idx, 'dob', val)}
                            locale={locale}
                            error={Boolean(rowErr?.dob) || isFieldHighlighted(idx, 'dob')}
                          />
                        </FormField>

                        <FormField label={t('idTypeLabel')} htmlFor={`shared-guest-id-type-${idx}`}>
                          <Select
                            id={`shared-guest-id-type-${idx}`}
                            options={idTypeOptions}
                            value={row.idType}
                            onValueChange={(val) => updateRow(idx, 'idType', val)}
                            placeholder={t('selectPlaceholder')}
                            error={isFieldHighlighted(idx, 'idType')}
                            clearable
                          />
                        </FormField>

                        <FormField
                          label={t('idNumberLabel')}
                          htmlFor={`shared-guest-id-number-${idx}`}
                        >
                          <Input
                            id={`shared-guest-id-number-${idx}`}
                            data-testid={`guest-id-number-${idx}`}
                            placeholder={t('idNumberPlaceholder')}
                            value={row.idNumber}
                            onChange={(e) => updateRow(idx, 'idNumber', e.target.value)}
                            error={isFieldHighlighted(idx, 'idNumber')}
                          />
                        </FormField>

                        <FormField label={t('phoneLabel')} htmlFor={`shared-guest-phone-${idx}`}>
                          <Input
                            id={`shared-guest-phone-${idx}`}
                            placeholder={t('phonePlaceholder')}
                            value={row.phone}
                            onChange={(e) => updateRow(idx, 'phone', e.target.value)}
                          />
                        </FormField>

                        <FormField
                          label={t('emailLabel')}
                          htmlFor={`shared-guest-email-${idx}`}
                          error={rowErr?.email}
                        >
                          <Input
                            id={`shared-guest-email-${idx}`}
                            type="email"
                            placeholder={t('emailPlaceholder')}
                            value={row.email}
                            onChange={(e) => updateRow(idx, 'email', e.target.value)}
                            error={Boolean(rowErr?.email)}
                          />
                        </FormField>
                      </div>

                      <div className="space-y-3 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[var(--text-sm)] font-semibold text-[var(--color-text)]">
                            <FileCheck2
                              className="h-4 w-4 text-[var(--color-brand)]"
                              aria-hidden="true"
                            />
                            <span>
                              {features.residence ? t('residenceTitle') : t('residenceTitleGeneric')}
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
                              htmlFor={`shared-guest-province-${idx}`}
                            >
                              <Input
                                id={`shared-guest-province-${idx}`}
                                placeholder={t('provincePlaceholder')}
                                value={row.province}
                                onChange={(e) => updateRow(idx, 'province', e.target.value)}
                                error={isFieldHighlighted(idx, 'province')}
                              />
                            </FormField>
                            <FormField
                              label={t('wardLabel')}
                              htmlFor={`shared-guest-ward-${idx}`}
                            >
                              <Input
                                id={`shared-guest-ward-${idx}`}
                                placeholder={t('wardPlaceholder')}
                                value={row.ward}
                                onChange={(e) => updateRow(idx, 'ward', e.target.value)}
                                error={isFieldHighlighted(idx, 'ward')}
                              />
                            </FormField>
                            <FormField
                              label={t('addressLineLabel')}
                              htmlFor={`shared-guest-address-${idx}`}
                            >
                              <Input
                                id={`shared-guest-address-${idx}`}
                                placeholder={t('addressLinePlaceholder')}
                                value={row.addressLine}
                                onChange={(e) => updateRow(idx, 'addressLine', e.target.value)}
                                error={isFieldHighlighted(idx, 'addressLine')}
                              />
                            </FormField>
                          </div>
                        ) : null}

                        {isForeigner || showAllF12 ? (
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            <FormField
                              label={t('visaTypeLabel')}
                              htmlFor={`shared-guest-visa-type-${idx}`}
                            >
                              <Input
                                id={`shared-guest-visa-type-${idx}`}
                                placeholder={t('visaTypePlaceholder')}
                                value={row.visaType}
                                onChange={(e) => updateRow(idx, 'visaType', e.target.value)}
                                error={isFieldHighlighted(idx, 'visaType')}
                              />
                            </FormField>
                            <FormField
                              label={t('visaNumberLabel')}
                              htmlFor={`shared-guest-visa-num-${idx}`}
                            >
                              <Input
                                id={`shared-guest-visa-num-${idx}`}
                                placeholder={t('visaNumberPlaceholder')}
                                value={row.visaNumber}
                                onChange={(e) => updateRow(idx, 'visaNumber', e.target.value)}
                                error={isFieldHighlighted(idx, 'visaNumber')}
                              />
                            </FormField>
                            <FormField
                              label={t('entryDateLabel')}
                              htmlFor={`shared-guest-entry-date-${idx}`}
                              error={rowErr?.entryDate}
                            >
                              <DatePicker
                                id={`shared-guest-entry-date-${idx}`}
                                value={row.entryDate}
                                onValueChange={(val) => updateRow(idx, 'entryDate', val)}
                                locale={locale}
                                error={
                                  Boolean(rowErr?.entryDate) ||
                                  isFieldHighlighted(idx, 'entryDate')
                                }
                              />
                            </FormField>
                            <FormField
                              label={t('entryPortLabel')}
                              htmlFor={`shared-guest-entry-port-${idx}`}
                            >
                              <Input
                                id={`shared-guest-entry-port-${idx}`}
                                placeholder={t('entryPortPlaceholder')}
                                value={row.entryPort}
                                onChange={(e) => updateRow(idx, 'entryPort', e.target.value)}
                                error={isFieldHighlighted(idx, 'entryPort')}
                              />
                            </FormField>
                            <FormField
                              label={t('entryPurposeLabel')}
                              htmlFor={`shared-guest-entry-purpose-${idx}`}
                            >
                              <Input
                                id={`shared-guest-entry-purpose-${idx}`}
                                placeholder={t('entryPurposePlaceholder')}
                                value={row.entryPurpose}
                                onChange={(e) => updateRow(idx, 'entryPurpose', e.target.value)}
                                error={isFieldHighlighted(idx, 'entryPurpose')}
                              />
                            </FormField>
                          </div>
                        ) : null}

                        <FormField label={t('guestNoteLabel')} htmlFor={`shared-guest-note-${idx}`}>
                          <Input
                            id={`shared-guest-note-${idx}`}
                            placeholder={t('guestNotePlaceholder')}
                            value={row.note}
                            onChange={(e) => updateRow(idx, 'note', e.target.value)}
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
  );
}
