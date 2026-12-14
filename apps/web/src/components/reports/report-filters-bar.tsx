'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { Company, ReportName } from '@tpn/contracts';
import {
  Button,
  Card,
  CardContent,
  DatePicker,
  FormField,
  Input,
  Select,
  type SelectOption,
  cn,
} from '@tpn/ui';
import { AlertCircle, RotateCcw, Search } from 'lucide-react';
import {
  REPORT_META_BY_SLUG,
  type ReportFilterState,
  type ReportFilterValidationError,
} from './report-registry';

export interface ReportFiltersBarProps {
  slug: ReportName;
  draft: ReportFilterState;
  locale: 'vi' | 'en';
  companies: readonly Company[];
  validationError: ReportFilterValidationError | null;
  onDraftChange: (patch: Partial<ReportFilterState>) => void;
  onSubmit: () => void;
  onReset: () => void;
}

const MONTH_NUMBERS = [
  '01',
  '02',
  '03',
  '04',
  '05',
  '06',
  '07',
  '08',
  '09',
  '10',
  '11',
  '12',
] as const;

export function ReportFiltersBar({
  slug,
  draft,
  locale,
  companies,
  validationError,
  onDraftChange,
  onSubmit,
  onReset,
}: ReportFiltersBarProps) {
  const t = useTranslations('reports.filters');
  const meta = REPORT_META_BY_SLUG[slug];

  const [selectedYear, selectedMonth] = React.useMemo(() => {
    const [y = '2026', m = '12'] = draft.month.split('-');
    return [y, m];
  }, [draft.month]);

  const monthOptions = React.useMemo<SelectOption[]>(
    () =>
      MONTH_NUMBERS.map((m) => ({
        value: m,
        label: t('monthOption', { month: Number(m) }),
      })),
    [t],
  );

  const yearOptions = React.useMemo<SelectOption[]>(() => {
    const center = Number.parseInt(selectedYear, 10) || 2026;
    const years = new Set<number>();
    for (let y = 2020; y <= 2032; y += 1) years.add(y);
    for (let y = center - 3; y <= center + 3; y += 1) years.add(y);
    return Array.from(years)
      .sort((a, b) => a - b)
      .map((y) => ({ value: String(y), label: String(y) }));
  }, [selectedYear]);

  const companyOptions = React.useMemo<SelectOption[]>(
    () => [
      { value: 'ALL', label: t('allCompanies') },
      ...companies.map((c) => ({
        value: c.id,
        label: c.name,
        keywords: c.code,
      })),
    ],
    [companies, t],
  );

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  return (
    <Card data-testid="report-filters-card">
      <CardContent className="py-3.5">
        <form onSubmit={handleFormSubmit} noValidate className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            {meta.filterKind === 'singleDate' ? (
              <FormField label={t('dateLabel')} htmlFor="report-filter-date">
                <DatePicker
                  id="report-filter-date"
                  aria-label={t('dateLabel')}
                  locale={locale}
                  clearable={false}
                  value={draft.date}
                  onValueChange={(next) => {
                    if (next) onDraftChange({ date: next });
                  }}
                />
              </FormField>
            ) : null}

            {meta.filterKind === 'month' ? (
              <>
                <FormField label={t('monthLabel')} htmlFor="report-filter-month">
                  <Select
                    id="report-filter-month"
                    aria-label={t('monthLabel')}
                    options={monthOptions}
                    value={selectedMonth}
                    onValueChange={(val) => {
                      if (val) onDraftChange({ month: `${selectedYear}-${val}` });
                    }}
                  />
                </FormField>
                <FormField label={t('yearLabel')} htmlFor="report-filter-year">
                  <Select
                    id="report-filter-year"
                    aria-label={t('yearLabel')}
                    options={yearOptions}
                    value={selectedYear}
                    onValueChange={(val) => {
                      if (val) onDraftChange({ month: `${val}-${selectedMonth}` });
                    }}
                  />
                </FormField>
              </>
            ) : null}

            {meta.filterKind !== 'singleDate' && meta.filterKind !== 'month' ? (
              <>
                <FormField label={t('fromLabel')} htmlFor="report-filter-from">
                  <DatePicker
                    id="report-filter-from"
                    aria-label={t('fromLabel')}
                    locale={locale}
                    clearable={false}
                    value={draft.from}
                    onValueChange={(next) => {
                      if (next) onDraftChange({ from: next });
                    }}
                  />
                </FormField>
                <FormField label={t('toLabel')} htmlFor="report-filter-to">
                  <DatePicker
                    id="report-filter-to"
                    aria-label={t('toLabel')}
                    locale={locale}
                    clearable={false}
                    value={draft.to}
                    onValueChange={(next) => {
                      if (next) onDraftChange({ to: next });
                    }}
                  />
                </FormField>
              </>
            ) : null}

            {meta.supportsCompanyFilter ? (
              <FormField label={t('companyLabel')} htmlFor="report-filter-company">
                <Select
                  id="report-filter-company"
                  aria-label={t('companyLabel')}
                  searchable
                  options={companyOptions}
                  value={draft.companyId}
                  onValueChange={(val) => onDraftChange({ companyId: val ?? 'ALL' })}
                />
              </FormField>
            ) : null}

            {meta.filterKind === 'occupancy' ? (
              <FormField label={t('groupByLabel')}>
                <div
                  role="group"
                  aria-label={t('groupByLabel')}
                  className="inline-flex h-8 w-full rounded-[var(--radius-sm)] border border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] p-0.5"
                >
                  {(['day', 'month'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={draft.groupBy === mode}
                      data-testid={`report-groupby-${mode}`}
                      onClick={() => onDraftChange({ groupBy: mode })}
                      className={cn(
                        'flex-1 rounded-[var(--radius-xs)] px-2 text-xs font-semibold transition-colors cursor-pointer',
                        draft.groupBy === mode
                          ? 'bg-[var(--color-surface)] text-[var(--color-brand-700)] shadow-[var(--shadow-xs)]'
                          : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text)]',
                      )}
                    >
                      {mode === 'day' ? t('groupByDay') : t('groupByMonth')}
                    </button>
                  ))}
                </div>
              </FormField>
            ) : null}

            {meta.filterKind === 'guestsInHouse' ? (
              <>
                <FormField label={t('guestNameLabel')} htmlFor="report-filter-name">
                  <Input
                    id="report-filter-name"
                    data-testid="report-filter-name"
                    maxLength={200}
                    value={draft.name}
                    placeholder={t('guestNamePlaceholder')}
                    onChange={(e) => onDraftChange({ name: e.target.value })}
                  />
                </FormField>
                <FormField label={t('roomLabel')} htmlFor="report-filter-room">
                  <Input
                    id="report-filter-room"
                    data-testid="report-filter-room"
                    maxLength={30}
                    value={draft.room}
                    placeholder={t('roomPlaceholder')}
                    onChange={(e) => onDraftChange({ room: e.target.value })}
                  />
                </FormField>
                <FormField label={t('dobLabel')} htmlFor="report-filter-dob">
                  <DatePicker
                    id="report-filter-dob"
                    aria-label={t('dobLabel')}
                    locale={locale}
                    clearable
                    value={draft.dob || null}
                    onValueChange={(next) => onDraftChange({ dob: next ?? '' })}
                  />
                </FormField>
                <FormField label={t('arrivalDateLabel')} htmlFor="report-filter-arrival">
                  <DatePicker
                    id="report-filter-arrival"
                    aria-label={t('arrivalDateLabel')}
                    locale={locale}
                    clearable
                    value={draft.arrivalDate || null}
                    onValueChange={(next) => onDraftChange({ arrivalDate: next ?? '' })}
                  />
                </FormField>
                <FormField label={t('departureDateLabel')} htmlFor="report-filter-departure">
                  <DatePicker
                    id="report-filter-departure"
                    aria-label={t('departureDateLabel')}
                    locale={locale}
                    clearable
                    value={draft.departureDate || null}
                    onValueChange={(next) => onDraftChange({ departureDate: next ?? '' })}
                  />
                </FormField>
              </>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="min-h-[20px]">
              {validationError ? (
                <div
                  role="alert"
                  data-testid="report-filter-validation-error"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-danger-700)]"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{t(`validation.${validationError}`)}</span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="md"
                className="min-h-[44px]"
                data-testid="report-reset-filters-btn"
                leftIcon={<RotateCcw className="h-4 w-4" aria-hidden="true" />}
                onClick={onReset}
              >
                {t('resetBtn')}
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                className="min-h-[44px]"
                data-testid="report-apply-filters-btn"
                leftIcon={<Search className="h-4 w-4" aria-hidden="true" />}
              >
                {t('applyBtn')}
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
