'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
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
  FormField,
  HousekeepingBadge,
  Input,
  PageHeader,
  Select,
  formatDisplayDate,
  formatVnd,
  todayHotelIso,
  toast,
} from '@tpn/ui';
import {
  DoorOpen,
  ExternalLink,
  LogIn,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  useBulkCheckIns,
  useCheckInRoom,
  useRevertCheckInRoom,
  useStayRoomsFeed,
} from '@/lib/api';
import { getRoomStatusBadgeVariant } from '@/components/reservations/reservation-detail-helpers';
import {
  DirtyRoomWarningDialog,
  type DirtyRoomSummary,
} from './dirty-room-warning-dialog';
import { StayErrorBanner } from './stay-error-banner';
import {
  type EnrichedStayRow,
  STICKY_ACTION_CELL_CLASS,
  STICKY_ACTION_HEADER_CLASS,
  type StayErrorBannerModel,
  buildStayErrorModel,
  buildStayRoomRows,
  normalizeFilterText,
} from './stay-helpers';
import { StayRestoreConfirmDialog } from './stay-restore-confirm-dialog';

type CheckInViewMode = 'pending' | 'checkedInToday';

interface CheckInFilters {
  mode: CheckInViewMode;
  arrivalDate: string;
  roomQuery: string;
  guestQuery: string;
  groupQuery: string;
}

function collectDirtyRooms(rows: readonly EnrichedStayRow[]): DirtyRoomSummary[] {
  return rows
    .filter((r) => r.hkStatus === 'DIRTY' && Boolean(r.roomNumber))
    .map((r) => ({
      roomNumber: r.roomNumber!,
      roomClassCode: r.roomClassCode,
      hkStatus: r.hkStatus!,
    }));
}

export function CheckInListView() {
  const t = useTranslations('stays');
  const tPages = useTranslations('pages.checkIn');
  const tNav = useTranslations('nav.items');
  const tDetail = useTranslations('reservations.detail');
  const tErrors = useTranslations('apiErrors');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  const [todayIso] = React.useState(() => todayHotelIso());
  const [draft, setDraft] = React.useState<CheckInFilters>({
    mode: 'pending',
    arrivalDate: todayIso,
    roomQuery: '',
    guestQuery: '',
    groupQuery: '',
  });
  const [applied, setApplied] = React.useState<CheckInFilters>(draft);
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [errorBanner, setErrorBanner] = React.useState<StayErrorBannerModel | null>(null);

  const [dirtyDialogState, setDirtyDialogState] = React.useState<{
    dirtyRooms: DirtyRoomSummary[];
    pendingTarget: { type: 'single'; row: EnrichedStayRow } | { type: 'bulk'; ids: string[] };
  } | null>(null);

  const [revertTarget, setRevertTarget] = React.useState<EnrichedStayRow | null>(null);

  const feedQuery = useStayRoomsFeed({
    mode: applied.mode === 'pending' ? 'arrivals' : 'in-house',
    date: applied.mode === 'pending' && applied.arrivalDate ? applied.arrivalDate : todayIso,
  });

  const checkInMutation = useCheckInRoom();
  const bulkCheckInsMutation = useBulkCheckIns();
  const revertCheckInMutation = useRevertCheckInRoom(revertTarget?.reservationId);

  const allRows = React.useMemo(
    () => buildStayRoomRows(feedQuery.data),
    [feedQuery.data],
  );

  const filteredRows = React.useMemo(() => {
    const roomNeedle = normalizeFilterText(applied.roomQuery);
    const guestNeedle = normalizeFilterText(applied.guestQuery);
    const groupNeedle = normalizeFilterText(applied.groupQuery);

    return allRows.filter((row) => {
      if (applied.mode === 'pending') {
        if (row.status !== 'CONFIRMED' && row.status !== 'TENTATIVE') {
          return false;
        }
      } else if (row.status !== 'IN_HOUSE') {
        return false;
      }

      if (roomNeedle) {
        const roomHaystack = normalizeFilterText(`${row.roomNumber ?? ''} ${row.roomClassCode}`);
        if (!roomHaystack.includes(roomNeedle)) return false;
      }

      if (guestNeedle) {
        const guestHaystack = normalizeFilterText(row.guestName ?? '');
        if (!guestHaystack.includes(guestNeedle)) return false;
      }

      if (groupNeedle) {
        const groupHaystack = normalizeFilterText(
          `${row.code} ${row.groupCode ?? ''} ${row.groupName ?? ''}`,
        );
        if (!groupHaystack.includes(groupNeedle)) return false;
      }

      return true;
    });
  }, [allRows, applied]);

  const rowById = React.useMemo(
    () => new Map(filteredRows.map((r) => [r.reservationRoomId, r])),
    [filteredRows],
  );

  const activeSelectedIds = React.useMemo(
    () => selectedIds.filter((id) => rowById.has(id)),
    [rowById, selectedIds],
  );

  const executeSingleCheckIn = React.useCallback(
    async (row: EnrichedStayRow) => {
      setErrorBanner(null);
      try {
        await checkInMutation.mutateAsync(row.reservationRoomId);
        setSelectedIds((prev) => prev.filter((id) => id !== row.reservationRoomId));
        toast({
          title: t('checkIn.singleSuccess', { room: row.roomNumber ?? row.roomClassCode }),
          variant: 'success',
        });
      } catch (err) {
        const model = buildStayErrorModel({
          error: err,
          tErrors,
          context: 'stay',
          locale,
          fallbackReservationId: row.reservationId,
          fallbackReservationRoomId: row.reservationRoomId,
          fallbackRoomLabel: row.roomNumber ?? row.roomClassCode,
          fallbackReservationCode: row.code,
          rowsLookup: allRows,
        });
        setErrorBanner(model);
        toast({ title: model.message, variant: 'danger' });
      }
    },
    [allRows, checkInMutation, locale, t, tErrors],
  );

  const executeBulkCheckIn = async (ids: string[]) => {
    if (ids.length === 0) return;
    setErrorBanner(null);
    try {
      const res = await bulkCheckInsMutation.mutateAsync({ reservationRoomIds: ids });
      setSelectedIds([]);
      toast({
        title: t('checkIn.bulkSuccess', { count: res.items.length }),
        variant: 'success',
      });
    } catch (err) {
      const model = buildStayErrorModel({
        error: err,
        tErrors,
        context: 'stay',
        locale,
        rowsLookup: allRows,
      });
      setErrorBanner(model);
      toast({ title: model.message, variant: 'danger' });
    }
  };

  const requestSingleCheckIn = React.useCallback(
    (row: EnrichedStayRow) => {
      const dirtyRooms = collectDirtyRooms([row]);
      if (dirtyRooms.length > 0) {
        setDirtyDialogState({
          dirtyRooms,
          pendingTarget: { type: 'single', row },
        });
        return;
      }
      void executeSingleCheckIn(row);
    },
    [executeSingleCheckIn],
  );

  const requestBulkCheckIn = () => {
    if (activeSelectedIds.length === 0) return;
    const selectedRows = activeSelectedIds
      .map((id) => rowById.get(id))
      .filter((r): r is EnrichedStayRow => Boolean(r));
    const dirtyRooms = collectDirtyRooms(selectedRows);
    if (dirtyRooms.length > 0) {
      setDirtyDialogState({
        dirtyRooms,
        pendingTarget: { type: 'bulk', ids: activeSelectedIds },
      });
      return;
    }
    void executeBulkCheckIn(activeSelectedIds);
  };

  const handleConfirmDirtyCheckIn = async () => {
    if (!dirtyDialogState) return;
    const pending = dirtyDialogState.pendingTarget;
    setDirtyDialogState(null);
    if (pending.type === 'single') {
      await executeSingleCheckIn(pending.row);
    } else {
      await executeBulkCheckIn(pending.ids);
    }
  };

  const handleConfirmRevert = async () => {
    if (!revertTarget) return;
    setErrorBanner(null);
    try {
      await revertCheckInMutation.mutateAsync(revertTarget.reservationRoomId);
      toast({
        title: t('checkIn.revertSuccess', {
          room: revertTarget.roomNumber ?? revertTarget.roomClassCode,
        }),
        variant: 'success',
      });
      setRevertTarget(null);
    } catch (err) {
      const model = buildStayErrorModel({
        error: err,
        tErrors,
        context: 'stay',
        locale,
        fallbackReservationId: revertTarget.reservationId,
        fallbackReservationRoomId: revertTarget.reservationRoomId,
        rowsLookup: allRows,
      });
      setRevertTarget(null);
      setErrorBanner(model);
      toast({ title: model.message, variant: 'danger' });
    }
  };

  const handleApplyFilters = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    setSelectedIds([]);
    setApplied({ ...draft });
  };

  const handleResetFilters = () => {
    const clean: CheckInFilters = {
      mode: 'pending',
      arrivalDate: todayIso,
      roomQuery: '',
      guestQuery: '',
      groupQuery: '',
    };
    setDraft(clean);
    setApplied(clean);
    setSelectedIds([]);
    setErrorBanner(null);
  };

  const columns = React.useMemo<readonly DataTableColumn<EnrichedStayRow>[]>(
    () =>
      (
        [
          {
            id: 'index',
            header: t('columns.index'),
            align: 'center',
            cell: (_row, idx) => (
              <span className="font-[var(--font-mono)] text-xs text-[var(--color-text-muted)]">
                {idx + 1}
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
            id: 'group',
            header: t('columns.group'),
            cell: (row) =>
              row.groupName || row.groupCode ? (
                <div
                  className="max-w-[90px] truncate text-xs"
                  title={row.groupName ?? row.groupCode ?? undefined}
                >
                  {row.groupName ? <div className="font-medium truncate">{row.groupName}</div> : null}
                  {row.groupCode ? (
                    <div className="font-[var(--font-mono)] text-[var(--color-text-muted)]">
                      {row.groupCode}
                    </div>
                  ) : null}
                </div>
              ) : (
                <span className="text-xs text-[var(--color-text-muted)]">—</span>
              ),
          },
          {
            id: 'room',
            header: t('columns.room'),
            cell: (row) => (
              <div className="flex items-center gap-1 whitespace-nowrap">
                {row.roomNumber ? (
                  <Badge variant="success" size="sm" className="font-[var(--font-mono)]">
                    {row.roomNumber}
                  </Badge>
                ) : (
                  <Badge variant="warning" size="sm">
                    {t('common.noRoomAssigned')}
                  </Badge>
                )}
                <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
                  {row.roomClassCode}
                </Badge>
                {row.hkStatus ? (
                  <HousekeepingBadge status={row.hkStatus} locale={locale} size="sm" />
                ) : null}
              </div>
            ),
          },
          {
            id: 'arrival',
            header: t('columns.arrival'),
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {formatDisplayDate(row.arrivalAt)}
              </span>
            ),
          },
          {
            id: 'departure',
            header: t('columns.departure'),
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {formatDisplayDate(row.departureAt)}
              </span>
            ),
          },
          {
            id: 'nights',
            header: t('columns.nights'),
            align: 'center',
            accessorKey: 'nights',
          },
          {
            id: 'guest',
            header: t('columns.guest'),
            cell: (row) =>
              row.guestName ? (
                <span className="block max-w-[100px] truncate" title={row.guestName}>
                  {row.guestName}
                </span>
              ) : (
                <span className="text-[var(--color-text-muted)]">—</span>
              ),
          },
          {
            id: 'company',
            header: t('columns.company'),
            cell: (row) =>
              row.companyName ? (
                <span className="block max-w-[85px] truncate" title={row.companyName}>
                  {row.companyName}
                </span>
              ) : (
                <span className="text-[var(--color-text-muted)]">—</span>
              ),
          },
          {
            id: 'nightlyRate',
            header: t('columns.nightlyRate'),
            align: 'right',
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {row.nightlyRateVnd != null ? formatVnd(row.nightlyRateVnd) : '—'}
              </span>
            ),
          },
          {
            id: 'totalVnd',
            header: t('columns.totalVnd'),
            align: 'right',
            cell: (row) => (
              <span className="font-[var(--font-mono)] font-semibold whitespace-nowrap tabular-nums">
                {formatVnd(row.totalVnd)} ₫
              </span>
            ),
          },
          {
            id: 'depositVnd',
            header: t('columns.depositVnd'),
            align: 'right',
            cell: (row) => (
              <span className="font-[var(--font-mono)] text-xs whitespace-nowrap tabular-nums">
                {formatVnd(row.depositVnd)} ₫
              </span>
            ),
          },
          {
            id: 'remainingVnd',
            header: t('columns.remainingVnd'),
            align: 'right',
            cell: (row) => (
              <span className="font-[var(--font-mono)] font-semibold whitespace-nowrap tabular-nums text-[var(--color-brand-700)]">
                {formatVnd(row.remainingVnd)} ₫
              </span>
            ),
          },
          {
            id: 'currency',
            header: t('columns.currency'),
            align: 'center',
            accessorKey: 'currency',
          },
          {
            id: 'status',
            header: t('columns.status'),
            cell: (row) => (
              <Badge variant={getRoomStatusBadgeVariant(row.status)} size="sm" className="whitespace-nowrap">
                {tDetail(`statuses.${row.status}`)}
              </Badge>
            ),
          },
          {
            id: 'note',
            header: t('columns.note'),
            cell: (row) => (
              <span className="block max-w-[75px] truncate text-xs text-[var(--color-text-muted)]" title={row.note ?? undefined}>
                {row.note ?? '—'}
              </span>
            ),
          },
          {
            id: 'actions',
            header: t('columns.actions'),
            align: 'right',
            headerClassName: STICKY_ACTION_HEADER_CLASS,
            cellClassName: STICKY_ACTION_CELL_CLASS,
            cell: (row) => (
              <div className="flex items-center justify-end gap-1 whitespace-nowrap">
                {row.status === 'CONFIRMED' && row.roomId ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="primary"
                    loading={checkInMutation.isPending}
                    onClick={() => requestSingleCheckIn(row)}
                    leftIcon={<LogIn className="h-3 w-3" aria-hidden="true" />}
                    data-testid={`checkin-row-btn-${row.reservationRoomId}`}
                  >
                    {t('checkIn.checkInOne')}
                  </Button>
                ) : row.status === 'CONFIRMED' && !row.roomId ? (
                  <Button asChild size="xs" variant="outline">
                    <Link href={`/reservations/${row.reservationId}?tab=assign`}>
                      <DoorOpen className="h-3 w-3" aria-hidden="true" />
                      <span>{t('checkIn.assignRoomLink')}</span>
                    </Link>
                  </Button>
                ) : row.status === 'TENTATIVE' ? (
                  <Button asChild size="xs" variant="outline">
                    <Link href={`/reservations/${row.reservationId}?tab=stay`}>
                      <span>{t('checkIn.confirmDetailLink')}</span>
                    </Link>
                  </Button>
                ) : row.status === 'IN_HOUSE' ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setRevertTarget(row)}
                    leftIcon={<RotateCcw className="h-3 w-3" aria-hidden="true" />}
                    data-testid={`revert-checkin-row-btn-${row.reservationRoomId}`}
                  >
                    {t('checkIn.revertOne')}
                  </Button>
                ) : null}

                <Button
                  asChild
                  size="xs"
                  variant="ghost"
                  data-testid={`checkin-detail-link-${row.reservationRoomId}`}
                >
                  <Link href={`/reservations/${row.reservationId}?tab=guests&roomId=${row.reservationRoomId}`}>
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    <span>{t('common.goToDetail')}</span>
                  </Link>
                </Button>
              </div>
            ),
          },
        ] satisfies DataTableColumn<EnrichedStayRow>[]
      ).map((col) =>
        col.id === 'actions'
          ? col
          : {
              ...col,
              headerClassName: 'px-1',
              cellClassName: 'px-1',
            },
      ),
    [checkInMutation.isPending, locale, requestSingleCheckIn, t, tDetail],
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: tNav('checkIn') },
        ]}
        badge={
          <Badge variant="brand" data-testid="checkin-count-badge">
            {t('checkIn.summaryCount', { count: filteredRows.length })}
          </Badge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {applied.mode === 'pending' && activeSelectedIds.length > 0 ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={bulkCheckInsMutation.isPending}
                onClick={requestBulkCheckIn}
                leftIcon={<LogIn className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="bulk-checkin-submit"
              >
                {t('checkIn.checkInSelected', { count: activeSelectedIds.length })}
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void feedQuery.refetch()}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {t('common.refresh')}
            </Button>
          </div>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 px-4 py-4 sm:px-5">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-[var(--text-md)]">{t('checkIn.applyFilter')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleApplyFilters} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <FormField label={t('checkIn.modeLabel')} htmlFor="ci-mode">
                  <Select
                    id="ci-mode"
                    value={draft.mode}
                    onValueChange={(val) => {
                      const nextMode = (val ?? 'pending') as CheckInViewMode;
                      const next = { ...draft, mode: nextMode };
                      setDraft(next);
                      setApplied(next);
                      setSelectedIds([]);
                      setErrorBanner(null);
                    }}
                    options={[
                      { value: 'pending', label: t('checkIn.modePending') },
                      { value: 'checkedInToday', label: t('checkIn.modeCheckedInToday') },
                    ]}
                  />
                </FormField>

                <FormField label={t('checkIn.arrivalDate')} htmlFor="ci-arrival-date">
                  <div className="flex items-center gap-1.5">
                    <DatePicker
                      id="ci-arrival-date"
                      value={draft.arrivalDate || null}
                      onValueChange={(v) => setDraft((p) => ({ ...p, arrivalDate: v ?? '' }))}
                      locale={locale}
                      disabled={draft.mode === 'checkedInToday'}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={draft.mode === 'checkedInToday'}
                      onClick={() => setDraft((p) => ({ ...p, arrivalDate: todayIso }))}
                    >
                      {t('checkIn.todayBtn')}
                    </Button>
                  </div>
                </FormField>

                <FormField label={t('checkIn.roomFilter')} htmlFor="ci-room-filter">
                  <Input
                    id="ci-room-filter"
                    data-testid="checkin-room-filter"
                    value={draft.roomQuery}
                    onChange={(e) => setDraft((p) => ({ ...p, roomQuery: e.target.value }))}
                    placeholder={t('checkIn.roomPlaceholder')}
                  />
                </FormField>

                <FormField label={t('checkIn.guestFilter')} htmlFor="ci-guest-filter">
                  <Input
                    id="ci-guest-filter"
                    data-testid="checkin-guest-filter"
                    value={draft.guestQuery}
                    onChange={(e) => setDraft((p) => ({ ...p, guestQuery: e.target.value }))}
                    placeholder={t('checkIn.guestPlaceholder')}
                  />
                </FormField>

                <FormField label={t('checkIn.groupFilter')} htmlFor="ci-group-filter">
                  <Input
                    id="ci-group-filter"
                    data-testid="checkin-group-filter"
                    value={draft.groupQuery}
                    onChange={(e) => setDraft((p) => ({ ...p, groupQuery: e.target.value }))}
                    placeholder={t('checkIn.groupPlaceholder')}
                  />
                </FormField>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  {activeSelectedIds.length > 0 ? (
                    <Badge variant="brand" data-testid="checkin-selected-badge">
                      {t('common.selectedCount', { count: activeSelectedIds.length })}
                    </Badge>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleResetFilters}
                    data-testid="checkin-reset-filter"
                  >
                    {t('checkIn.resetFilter')}
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={feedQuery.isFetching}
                    leftIcon={<Search className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="checkin-apply-filter"
                  >
                    {t('checkIn.applyFilter')}
                  </Button>
                </div>
              </div>
            </form>
          </CardContent>
        </Card>

        {errorBanner ? <StayErrorBanner error={errorBanner} testId="checkin-error-banner" /> : null}

        <DataTable
          dense
          stickyHeader
          selectable={applied.mode === 'pending'}
          selectedRowIds={activeSelectedIds}
          onSelectedRowIdsChange={setSelectedIds}
          loading={feedQuery.isLoading}
          data={filteredRows}
          columns={columns}
          getRowId={(row) => row.reservationRoomId}
          emptyTitle={
            applied.mode === 'pending'
              ? t('checkIn.emptyPendingTitle')
              : t('checkIn.emptyCheckedInTitle')
          }
          emptyDescription={
            applied.mode === 'pending'
              ? t('checkIn.emptyPendingDesc')
              : t('checkIn.emptyCheckedInDesc')
          }
        />
      </div>

      <DirtyRoomWarningDialog
        open={Boolean(dirtyDialogState)}
        onOpenChange={(open) => !open && setDirtyDialogState(null)}
        dirtyRooms={dirtyDialogState?.dirtyRooms ?? []}
        loading={checkInMutation.isPending || bulkCheckInsMutation.isPending}
        onConfirm={() => void handleConfirmDirtyCheckIn()}
      />

      <StayRestoreConfirmDialog
        open={Boolean(revertTarget)}
        onOpenChange={(open) => !open && setRevertTarget(null)}
        mode="revert"
        roomLabel={revertTarget?.roomNumber ?? revertTarget?.roomClassCode}
        reservationCode={revertTarget?.code}
        loading={revertCheckInMutation.isPending}
        onConfirm={() => void handleConfirmRevert()}
      />
    </div>
  );
}
