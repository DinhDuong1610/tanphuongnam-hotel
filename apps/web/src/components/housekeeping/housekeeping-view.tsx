'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { HousekeepingStatus } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  HOUSEKEEPING_STATUS_META,
  PageHeader,
  Select,
  Skeleton,
  cn,
  formatDisplayDate,
  toHotelDayjs,
  toast,
} from '@tpn/ui';
import {
  BedDouble,
  CheckSquare,
  RefreshCw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  type HousekeepingRoomData,
  formatApiErrorMessage,
  isApiClientError,
  parseHousekeepingConflictDetails,
  useBulkSetHkStatus,
  useCatalog,
  useCleanFloor,
  useHousekeepingBoard,
  useSetRoomHkStatus,
} from '@/lib/api';
import { CleanFloorDialog } from './clean-floor-dialog';
import {
  HousekeepingConflictAlert,
  type HousekeepingErrorModel,
} from './housekeeping-conflict-alert';
import {
  HK_STATUS_ORDER,
  type HousekeepingFloorGroup,
  type HousekeepingOccupancy,
  OCCUPANCY_ORDER,
  countRoomsByHkStatus,
  countRoomsByOccupancy,
  groupRoomsByFloor,
  sortHousekeepingFloors,
} from './housekeeping-helpers';
import { HousekeepingRoomCard } from './housekeeping-room-card';
import { RoomStatusDialog } from './room-status-dialog';

export interface HousekeepingViewProps {
  autoRefreshMs?: number;
}

export function HousekeepingView({ autoRefreshMs = 20_000 }: HousekeepingViewProps) {
  const t = useTranslations('housekeeping');
  const tPages = useTranslations('pages.housekeeping');
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const { locale } = useAppLocale();

  const boardQuery = useHousekeepingBoard({}, { refetchInterval: autoRefreshMs });
  const catalogQuery = useCatalog();
  const setStatusMutation = useSetRoomHkStatus();
  const bulkStatusMutation = useBulkSetHkStatus();
  const cleanFloorMutation = useCleanFloor();

  const [floorFilter, setFloorFilter] = React.useState<string>('ALL');
  const [statusFilter, setStatusFilter] = React.useState<HousekeepingStatus | 'ALL'>('ALL');
  const [occupancyFilter, setOccupancyFilter] = React.useState<HousekeepingOccupancy | 'ALL'>(
    'ALL',
  );
  const [selectedRoomIds, setSelectedRoomIds] = React.useState<string[]>([]);
  const [bulkTargetStatus, setBulkTargetStatus] = React.useState<HousekeepingStatus>('CLEAN');

  const [editingRoom, setEditingRoom] = React.useState<HousekeepingRoomData | null>(null);
  const [cleanFloorTarget, setCleanFloorTarget] = React.useState<HousekeepingFloorGroup | null>(
    null,
  );
  const [cleanFloorError, setCleanFloorError] = React.useState<string | null>(null);
  const [pageError, setPageError] = React.useState<HousekeepingErrorModel | null>(null);

  const hiddenRoomIds = React.useMemo(
    () =>
      new Set(
        (catalogQuery.data?.rooms ?? [])
          .filter((room) => room.hidden)
          .map((room) => room.id),
      ),
    [catalogQuery.data?.rooms],
  );

  const allRooms = React.useMemo(
    () => (boardQuery.data?.rooms ?? []).filter((room) => !hiddenRoomIds.has(room.roomId)),
    [boardQuery.data?.rooms, hiddenRoomIds],
  );

  const roomById = React.useMemo(() => {
    const map = new Map<string, HousekeepingRoomData>();
    for (const room of allRooms) {
      map.set(room.roomId, room);
    }
    return map;
  }, [allRooms]);

  const availableFloors = React.useMemo(() => {
    const set = new Set<number>();
    for (const room of allRooms) {
      set.add(room.floor);
    }
    return sortHousekeepingFloors(Array.from(set));
  }, [allRooms]);

  // Keep status & occupancy counters accurate for the selected floor scope
  const floorScopedRooms = React.useMemo(() => {
    if (floorFilter === 'ALL') return allRooms;
    const targetFloor = Number(floorFilter);
    return allRooms.filter((r) => r.floor === targetFloor);
  }, [allRooms, floorFilter]);

  const statusCounts = React.useMemo(
    () => countRoomsByHkStatus(floorScopedRooms),
    [floorScopedRooms],
  );

  const occupancyCounts = React.useMemo(
    () => countRoomsByOccupancy(floorScopedRooms),
    [floorScopedRooms],
  );

  const filteredRooms = React.useMemo(() => {
    return floorScopedRooms.filter((room) => {
      if (statusFilter !== 'ALL' && room.hkStatus !== statusFilter) return false;
      if (occupancyFilter !== 'ALL' && room.occupancy !== occupancyFilter) return false;
      return true;
    });
  }, [floorScopedRooms, occupancyFilter, statusFilter]);

  const floorGroups = React.useMemo(() => groupRoomsByFloor(filteredRooms), [filteredRooms]);

  const activeSelectedIds = React.useMemo(
    () => selectedRoomIds.filter((id) => roomById.has(id)),
    [roomById, selectedRoomIds],
  );
  const selectedIdSet = React.useMemo(() => new Set(activeSelectedIds), [activeSelectedIds]);

  const hasActiveFilters =
    floorFilter !== 'ALL' || statusFilter !== 'ALL' || occupancyFilter !== 'ALL';

  const getFloorLabel = React.useCallback(
    (floor: number) =>
      floor === 0 ? t('filters.virtualFloorName') : t('filters.floorName', { floor }),
    [t],
  );

  const lastSyncedLabel = React.useMemo(() => {
    if (!boardQuery.dataUpdatedAt) return null;
    const formatted =
      toHotelDayjs(new Date(boardQuery.dataUpdatedAt).toISOString())?.format('HH:mm:ss') ?? null;
    return formatted ? t('lastSyncAt', { time: formatted }) : null;
  }, [boardQuery.dataUpdatedAt, t]);

  const isAnyMutating =
    setStatusMutation.isPending || bulkStatusMutation.isPending || cleanFloorMutation.isPending;

  const toggleSelectRoom = React.useCallback((roomId: string, checked: boolean) => {
    setSelectedRoomIds((prev) => {
      if (checked) {
        return prev.includes(roomId) ? prev : [...prev, roomId];
      }
      return prev.filter((id) => id !== roomId);
    });
  }, []);

  const toggleSelectFloor = React.useCallback((group: HousekeepingFloorGroup) => {
    const groupIds = group.rooms.map((r) => r.roomId);
    setSelectedRoomIds((prev) => {
      const prevSet = new Set(prev);
      const allSelected = groupIds.length > 0 && groupIds.every((id) => prevSet.has(id));
      if (allSelected) {
        const removeSet = new Set(groupIds);
        return prev.filter((id) => !removeSet.has(id));
      }
      return Array.from(new Set([...prev, ...groupIds]));
    });
  }, []);

  const handleQuickClean = async (room: HousekeepingRoomData) => {
    setPageError(null);
    try {
      await setStatusMutation.mutateAsync({
        roomId: room.roomId,
        input: { status: 'CLEAN' },
      });
      toast({
        title: t('card.quickCleanSuccess', { room: room.number }),
        variant: 'success',
      });
    } catch (err) {
      const reservations = isApiClientError(err)
        ? parseHousekeepingConflictDetails(err.details)
        : [];
      const message = formatApiErrorMessage(err, tErrors, {
        context: 'housekeeping',
        locale,
      });
      setPageError({ message, reservations });
      toast({ title: message, variant: 'danger' });
    }
  };

  const handleBulkApply = async () => {
    if (activeSelectedIds.length === 0) return;
    setPageError(null);
    try {
      const result = await bulkStatusMutation.mutateAsync({
        roomIds: activeSelectedIds,
        status: bulkTargetStatus,
      });
      setSelectedRoomIds([]);
      toast({
        title: t('bulk.successToast', { count: result.count }),
        variant: 'success',
      });
    } catch (err) {
      const reservations = isApiClientError(err)
        ? parseHousekeepingConflictDetails(err.details)
        : [];
      const message = formatApiErrorMessage(err, tErrors, {
        context: 'housekeeping',
        locale,
      });
      setPageError({ message, reservations });
      toast({ title: message, variant: 'danger' });
    }
  };

  const handleConfirmCleanFloor = async (floor: number) => {
    setPageError(null);
    setCleanFloorError(null);
    try {
      const result = await cleanFloorMutation.mutateAsync(floor);
      setCleanFloorTarget(null);
      setCleanFloorError(null);
      toast({
        title:
          result.count > 0
            ? t('floor.cleanFloorDoneToast', { count: result.count, floor })
            : t('floor.cleanFloorZeroToast', { floor }),
        variant: result.count > 0 ? 'success' : 'info',
      });
    } catch (err) {
      const message = formatApiErrorMessage(err, tErrors, {
        context: 'housekeeping',
        locale,
      });
      setCleanFloorError(message);
      toast({ title: message, variant: 'danger' });
    }
  };

  const resetFilters = () => {
    setFloorFilter('ALL');
    setStatusFilter('ALL');
    setOccupancyFilter('ALL');
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: tNav('groups.hotel') },
          { label: tPages('title') },
        ]}
        title={tPages('title')}
        description={tPages('description')}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            {boardQuery.data?.date ? (
              <Badge variant="info" className="font-[var(--font-mono)]">
                {t('boardDate', { date: formatDisplayDate(boardQuery.data.date) })}
              </Badge>
            ) : null}
            <Badge variant="outline" data-testid="hk-auto-refresh-badge">
              {lastSyncedLabel ?? t('autoRefreshLabel')}
            </Badge>
          </div>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="md"
            className="min-h-[44px]"
            data-testid="hk-refresh-btn"
            loading={boardQuery.isFetching}
            leftIcon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
            onClick={() => void boardQuery.refetch()}
          >
            {t('refreshBtn')}
          </Button>
        }
      />

      <div className="mx-auto w-full max-w-[1600px] space-y-4 p-4 sm:p-5">
        {/* Status Counters + Filters */}
        <Card data-testid="hk-filters-card">
          <CardContent className="space-y-3 py-3.5">
            {/* Status counters bar (touch-friendly >=44px chips) */}
            <div
              role="group"
              aria-label={t('dialog.statusLabel')}
              data-testid="hk-status-counters"
              className="flex flex-wrap items-center gap-2"
            >
              <button
                type="button"
                aria-pressed={statusFilter === 'ALL'}
                data-testid="hk-filter-status-ALL"
                onClick={() => setStatusFilter('ALL')}
                className={cn(
                  'inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
                  statusFilter === 'ALL'
                    ? 'border-[var(--color-brand)] bg-[var(--color-brand-50)] text-[var(--color-brand-800)] ring-2 ring-[var(--color-brand)]/25'
                    : 'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]',
                )}
              >
                <span>{t('filters.allStatuses')}</span>
                <span className="rounded-[var(--radius-xs)] bg-black/10 px-1.5 py-0.5 font-[var(--font-mono)] text-[11px] tabular-nums">
                  {statusCounts.total}
                </span>
              </button>

              {HK_STATUS_ORDER.map((status) => {
                const meta = HOUSEKEEPING_STATUS_META[status];
                const active = statusFilter === status;
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={active}
                    data-testid={`hk-filter-status-${status}`}
                    onClick={() => setStatusFilter(active ? 'ALL' : status)}
                    className={cn(
                      'inline-flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] border px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
                      meta.colorClass,
                      active && 'ring-2 ring-[var(--color-brand)] ring-offset-1 shadow-[var(--shadow-xs)]',
                    )}
                  >
                    <span>{t(`statuses.${status}`)}</span>
                    <span
                      data-testid={`hk-counter-${status}`}
                      className="rounded-[var(--radius-xs)] bg-black/10 px-1.5 py-0.5 font-[var(--font-mono)] text-[11px] tabular-nums"
                    >
                      {statusCounts.byStatus[status]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Floor + Occupancy selects + summary */}
            <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[var(--color-border-subtle)] pt-3">
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-48 space-y-1">
                  <label
                    htmlFor="hk-filter-floor"
                    className="block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    {t('filters.floorLabel')}
                  </label>
                  <Select
                    id="hk-filter-floor"
                    aria-label={t('filters.floorLabel')}
                    size="lg"
                    className="[&_button[role=combobox]]:min-h-[44px]"
                    value={floorFilter}
                    onValueChange={(val) => setFloorFilter(val ?? 'ALL')}
                    options={[
                      { value: 'ALL', label: t('filters.allFloors') },
                      ...availableFloors.map((floor) => ({
                        value: String(floor),
                        label: getFloorLabel(floor),
                      })),
                    ]}
                  />
                </div>

                <div className="w-56 space-y-1">
                  <label
                    htmlFor="hk-filter-occupancy"
                    className="block text-xs font-semibold text-[var(--color-text-secondary)]"
                  >
                    {t('filters.occupancyLabel')}
                  </label>
                  <Select
                    id="hk-filter-occupancy"
                    aria-label={t('filters.occupancyLabel')}
                    size="lg"
                    className="[&_button[role=combobox]]:min-h-[44px]"
                    value={occupancyFilter}
                    onValueChange={(val) =>
                      setOccupancyFilter((val as HousekeepingOccupancy | 'ALL') ?? 'ALL')
                    }
                    options={[
                      { value: 'ALL', label: `${t('filters.allOccupancies')} (${floorScopedRooms.length})` },
                      ...OCCUPANCY_ORDER.map((occ) => ({
                        value: occ,
                        label: `${t(`occupancy.${occ}`)} (${occupancyCounts[occ]})`,
                      })),
                    ]}
                  />
                </div>

                {hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    className="min-h-[44px]"
                    data-testid="hk-clear-filters-btn"
                    leftIcon={<X className="h-4 w-4" aria-hidden="true" />}
                    onClick={resetFilters}
                  >
                    {t('filters.clearFilters')}
                  </Button>
                ) : null}
              </div>

              <div className="text-xs font-medium text-[var(--color-text-secondary)]">
                {t('filters.matchingSummary', {
                  shown: filteredRooms.length,
                  total: allRooms.length,
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Conflict / error alert banner */}
        {pageError ? (
          <HousekeepingConflictAlert
            error={pageError}
            roomById={roomById}
            onDismiss={() => setPageError(null)}
            testId="hk-conflict-banner"
          />
        ) : null}

        {/* Sticky Bulk Action Bar */}
        {activeSelectedIds.length > 0 ? (
          <div
            data-testid="hk-bulk-bar"
            className="sticky top-14 z-30 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-brand-300)] bg-[var(--color-surface)] px-4 py-2.5 shadow-[var(--shadow-md)]"
          >
            <div className="flex items-center gap-2">
              <Badge variant="brand" className="font-semibold">
                {t('bulk.selectedCount', { count: activeSelectedIds.length })}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="w-52">
                <Select
                  id="hk-bulk-status-select"
                  aria-label={t('bulk.statusLabel')}
                  size="lg"
                  className="[&_button[role=combobox]]:min-h-[44px]"
                  value={bulkTargetStatus}
                  onValueChange={(val) => {
                    if (val) setBulkTargetStatus(val as HousekeepingStatus);
                  }}
                  options={HK_STATUS_ORDER.map((status) => ({
                    value: status,
                    label: t(`statuses.${status}`),
                  }))}
                />
              </div>
              <Button
                type="button"
                variant="primary"
                size="md"
                className="min-h-[44px]"
                loading={bulkStatusMutation.isPending}
                disabled={isAnyMutating}
                data-testid="hk-bulk-apply-btn"
                onClick={() => void handleBulkApply()}
              >
                {t('bulk.applyBtn', { count: activeSelectedIds.length })}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="md"
                className="min-h-[44px]"
                disabled={isAnyMutating}
                data-testid="hk-bulk-clear-btn"
                onClick={() => setSelectedRoomIds([])}
              >
                {t('bulk.clearBtn')}
              </Button>
            </div>
          </div>
        ) : null}

        {/* Board body */}
        {boardQuery.isPending ? (
          <div className="space-y-4" data-testid="hk-loading-skeleton">
            {Array.from({ length: 2 }).map((_, floorIdx) => (
              <Card key={floorIdx}>
                <CardContent className="space-y-3 py-4">
                  <Skeleton className="h-7 w-48" />
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {Array.from({ length: 4 }).map((__, cardIdx) => (
                      <Skeleton key={cardIdx} className="h-36 w-full" />
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : boardQuery.isError ? (
          <Card>
            <CardContent className="py-10">
              <EmptyState
                icon={<BedDouble className="h-6 w-6 text-[var(--color-danger-600)]" />}
                title={t('states.errorTitle')}
                description={formatApiErrorMessage(boardQuery.error, tErrors, {
                  context: 'housekeeping',
                  locale,
                })}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px]"
                    onClick={() => void boardQuery.refetch()}
                  >
                    {tCommon('retry')}
                  </Button>
                }
              />
            </CardContent>
          </Card>
        ) : floorGroups.length === 0 ? (
          <Card>
            <CardContent className="py-10">
              <EmptyState
                icon={<BedDouble className="h-6 w-6 text-[var(--color-text-muted)]" />}
                title={t('states.emptyTitle')}
                description={t('states.emptyDesc')}
                action={
                  hasActiveFilters ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px]"
                      onClick={resetFilters}
                    >
                      {t('filters.clearFilters')}
                    </Button>
                  ) : undefined
                }
              />
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-4" data-testid="hk-floors-list">
            {floorGroups.map((group) => {
              const allFloorRoomsSelected =
                group.rooms.length > 0 && group.rooms.every((r) => selectedIdSet.has(r.roomId));

              return (
                <section
                  key={group.floor}
                  data-testid={`hk-floor-section-${group.floor}`}
                  aria-label={getFloorLabel(group.floor)}
                  className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5 shadow-[var(--shadow-xs)] sm:p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--color-border-subtle)] pb-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[var(--text-lg)] font-bold text-[var(--color-text)]">
                        {getFloorLabel(group.floor)}
                      </h2>
                      <Badge variant="default" size="sm">
                        {t('floor.roomsCount', { count: group.totalCount })}
                      </Badge>
                      {group.cleanableRooms.length > 0 ? (
                        <Badge variant="warning" size="sm">
                          {t('floor.cleanableCount', { count: group.cleanableRooms.length })}
                        </Badge>
                      ) : null}
                      {group.lockedRooms.length > 0 ? (
                        <Badge variant="danger" size="sm">
                          {t('floor.lockedCount', { count: group.lockedRooms.length })}
                        </Badge>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="md"
                        className="min-h-[44px]"
                        data-testid={`hk-select-floor-${group.floor}`}
                        leftIcon={
                          allFloorRoomsSelected ? (
                            <CheckSquare className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                          ) : (
                            <Square className="h-4 w-4 text-[var(--color-text-muted)]" aria-hidden="true" />
                          )
                        }
                        onClick={() => toggleSelectFloor(group)}
                      >
                        {allFloorRoomsSelected ? t('floor.unselectAll') : t('floor.selectAll')}
                      </Button>

                      <Button
                        type="button"
                        variant="primary"
                        size="md"
                        className="min-h-[44px]"
                        disabled={group.cleanableRooms.length === 0 || isAnyMutating}
                        data-testid={`clean-floor-btn-${group.floor}`}
                        leftIcon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
                        onClick={() => {
                          setCleanFloorError(null);
                          setCleanFloorTarget(group);
                        }}
                      >
                        {t('floor.cleanFloorBtn', { count: group.cleanableRooms.length })}
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {group.rooms.map((room) => (
                      <HousekeepingRoomCard
                        key={room.roomId}
                        room={room}
                        selected={selectedIdSet.has(room.roomId)}
                        locale={locale}
                        isMutating={isAnyMutating}
                        onToggleSelect={toggleSelectRoom}
                        onQuickClean={(target) => void handleQuickClean(target)}
                        onOpenStatusDialog={(target) => setEditingRoom(target)}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      <RoomStatusDialog
        open={Boolean(editingRoom)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setEditingRoom(null);
        }}
        room={editingRoom}
        roomById={roomById}
        locale={locale}
      />

      <CleanFloorDialog
        open={Boolean(cleanFloorTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setCleanFloorTarget(null);
            setCleanFloorError(null);
          }
        }}
        floorGroup={cleanFloorTarget}
        floorLabel={cleanFloorTarget ? getFloorLabel(cleanFloorTarget.floor) : ''}
        locale={locale}
        isPending={cleanFloorMutation.isPending}
        error={cleanFloorError}
        onConfirm={(floor) => void handleConfirmCleanFloor(floor)}
      />
    </div>
  );
}
