'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { BoardSegment } from '@tpn/contracts';
import { addDaysIso, todayHotelIso, toast } from '@tpn/ui';
import { ChevronRight } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  type BoardRangeDays,
  isApiClientError,
  useBoard,
  useCatalog,
  useCheckInRoom,
  useCheckOutRoom,
  useReservation,
  useRestoreCheckInRoom,
} from '@/lib/api';
import { ChangePriceFromDateDialog } from '@/components/stays/change-price-from-date-dialog';
import { DirtyRoomWarningDialog } from '@/components/stays/dirty-room-warning-dialog';
import { MoveRoomDialog } from '@/components/stays/move-room-dialog';
import {
  type StayErrorBannerModel,
  buildStayErrorModel,
  isSameHotelDay,
} from '@/components/stays/stay-helpers';
import { StayRestoreConfirmDialog } from '@/components/stays/stay-restore-confirm-dialog';
import { BoardActionBar, type SelectedEmptyCell } from './board-action-bar';
import { BoardGrid } from './board-grid';
import {
  type BoardRoomItem,
  type BoardSegmentLayout,
  type BoardSortOption,
  buildBoardDays,
  buildNewReservationUrl,
  computeSegmentLayout,
  sortBoardRooms,
} from './board-layout';
import { BoardLegend } from './board-legend';
import { BoardToolbar } from './board-toolbar';
import { BoardUnassignedDrawer } from './board-unassigned-drawer';

export interface FrontdeskBoardProps {
  initialFrom?: string;
  initialDays?: BoardRangeDays;
  onNavigate?: (url: string) => void;
}

export function FrontdeskBoard({
  initialFrom,
  initialDays = 14,
  onNavigate,
}: FrontdeskBoardProps) {
  const router = useRouter();
  const { locale } = useAppLocale();
  const tPages = useTranslations('pages.frontdesk');
  const tNav = useTranslations('nav');
  const tCommon = useTranslations('common');
  const tDetail = useTranslations('reservations.detail.stay');
  const tErrors = useTranslations('apiErrors');

  const [todayIso] = React.useState<string>(() => todayHotelIso());
  const [from, setFrom] = React.useState<string>(() => initialFrom ?? todayHotelIso());
  const [days, setDays] = React.useState<BoardRangeDays>(initialDays);
  const [sortMode, setSortMode] = React.useState<BoardSortOption>('api');

  const [selectedSegmentId, setSelectedSegmentId] = React.useState<string | null>(null);
  const [selectedCell, setSelectedCell] = React.useState<SelectedEmptyCell | null>(null);
  const [unassignedOpen, setUnassignedOpen] = React.useState(false);

  const [stayError, setStayError] = React.useState<StayErrorBannerModel | null>(null);
  const [moveDialogOpen, setMoveDialogOpen] = React.useState(false);
  const [repriceDialogOpen, setRepriceDialogOpen] = React.useState(false);
  const [dirtyWarningOpen, setDirtyWarningOpen] = React.useState(false);
  const [restoreConfirmOpen, setRestoreConfirmOpen] = React.useState(false);

  const boardQuery = useBoard(from, days);
  const catalogQuery = useCatalog();

  const navigateTo = React.useCallback(
    (url: string) => {
      if (onNavigate) {
        onNavigate(url);
      } else {
        router.push(url);
      }
    },
    [onNavigate, router],
  );

  const anyDialogOpen =
    moveDialogOpen || repriceDialogOpen || dirtyWarningOpen || restoreConfirmOpen || unassignedOpen;

  // Clear active selection on Escape when no modal/drawer is open
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !anyDialogOpen) {
        setSelectedSegmentId(null);
        setSelectedCell(null);
        setStayError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [anyDialogOpen]);

  const roomClassSortMap = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const rc of catalogQuery.data?.roomClasses ?? []) {
      map.set(rc.code, rc.sort);
    }
    return map;
  }, [catalogQuery.data]);

  const hiddenRoomIds = React.useMemo(
    () =>
      new Set(
        (catalogQuery.data?.rooms ?? [])
          .filter((room) => room.hidden)
          .map((room) => room.id),
      ),
    [catalogQuery.data?.rooms],
  );

  const segmentRoomIds = React.useMemo(
    () => new Set((boardQuery.data?.segments ?? []).map((seg) => seg.roomId)),
    [boardQuery.data?.segments],
  );

  const visibleBoardRooms = React.useMemo(
    () =>
      (boardQuery.data?.rooms ?? []).filter(
        (room) => !hiddenRoomIds.has(room.roomId) || segmentRoomIds.has(room.roomId),
      ),
    [boardQuery.data?.rooms, hiddenRoomIds, segmentRoomIds],
  );

  const sortedRooms = React.useMemo(
    () => sortBoardRooms(visibleBoardRooms, sortMode, roomClassSortMap),
    [visibleBoardRooms, sortMode, roomClassSortMap],
  );

  const roomById = React.useMemo(() => {
    const map = new Map<string, BoardRoomItem>();
    for (const room of sortedRooms) {
      map.set(room.roomId, room);
    }
    return map;
  }, [sortedRooms]);

  const dayCols = React.useMemo(
    () => buildBoardDays(from, days, todayIso, locale),
    [from, days, todayIso, locale],
  );

  const { segmentsByRoom, occupiedColsByRoom, segmentById } = React.useMemo(() => {
    const segMap = new Map<string, BoardSegmentLayout[]>();
    const occMap = new Map<string, Set<number>>();
    const idMap = new Map<string, BoardSegment>();

    for (const seg of boardQuery.data?.segments ?? []) {
      const layout = computeSegmentLayout(seg, from, days);
      if (!layout) continue;

      idMap.set(seg.reservationRoomId, seg);

      const list = segMap.get(seg.roomId) ?? [];
      list.push(layout);
      segMap.set(seg.roomId, list);

      let occ = occMap.get(seg.roomId);
      if (!occ) {
        occ = new Set<number>();
        occMap.set(seg.roomId, occ);
      }
      for (let col = layout.startCol; col < layout.endCol; col += 1) {
        occ.add(col);
      }
    }

    return {
      segmentsByRoom: segMap,
      occupiedColsByRoom: occMap,
      segmentById: idMap,
    };
  }, [boardQuery.data?.segments, from, days]);

  const selectedSegment = selectedSegmentId ? (segmentById.get(selectedSegmentId) ?? null) : null;
  const selectedRoom = selectedSegment ? (roomById.get(selectedSegment.roomId) ?? null) : null;

  const selectedReservationQuery = useReservation(selectedSegment?.reservationId ?? '', {
    enabled: Boolean(selectedSegment && selectedSegment.status !== 'LOCK'),
  });

  const selectedSlot = React.useMemo(() => {
    if (!selectedSegment || !selectedReservationQuery.data) return null;
    return (
      selectedReservationQuery.data.rooms.find(
        (rm) => rm.id === selectedSegment.reservationRoomId,
      ) ?? null
    );
  }, [selectedReservationQuery.data, selectedSegment]);

  const checkInMutation = useCheckInRoom(selectedSegment?.reservationId);
  const checkOutMutation = useCheckOutRoom(selectedSegment?.reservationId);
  const restoreCheckInMutation = useRestoreCheckInRoom(selectedSegment?.reservationId);

  const clearSelection = React.useCallback(() => {
    setSelectedSegmentId(null);
    setSelectedCell(null);
    setStayError(null);
  }, []);

  const handleSelectSegment = React.useCallback((segment: BoardSegment) => {
    setSelectedCell(null);
    setStayError(null);
    setSelectedSegmentId(segment.reservationRoomId);
  }, []);

  const handleSelectEmptyCell = React.useCallback((room: BoardRoomItem, dateIso: string) => {
    setSelectedSegmentId(null);
    setStayError(null);
    setSelectedCell({ room, date: dateIso });
  }, []);

  const handleDragSelectRange = React.useCallback(
    (room: BoardRoomItem, fromIso: string, toIsoExclusive: string) => {
      setSelectedSegmentId(null);
      setSelectedCell(null);
      setStayError(null);
      navigateTo(
        buildNewReservationUrl({
          kind: 'individual',
          roomId: room.roomId,
          from: fromIso,
          to: toIsoExclusive,
        }),
      );
    },
    [navigateTo],
  );

  const handleBoardActionError = (err: unknown) => {
    if (!selectedSegment) return;
    const model = buildStayErrorModel({
      error: err,
      tErrors,
      context: 'stay',
      locale,
      fallbackReservationId: selectedSegment.reservationId,
      fallbackReservationRoomId: selectedSegment.reservationRoomId,
    });
    model.roomLabel = selectedSlot?.roomNumber ?? selectedRoom?.number ?? '—';
    model.reservationCode = selectedSegment.reservationCode;
    setStayError(model);
    toast({ title: model.message, variant: 'danger' });
  };

  const executeCheckIn = async () => {
    if (!selectedSegment) return;
    setStayError(null);
    try {
      const updated = await checkInMutation.mutateAsync(selectedSegment.reservationRoomId);
      toast({
        title: tDetail('checkInSuccess', {
          room: updated.roomNumber ?? selectedRoom?.number ?? '',
        }),
        variant: 'success',
      });
    } catch (err) {
      handleBoardActionError(err);
    }
  };

  const handleCheckInClick = () => {
    if (!selectedSegment || !selectedRoom) return;
    if (selectedRoom.hkStatus === 'DIRTY') {
      setDirtyWarningOpen(true);
      return;
    }
    void executeCheckIn();
  };

  const handleCheckOutClick = async () => {
    if (!selectedSegment) return;
    setStayError(null);
    try {
      const updated = await checkOutMutation.mutateAsync(selectedSegment.reservationRoomId);
      toast({
        title: tDetail('checkOutSuccess', {
          room: updated.roomNumber ?? selectedRoom?.number ?? '',
        }),
        variant: 'success',
      });
    } catch (err) {
      handleBoardActionError(err);
    }
  };

  const handleRestoreConfirm = async () => {
    if (!selectedSegment) return;
    setStayError(null);
    try {
      const updated = await restoreCheckInMutation.mutateAsync(selectedSegment.reservationRoomId);
      setRestoreConfirmOpen(false);
      toast({
        title: tDetail('restoreSuccess', {
          room: updated.roomNumber ?? selectedRoom?.number ?? '',
        }),
        variant: 'success',
      });
    } catch (err) {
      setRestoreConfirmOpen(false);
      handleBoardActionError(err);
    }
  };

  const isNotLock = Boolean(selectedSegment && selectedSegment.status !== 'LOCK');
  const canCheckIn = Boolean(
    isNotLock && selectedSlot && selectedSlot.status === 'CONFIRMED' && selectedSlot.roomId,
  );
  const canCheckOut = Boolean(isNotLock && selectedSlot && selectedSlot.status === 'IN_HOUSE');
  const canRestoreCheckIn = Boolean(
    isNotLock &&
      selectedSlot &&
      selectedSlot.status === 'CHECKED_OUT' &&
      isSameHotelDay(selectedSlot.checkedOutAt, todayIso),
  );
  const canMoveRoom = Boolean(
    isNotLock &&
      selectedSlot &&
      ['TENTATIVE', 'CONFIRMED', 'IN_HOUSE'].includes(selectedSlot.status) &&
      selectedSlot.roomId &&
      catalogQuery.data,
  );
  const canUpdateRate = Boolean(
    isNotLock &&
      selectedSlot &&
      ['TENTATIVE', 'CONFIRMED', 'IN_HOUSE'].includes(selectedSlot.status) &&
      catalogQuery.data,
  );

  const errorMessage = isApiClientError(boardQuery.error)
    ? boardQuery.error.message
    : boardQuery.error instanceof Error
      ? boardQuery.error.message
      : undefined;

  const breadcrumbs = [
    { label: tCommon('home'), href: '/frontdesk' },
    { label: tNav('groups.hotel') },
    { label: tPages('title') },
  ] as const;

  return (
    <>
      <div className="flex flex-col" onClick={clearSelection}>
        <div className="border-b border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 sm:px-5">
          <nav
            aria-label="Breadcrumb"
            className="mx-auto flex max-w-[1600px] items-center gap-1 text-xs text-[var(--color-text-muted)]"
          >
            {breadcrumbs.map((item, idx) => (
              <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1">
                {idx > 0 ? <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                {'href' in item && item.href ? (
                  <Link href={item.href} className="transition-colors hover:text-[var(--color-brand)]">
                    {item.label}
                  </Link>
                ) : (
                  <span
                    className={
                      idx === breadcrumbs.length - 1
                        ? 'font-medium text-[var(--color-text-secondary)]'
                        : ''
                    }
                  >
                    {item.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
        </div>

        <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-2.5 px-3 py-2.5 sm:px-5">
          <div onClick={(e) => e.stopPropagation()} className="flex flex-col gap-2.5">
            <BoardToolbar
              from={from}
              days={days}
              sortMode={sortMode}
              unassignedCount={boardQuery.data?.unassigned.length ?? 0}
              locale={locale}
              onPrevWindow={() => {
                clearSelection();
                setFrom((prev) => addDaysIso(prev, -days));
              }}
              onNextWindow={() => {
                clearSelection();
                setFrom((prev) => addDaysIso(prev, days));
              }}
              onToday={() => {
                clearSelection();
                setFrom(todayIso);
              }}
              onFromChange={(nextFrom) => {
                clearSelection();
                setFrom(nextFrom);
              }}
              onDaysChange={(nextDays) => {
                clearSelection();
                setDays(nextDays);
              }}
              onSortChange={(nextSort) => setSortMode(nextSort)}
              onOpenUnassigned={() => setUnassignedOpen(true)}
            />

            <BoardLegend counters={boardQuery.data?.counters} locale={locale} />
          </div>

          <BoardGrid
            rooms={sortedRooms}
            dayCols={dayCols}
            segmentsByRoom={segmentsByRoom}
            occupiedColsByRoom={occupiedColsByRoom}
            isLoading={boardQuery.isPending}
            isError={boardQuery.isError}
            errorMessage={errorMessage}
            selectedSegmentId={selectedSegment?.reservationRoomId ?? null}
            selectedCell={selectedCell}
            locale={locale}
            onRetry={() => {
              void boardQuery.refetch();
            }}
            onSelectSegment={handleSelectSegment}
            onSelectEmptyCell={handleSelectEmptyCell}
            onDragSelectRange={handleDragSelectRange}
          />

          <BoardActionBar
            selectedSegment={selectedSegment}
            selectedRoom={selectedRoom}
            selectedSlot={selectedSlot}
            selectedCell={selectedCell}
            locale={locale}
            canCheckIn={canCheckIn}
            canCheckOut={canCheckOut}
            canRestoreCheckIn={canRestoreCheckIn}
            canMoveRoom={canMoveRoom}
            canUpdateRate={canUpdateRate}
            isActionPending={
              checkInMutation.isPending ||
              checkOutMutation.isPending ||
              restoreCheckInMutation.isPending
            }
            stayError={stayError}
            onClear={clearSelection}
            onCheckIn={handleCheckInClick}
            onCheckOut={() => void handleCheckOutClick()}
            onRestoreCheckIn={() => setRestoreConfirmOpen(true)}
            onMoveRoom={() => setMoveDialogOpen(true)}
            onUpdateRate={() => setRepriceDialogOpen(true)}
          />
        </div>
      </div>

      <BoardUnassignedDrawer
        open={unassignedOpen}
        onOpenChange={setUnassignedOpen}
        unassigned={boardQuery.data?.unassigned ?? []}
        locale={locale}
      />

      {selectedSegment && catalogQuery.data ? (
        <>
          <MoveRoomDialog
            open={moveDialogOpen}
            onOpenChange={setMoveDialogOpen}
            reservationId={selectedSegment.reservationId}
            slot={selectedSlot}
            catalog={catalogQuery.data}
            onMoved={() => setStayError(null)}
          />

          <ChangePriceFromDateDialog
            open={repriceDialogOpen}
            onOpenChange={setRepriceDialogOpen}
            reservationId={selectedSegment.reservationId}
            slot={selectedSlot}
            catalog={catalogQuery.data}
            onUpdated={() => setStayError(null)}
          />
        </>
      ) : null}

      <DirtyRoomWarningDialog
        open={dirtyWarningOpen}
        onOpenChange={setDirtyWarningOpen}
        dirtyRooms={
          selectedRoom
            ? [
                {
                  roomNumber: selectedRoom.number,
                  roomClassCode: selectedRoom.roomClassCode,
                  hkStatus: selectedRoom.hkStatus,
                },
              ]
            : []
        }
        loading={checkInMutation.isPending}
        onConfirm={() => {
          setDirtyWarningOpen(false);
          void executeCheckIn();
        }}
      />

      <StayRestoreConfirmDialog
        open={restoreConfirmOpen}
        onOpenChange={setRestoreConfirmOpen}
        mode="restore"
        roomLabel={selectedSlot?.roomNumber ?? selectedRoom?.number}
        reservationCode={selectedSegment?.reservationCode}
        loading={restoreCheckInMutation.isPending}
        onConfirm={() => void handleRestoreConfirm()}
      />
    </>
  );
}
