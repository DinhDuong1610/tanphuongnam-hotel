'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  type ReservationSearchQuery,
  type ReservationSearchRow,
} from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  DataTable,
  type DataTableColumn,
  DatePicker,
  FormField,
  Input,
  PageHeader,
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
  toast,
} from '@tpn/ui';
import {
  BedDouble,
  CalendarPlus,
  Download,
  DoorOpen,
  ExternalLink,
  RotateCcw,
  Search,
  Users,
} from 'lucide-react';
import type { z } from 'zod';
import { useAppLocale } from '@/i18n/locale-provider';
import { isApiClientError, useReservationsSearch } from '@/lib/api';
import { AvailabilityDialog } from './availability-panel';
import { getRoomStatusBadgeVariant } from './reservation-detail-helpers';

type SearchRow = z.infer<typeof ReservationSearchRow>;
type SearchStateValue = NonNullable<z.infer<typeof ReservationSearchQuery>['state']>[number];

const SEARCH_STATES: readonly SearchStateValue[] = [
  'UNASSIGNED',
  'ASSIGNED',
  'CHECKED_OUT',
  'CANCELLED',
];

interface SearchFilterDraft {
  arrivalFrom: string;
  arrivalTo: string;
  departureFrom: string;
  departureTo: string;
  createdFrom: string;
  createdTo: string;
  code: string;
  groupCode: string;
  groupName: string;
  guestName: string;
  bookerName: string;
  states: SearchStateValue[];
}

function emptyFilters(): SearchFilterDraft {
  return {
    arrivalFrom: '',
    arrivalTo: '',
    departureFrom: '',
    departureTo: '',
    createdFrom: '',
    createdTo: '',
    code: '',
    groupCode: '',
    groupName: '',
    guestName: '',
    bookerName: '',
    states: [],
  };
}

function csvCell(val: string | number | boolean | null | undefined): string {
  const str = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function ReservationsSearchView() {
  const t = useTranslations('reservations.search');
  const tDetail = useTranslations('reservations.detail');
  const tPages = useTranslations('pages.reservations');
  const tNav = useTranslations('nav.items');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const [draft, setDraft] = React.useState<SearchFilterDraft>(emptyFilters);
  const [applied, setApplied] = React.useState<SearchFilterDraft>(emptyFilters);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [availabilityOpen, setAvailabilityOpen] = React.useState(false);

  const searchQueryParams = React.useMemo(
    () => ({
      arrivalFrom: applied.arrivalFrom || undefined,
      arrivalTo: applied.arrivalTo || undefined,
      departureFrom: applied.departureFrom || undefined,
      departureTo: applied.departureTo || undefined,
      createdFrom: applied.createdFrom || undefined,
      createdTo: applied.createdTo || undefined,
      code: applied.code || undefined,
      groupCode: applied.groupCode || undefined,
      groupName: applied.groupName || undefined,
      guestName: applied.guestName || undefined,
      bookerName: applied.bookerName || undefined,
      state: applied.states.length > 0 ? applied.states : undefined,
      page,
      pageSize,
    }),
    [applied, page, pageSize],
  );

  const searchQuery = useReservationsSearch(searchQueryParams);

  const toggleDraftState = (stateVal: SearchStateValue, checked: boolean) => {
    setDraft((prev) => {
      const nextStates = checked
        ? Array.from(new Set([...prev.states, stateVal]))
        : prev.states.filter((s) => s !== stateVal);
      return { ...prev, states: nextStates };
    });
  };

  const handleApplySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setApplied({ ...draft, states: [...draft.states] });
  };

  const handleResetFilters = () => {
    const clean = emptyFilters();
    setDraft(clean);
    setApplied(clean);
    setPage(1);
  };

  const handleExportCsv = () => {
    const rows = searchQuery.data?.items ?? [];
    if (rows.length === 0) return;

    const headers = [
      t('columns.index'),
      t('columns.code'),
      t('columns.groupCode'),
      t('columns.createdAt'),
      t('columns.createdBy'),
      t('columns.company'),
      t('columns.guestName'),
      t('columns.bookerName'),
      t('columns.arrival'),
      t('columns.departure'),
      t('columns.roomNumber'),
      t('columns.nights'),
      t('columns.priceVnd'),
      t('columns.totalVnd'),
      t('columns.status'),
      t('columns.deposit'),
      t('columns.currency'),
      t('columns.roomClass'),
      t('columns.note'),
    ];

    const lines = [headers.map(csvCell).join(',')];
    rows.forEach((row, idx) => {
      lines.push(
        [
          (page - 1) * pageSize + idx + 1,
          row.code,
          row.groupCode ?? '',
          formatDisplayDateTime(row.createdAt),
          row.createdBy,
          row.companyName ?? '',
          row.guestName ?? '',
          row.bookerName ?? '',
          formatDisplayDate(row.arrivalAt),
          formatDisplayDate(row.departureAt),
          row.roomNumber ?? t('unassignedTag'),
          row.nights,
          row.priceVnd,
          row.totalVnd,
          tDetail(`statuses.${row.status}`),
          row.hasDeposit ? t('hasDepositYes') : t('hasDepositNo'),
          row.currency,
          row.roomClassCode,
          row.note ?? '',
        ]
          .map(csvCell)
          .join(','),
      );
    });

    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reservations-page-${page}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast({ title: t('exportSuccessToast', { count: rows.length }), variant: 'success' });
  };

  const columns = React.useMemo<readonly DataTableColumn<SearchRow>[]>(
    () => [
      {
        id: 'index',
        header: t('columns.index'),
        align: 'center',
        cell: (_row, idx) => (
          <span className="font-[var(--font-mono)] text-xs text-[var(--color-text-muted)]">
            {(page - 1) * pageSize + idx + 1}
          </span>
        ),
      },
      {
        id: 'code',
        header: t('columns.code'),
        accessorKey: 'code',
        cell: (row) => (
          <Link
            href={`/reservations/${row.reservationId}`}
            className="inline-flex max-xl:min-h-[44px] max-xl:min-w-[44px] items-center font-[var(--font-mono)] font-bold text-[var(--color-brand-700)] hover:underline"
          >
            {row.code}
          </Link>
        ),
      },
      {
        id: 'groupCode',
        header: t('columns.groupCode'),
        accessorKey: 'groupCode',
        cell: (row) =>
          row.groupCode ? (
            <span className="font-[var(--font-mono)] text-xs">{row.groupCode}</span>
          ) : (
            '—'
          ),
      },
      {
        id: 'createdAt',
        header: t('columns.createdAt'),
        accessorKey: 'createdAt',
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
            {formatDisplayDateTime(row.createdAt)}
          </span>
        ),
      },
      {
        id: 'createdBy',
        header: t('columns.createdBy'),
        accessorKey: 'createdBy',
      },
      {
        id: 'companyName',
        header: t('columns.company'),
        accessorKey: 'companyName',
        cell: (row) => row.companyName ?? '—',
      },
      {
        id: 'guestName',
        header: t('columns.guestName'),
        accessorKey: 'guestName',
        cell: (row) => row.guestName ?? '—',
      },
      {
        id: 'bookerName',
        header: t('columns.bookerName'),
        accessorKey: 'bookerName',
        cell: (row) => row.bookerName ?? '—',
      },
      {
        id: 'arrivalAt',
        header: t('columns.arrival'),
        accessorKey: 'arrivalAt',
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
            {formatDisplayDate(row.arrivalAt)}
          </span>
        ),
      },
      {
        id: 'departureAt',
        header: t('columns.departure'),
        accessorKey: 'departureAt',
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
            {formatDisplayDate(row.departureAt)}
          </span>
        ),
      },
      {
        id: 'roomNumber',
        header: t('columns.roomNumber'),
        accessorKey: 'roomNumber',
        align: 'center',
        cell: (row) =>
          row.roomNumber ? (
            <Badge variant="success" size="sm" className="font-[var(--font-mono)]">
              {row.roomNumber}
            </Badge>
          ) : (
            <Badge variant="warning" size="sm">
              {t('unassignedTag')}
            </Badge>
          ),
      },
      {
        id: 'nights',
        header: t('columns.nights'),
        align: 'center',
        accessorKey: 'nights',
      },
      {
        id: 'priceVnd',
        header: t('columns.priceVnd'),
        align: 'right',
        accessorKey: 'priceVnd',
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
            {formatVnd(row.priceVnd)}
          </span>
        ),
      },
      {
        id: 'totalVnd',
        header: t('columns.totalVnd'),
        align: 'right',
        accessorKey: 'totalVnd',
        cell: (row) => (
          <span className="font-[var(--font-mono)] font-semibold whitespace-nowrap tabular-nums">
            {formatVnd(row.totalVnd)} ₫
          </span>
        ),
      },
      {
        id: 'status',
        header: t('columns.status'),
        accessorKey: 'status',
        cell: (row) => (
          <Badge variant={getRoomStatusBadgeVariant(row.status)} size="sm">
            {tDetail(`statuses.${row.status}`)}
          </Badge>
        ),
      },
      {
        id: 'hasDeposit',
        header: t('columns.deposit'),
        align: 'center',
        accessorKey: 'hasDeposit',
        cell: (row) =>
          row.hasDeposit ? (
            <Badge variant="info" size="sm">
              {t('hasDepositYes')}
            </Badge>
          ) : (
            <span className="text-xs text-[var(--color-text-muted)]">{t('hasDepositNo')}</span>
          ),
      },
      {
        id: 'currency',
        header: t('columns.currency'),
        align: 'center',
        accessorKey: 'currency',
      },
      {
        id: 'roomClassCode',
        header: t('columns.roomClass'),
        accessorKey: 'roomClassCode',
        cell: (row) => (
          <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
            {row.roomClassCode}
          </Badge>
        ),
      },
      {
        id: 'note',
        header: t('columns.note'),
        accessorKey: 'note',
        cell: (row) => (
          <span className="block max-w-[160px] truncate text-xs text-[var(--color-text-muted)]">
            {row.note ?? '—'}
          </span>
        ),
      },
      {
        id: 'actions',
        header: t('columns.actions'),
        align: 'right',
        cell: (row) => (
          <div className="flex items-center justify-end gap-1">
            {!row.roomNumber &&
            row.status !== 'CANCELLED' &&
            row.status !== 'CHECKED_OUT' ? (
              <Button asChild size="xs" variant="outline">
                <Link href={`/reservations/${row.reservationId}?tab=assign`}>
                  <DoorOpen className="h-3 w-3" aria-hidden="true" />
                  <span>{t('assignAction')}</span>
                </Link>
              </Button>
            ) : null}
            <Button
              asChild
              size="xs"
              variant="ghost"
              data-testid={`open-detail-${row.reservationRoomId}`}
            >
              <Link href={`/reservations/${row.reservationId}`}>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                <span>{t('openDetail')}</span>
              </Link>
            </Button>
          </div>
        ),
      },
    ],
    [page, pageSize, t, tDetail],
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: tNav('reservations') },
        ]}
        badge={
          searchQuery.data ? (
            <Badge variant="brand" data-testid="search-total-badge">
              {t('totalFound', { total: searchQuery.data.total })}
            </Badge>
          ) : null
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAvailabilityOpen(true)}
              leftIcon={<BedDouble className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="open-availability-dialog"
            >
              {t('checkAvailabilityButton')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!searchQuery.data || searchQuery.data.items.length === 0}
              onClick={handleExportCsv}
              leftIcon={<Download className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {t('exportExcelButton')}
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/reservations/new?kind=individual">
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tNav('newIndividual')}</span>
              </Link>
            </Button>
            <Button asChild variant="primary" size="sm">
              <Link href="/reservations/new?kind=group">
                <Users className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tNav('newGroup')}</span>
              </Link>
            </Button>
          </div>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 py-4 sm:px-5">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-[var(--text-md)]">{t('filtersTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleApplySearch} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <FormField label={t('code')} htmlFor="srch-code">
                  <Input
                    id="srch-code"
                    data-testid="search-code-input"
                    value={draft.code}
                    onChange={(e) => setDraft((p) => ({ ...p, code: e.target.value }))}
                    placeholder={t('codePlaceholder')}
                  />
                </FormField>

                <FormField label={t('groupCode')} htmlFor="srch-group-code">
                  <Input
                    id="srch-group-code"
                    data-testid="search-group-code-input"
                    value={draft.groupCode}
                    onChange={(e) => setDraft((p) => ({ ...p, groupCode: e.target.value }))}
                    placeholder={t('groupCodePlaceholder')}
                  />
                </FormField>

                <FormField label={t('groupName')} htmlFor="srch-group-name">
                  <Input
                    id="srch-group-name"
                    data-testid="search-group-name-input"
                    value={draft.groupName}
                    onChange={(e) => setDraft((p) => ({ ...p, groupName: e.target.value }))}
                    placeholder={t('groupNamePlaceholder')}
                  />
                </FormField>

                <FormField label={t('guestName')} htmlFor="srch-guest-name">
                  <Input
                    id="srch-guest-name"
                    data-testid="search-guest-name-input"
                    value={draft.guestName}
                    onChange={(e) => setDraft((p) => ({ ...p, guestName: e.target.value }))}
                    placeholder={t('guestNamePlaceholder')}
                  />
                </FormField>

                <FormField label={t('bookerName')} htmlFor="srch-booker-name">
                  <Input
                    id="srch-booker-name"
                    value={draft.bookerName}
                    onChange={(e) => setDraft((p) => ({ ...p, bookerName: e.target.value }))}
                    placeholder={t('bookerNamePlaceholder')}
                  />
                </FormField>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                <FormField label={t('arrivalFrom')} htmlFor="srch-arr-from">
                  <DatePicker
                    id="srch-arr-from"
                    value={draft.arrivalFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, arrivalFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>
                <FormField label={t('arrivalTo')} htmlFor="srch-arr-to">
                  <DatePicker
                    id="srch-arr-to"
                    value={draft.arrivalTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, arrivalTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>
                <FormField label={t('departureFrom')} htmlFor="srch-dep-from">
                  <DatePicker
                    id="srch-dep-from"
                    value={draft.departureFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, departureFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>
                <FormField label={t('departureTo')} htmlFor="srch-dep-to">
                  <DatePicker
                    id="srch-dep-to"
                    value={draft.departureTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, departureTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>
                <FormField label={t('createdFrom')} htmlFor="srch-cre-from">
                  <DatePicker
                    id="srch-cre-from"
                    value={draft.createdFrom || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, createdFrom: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>
                <FormField label={t('createdTo')} htmlFor="srch-cre-to">
                  <DatePicker
                    id="srch-cre-to"
                    value={draft.createdTo || null}
                    onValueChange={(v) => setDraft((p) => ({ ...p, createdTo: v ?? '' }))}
                    locale={locale}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-3">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="text-xs font-semibold text-[var(--color-text-secondary)]">
                    {t('stateLabel')}:
                  </span>
                  {SEARCH_STATES.map((st) => (
                    <Checkbox
                      key={st}
                      id={`srch-state-${st}`}
                      data-testid={`search-state-${st}`}
                      label={t(`states.${st}`)}
                      checked={draft.states.includes(st)}
                      onCheckedChange={(checked) => toggleDraftState(st, checked === true)}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleResetFilters}
                    leftIcon={<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="search-reset-button"
                  >
                    {t('resetFilters')}
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={searchQuery.isFetching}
                    leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="search-submit-button"
                  >
                    {t('searchButton')}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {searchQuery.isError ? (
          <div
            role="alert"
            className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-4 py-3 text-[var(--text-sm)] text-[var(--color-danger-700)]"
          >
            <span>
              {isApiClientError(searchQuery.error)
                ? searchQuery.error.message
                : tCommon('retry')}
            </span>
            <Button type="button" size="xs" variant="outline" onClick={() => void searchQuery.refetch()}>
              {tCommon('retry')}
            </Button>
          </div>
        ) : null}

        <DataTable
          dense
          stickyHeader
          loading={searchQuery.isLoading}
          data={searchQuery.data?.items ?? []}
          columns={columns}
          getRowId={(row) => row.reservationRoomId}
          emptyTitle={t('emptyTitle')}
          emptyDescription={t('emptyDesc')}
          pagination={
            searchQuery.data
              ? {
                  page: searchQuery.data.page,
                  pageSize: searchQuery.data.pageSize,
                  total: searchQuery.data.total,
                  onPageChange: (nextPage) => setPage(nextPage),
                  pageSizeOptions: [10, 20, 50],
                  onPageSizeChange: (nextSize) => {
                    setPageSize(nextSize);
                    setPage(1);
                  },
                }
              : undefined
          }
        />
      </div>

      <AvailabilityDialog open={availabilityOpen} onOpenChange={setAvailabilityOpen} />
    </div>
  );
}
