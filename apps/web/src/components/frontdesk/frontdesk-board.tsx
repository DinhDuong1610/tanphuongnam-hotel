'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import type { BoardSegment } from '@tpn/contracts';
import { PageHeader, addDaysIso, todayHotelIso } from '@tpn/ui';
import { useAppLocale } from '@/i18n/locale-provider';
import { type BoardRangeDays, isApiClientError, useBoard, useCatalog } from '@/lib/api';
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

  const [todayIso] = React.useState<string>(() => todayHotelIso());
  const [from, setFrom] = React.useState<string>(() => initialFrom ?? todayHotelIso());
  const [days, setDays] = React.useState<BoardRangeDays>(initialDays);
  const [sortMode, setSortMode] = React.useState<BoardSortOption>('api');

  const [selectedSegmentId, setSelectedSegmentId] = React.useState<string | null>(null);
  const [selectedCell, setSelectedCell] = React.useState<SelectedEmptyCell | null>(null);
  const [unassignedOpen, setUnassignedOpen] = React.useState(false);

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

  // Clear active selection on Escape
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedSegmentId(null);
        setSelectedCell(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const roomClassSortMap = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const rc of catalogQuery.data?.roomClasses ?? []) {
      map.set(rc.code, rc.sort);
    }
    return map;
  }, [catalogQuery.data]);

  const sortedRooms = React.useMemo(
    () => sortBoardRooms(boardQuery.data?.rooms ?? [], sortMode, roomClassSortMap),
    [boardQuery.data?.rooms, sortMode, roomClassSortMap],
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

  const clearSelection = React.useCallback(() => {
    setSelectedSegmentId(null);
    setSelectedCell(null);
  }, []);

  const handleSelectSegment = React.useCallback((segment: BoardSegment) => {
    setSelectedCell(null);
    setSelectedSegmentId(segment.reservationRoomId);
  }, []);

  const handleSelectEmptyCell = React.useCallback((room: BoardRoomItem, dateIso: string) => {
    setSelectedSegmentId(null);
    setSelectedCell({ room, date: dateIso });
  }, []);

  const handleDragSelectRange = React.useCallback(
    (room: BoardRoomItem, fromIso: string, toIsoExclusive: string) => {
      setSelectedSegmentId(null);
      setSelectedCell(null);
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

  const errorMessage = isApiClientError(boardQuery.error)
    ? boardQuery.error.message
    : boardQuery.error instanceof Error
      ? boardQuery.error.message
      : undefined;

  return (
    <div className="flex flex-col" onClick={clearSelection}>
      <PageHeader
        className="py-2.5"
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: tNav('groups.hotel') },
          { label: tPages('title') },
        ]}
        title={tPages('title')}
        description={tPages('description')}
      />

      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-2.5 px-3 py-3 sm:px-5">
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
          selectedCell={selectedCell}
          locale={locale}
          onClear={clearSelection}
        />
      </div>

      <BoardUnassignedDrawer
        open={unassignedOpen}
        onOpenChange={setUnassignedOpen}
        unassigned={boardQuery.data?.unassigned ?? []}
        locale={locale}
      />
    </div>
  );
}
