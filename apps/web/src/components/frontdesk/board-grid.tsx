'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { BoardSegment, HousekeepingStatus } from '@tpn/contracts';
import {
  Button,
  EmptyState,
  HOUSEKEEPING_STATUS_META,
  Skeleton,
  addDaysIso,
  cn,
} from '@tpn/ui';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Hotel,
  Lock,
  RefreshCw,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  type BoardDayColumn,
  type BoardRoomItem,
  type BoardSegmentLayout,
  clampDragRange,
} from './board-layout';
import type { SelectedEmptyCell } from './board-action-bar';
import { BoardSegmentBar } from './board-segment-bar';

const SKELETON_ROWS = 12;
const STICKY_LEFT_WIDTH_PX = 208;

function getMinDayWidthPx(daysCount: number): number {
  if (daysCount >= 31) return 42;
  if (daysCount >= 21) return 50;
  return 68;
}

function HousekeepingStatusIcon({ status }: { status: HousekeepingStatus }) {
  switch (status) {
    case 'CLEAN':
      return <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'DIRTY':
      return <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'CLEANING':
      return <Clock className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'REPAIR':
      return <Wrench className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'LOCKED':
      return <Lock className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'OUT_OF_ORDER':
      return <Ban className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

interface DragSelectionState {
  room: BoardRoomItem;
  anchorCol: number;
  currentCol: number;
  occupiedCols: ReadonlySet<number>;
  trackLeft: number;
  trackWidth: number;
}

export interface BoardGridProps {
  rooms: readonly BoardRoomItem[];
  dayCols: readonly BoardDayColumn[];
  segmentsByRoom: ReadonlyMap<string, readonly BoardSegmentLayout[]>;
  occupiedColsByRoom: ReadonlyMap<string, ReadonlySet<number>>;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  selectedSegmentId: string | null;
  selectedCell: SelectedEmptyCell | null;
  locale: 'vi' | 'en';
  onRetry: () => void;
  onSelectSegment: (segment: BoardSegment) => void;
  onSelectEmptyCell: (room: BoardRoomItem, dateIso: string) => void;
  onDragSelectRange: (room: BoardRoomItem, fromIso: string, toIsoExclusive: string) => void;
}

interface BoardGridRowProps {
  index: number;
  room: BoardRoomItem;
  dayCols: readonly BoardDayColumn[];
  minDayWidthPx: number;
  segments: readonly BoardSegmentLayout[];
  occupiedCols: ReadonlySet<number>;
  selectedSegmentId: string | null;
  selectedCellDateForRoom: string | null;
  dragRangeForRoom: { startCol: number; endCol: number } | null;
  locale: 'vi' | 'en';
  emptyCellLabelBuilder: (roomNumber: string, dateLabel: string) => string;
  virtualTag: string;
  onSelectSegment: (segment: BoardSegment) => void;
  onStartDrag: (
    room: BoardRoomItem,
    colIndex: number,
    occupiedCols: ReadonlySet<number>,
    e: React.PointerEvent<HTMLDivElement>,
  ) => void;
  onHoverDragCell: (roomId: string, colIndex: number) => void;
  onKeySelectCell: (room: BoardRoomItem, dateIso: string) => void;
}

const BoardGridRow = React.memo(function BoardGridRow({
  index,
  room,
  dayCols,
  minDayWidthPx,
  segments,
  occupiedCols,
  selectedSegmentId,
  selectedCellDateForRoom,
  dragRangeForRoom,
  locale,
  emptyCellLabelBuilder,
  virtualTag,
  onSelectSegment,
  onStartDrag,
  onHoverDragCell,
  onKeySelectCell,
}: BoardGridRowProps) {
  const hkMeta = HOUSEKEEPING_STATUS_META[room.hkStatus];
  const hkLabel = locale === 'en' ? hkMeta.labelEn : hkMeta.labelVi;
  const isEven = index % 2 === 1;

  return (
    <div
      role="row"
      data-testid={`board-row-${room.number}`}
      data-room-id={room.roomId}
      data-room-number={room.number}
      className={cn(
        'group flex border-b border-[var(--color-border-subtle)] last:border-b-0',
        room.isVirtual
          ? 'bg-[var(--color-surface-subtle)]/75'
          : isEven
            ? 'bg-[var(--color-surface-muted)]/60'
            : 'bg-[var(--color-surface)]',
      )}
    >
      {/* Sticky left columns: STT, Class, Room, HK */}
      <div
        role="none"
        className={cn(
          'sticky left-0 z-20 flex w-[164px] sm:w-[208px] shrink-0 items-stretch border-r border-[var(--color-border-strong)] transition-colors',
          room.isVirtual
            ? 'bg-[var(--color-surface-subtle)]'
            : isEven
              ? 'bg-[var(--color-surface-muted)]'
              : 'bg-[var(--color-surface)]',
          'group-hover:bg-[var(--color-surface-hover)]',
        )}
      >
        <div
          role="gridcell"
          className="flex w-[28px] sm:w-[38px] shrink-0 items-center justify-center border-r border-[var(--color-border-subtle)] font-[var(--font-mono)] text-[11px] tabular-nums text-[var(--color-text-muted)]"
        >
          {index + 1}
        </div>
        <div
          role="gridcell"
          title={room.roomClassName}
          className="flex w-[52px] sm:w-[68px] shrink-0 items-center border-r border-[var(--color-border-subtle)] px-1 sm:px-1.5 font-[var(--font-mono)] text-[10px] sm:text-[11px] font-medium text-[var(--color-text-secondary)] truncate"
        >
          <span className="truncate">{room.roomClassCode}</span>
        </div>
        <div
          role="rowheader"
          className="flex w-[48px] sm:w-[58px] shrink-0 items-center justify-between gap-0.5 border-r border-[var(--color-border-subtle)] px-1 sm:px-1.5 font-[var(--font-mono)] text-xs font-bold tabular-nums text-[var(--color-text)]"
        >
          <span>{room.number}</span>
          {room.isVirtual ? (
            <span className="rounded-[var(--radius-xs)] bg-[var(--color-border)] px-1 text-[9px] font-semibold text-[var(--color-text-secondary)]">
              {virtualTag}
            </span>
          ) : null}
        </div>
        <div
          role="gridcell"
          className="flex w-[36px] sm:w-[44px] shrink-0 items-center justify-center px-0.5 sm:px-1"
        >
          <span
            title={hkLabel}
            aria-label={hkLabel}
            data-hk-status={room.hkStatus}
            className={cn(
              'inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] border',
              hkMeta.colorClass,
            )}
          >
            <HousekeepingStatusIcon status={room.hkStatus} />
          </span>
        </div>
      </div>

      {/* Days track + absolutely positioned booking segments */}
      <div
        role="none"
        data-days-track={room.roomId}
        className="relative grid flex-1 h-9 max-xl:h-[44px]"
        style={{
          gridTemplateColumns: `repeat(${dayCols.length}, minmax(${minDayWidthPx}px, 1fr))`,
        }}
      >
        {dayCols.map((day) => {
          const isOccupied = occupiedCols.has(day.index);
          const isInDragRange =
            dragRangeForRoom !== null &&
            day.index >= dragRangeForRoom.startCol &&
            day.index <= dragRangeForRoom.endCol;
          const isSingleSelected = selectedCellDateForRoom === day.iso;

          return (
            <div
              key={day.iso}
              role="gridcell"
              tabIndex={isOccupied ? undefined : 0}
              aria-label={
                isOccupied ? undefined : emptyCellLabelBuilder(room.number, day.headerLabel)
              }
              aria-selected={isSingleSelected || isInDragRange || undefined}
              data-testid={isOccupied ? undefined : `board-cell-${room.number}-${day.iso}`}
              data-room-id={room.roomId}
              data-date={day.iso}
              data-col-index={day.index}
              data-occupied={isOccupied ? 'true' : 'false'}
              data-selected={isSingleSelected || isInDragRange ? 'true' : 'false'}
              onPointerDown={
                isOccupied ? undefined : (e) => onStartDrag(room, day.index, occupiedCols, e)
              }
              onPointerEnter={isOccupied ? undefined : () => onHoverDragCell(room.roomId, day.index)}
              onClick={
                isOccupied
                  ? undefined
                  : (e) => {
                      e.stopPropagation();
                    }
              }
              onKeyDown={
                isOccupied
                  ? undefined
                  : (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        onKeySelectCell(room, day.iso);
                      }
                    }
              }
              className={cn(
                'relative h-full border-r border-[var(--color-border-subtle)] last:border-r-0 transition-colors',
                day.isMonthStart && 'border-l-2 border-l-[var(--color-brand-200)]',
                day.isToday && 'bg-[var(--color-brand-50)]/45',
                !day.isToday && day.isWeekend && 'bg-[var(--color-surface-subtle)]/55',
                !isOccupied &&
                  'cursor-crosshair hover:bg-[var(--color-brand-50)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-brand)]',
                (isInDragRange || isSingleSelected) &&
                  'bg-[var(--color-brand-100)]/90 ring-1 ring-inset ring-[var(--color-brand)]',
              )}
            />
          );
        })}

        {/* Segments overlay */}
        <div role="none" className="pointer-events-none absolute inset-0">
          {segments.map((layout) => (
            <BoardSegmentBar
              key={layout.segment.reservationRoomId}
              layout={layout}
              roomNumber={room.number}
              isSelected={selectedSegmentId === layout.segment.reservationRoomId}
              locale={locale}
              onSelect={onSelectSegment}
            />
          ))}
        </div>
      </div>
    </div>
  );
});

export function BoardGrid({
  rooms,
  dayCols,
  segmentsByRoom,
  occupiedColsByRoom,
  isLoading,
  isError,
  errorMessage,
  selectedSegmentId,
  selectedCell,
  locale,
  onRetry,
  onSelectSegment,
  onSelectEmptyCell,
  onDragSelectRange,
}: BoardGridProps) {
  const tGrid = useTranslations('frontdesk.grid');
  const tStates = useTranslations('frontdesk.states');
  const tCommon = useTranslations('common');

  const [dragState, setDragState] = React.useState<DragSelectionState | null>(null);
  const dragStateRef = React.useRef<DragSelectionState | null>(null);

  const minDayWidthPx = getMinDayWidthPx(dayCols.length);
  const minGridWidthPx = STICKY_LEFT_WIDTH_PX + dayCols.length * minDayWidthPx;

  const handleStartDrag = React.useCallback(
    (
      room: BoardRoomItem,
      colIndex: number,
      occupiedCols: ReadonlySet<number>,
      e: React.PointerEvent<HTMLDivElement>,
    ) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (occupiedCols.has(colIndex)) return;

      e.stopPropagation();
      const trackEl = e.currentTarget.parentElement;
      const rect = trackEl ? trackEl.getBoundingClientRect() : null;

      const initial: DragSelectionState = {
        room,
        anchorCol: colIndex,
        currentCol: colIndex,
        occupiedCols,
        trackLeft: rect?.left ?? 0,
        trackWidth: rect?.width ?? 0,
      };
      dragStateRef.current = initial;
      setDragState(initial);
    },
    [],
  );

  const handleHoverDragCell = React.useCallback((roomId: string, colIndex: number) => {
    const active = dragStateRef.current;
    if (!active || active.room.roomId !== roomId || active.currentCol === colIndex) {
      return;
    }
    const next = { ...active, currentCol: colIndex };
    dragStateRef.current = next;
    setDragState(next);
  }, []);

  const handlePointerMoveGrid = React.useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const active = dragStateRef.current;
      if (!active || active.trackWidth <= 0 || dayCols.length <= 0) {
        return;
      }
      const relativeX = e.clientX - active.trackLeft;
      const rawCol = Math.floor((relativeX / active.trackWidth) * dayCols.length);
      const clampedCol = Math.max(0, Math.min(dayCols.length - 1, rawCol));
      if (clampedCol !== active.currentCol) {
        const next = { ...active, currentCol: clampedCol };
        dragStateRef.current = next;
        setDragState(next);
      }
    },
    [dayCols.length],
  );

  const isDragging = dragState !== null;

  React.useEffect(() => {
    if (!isDragging) return;

    const finalizeDrag = () => {
      const active = dragStateRef.current;
      dragStateRef.current = null;
      setDragState(null);
      if (!active) return;

      const { startCol, endCol } = clampDragRange(
        active.anchorCol,
        active.currentCol,
        active.occupiedCols,
      );
      const startDay = dayCols[startCol];
      const endDay = dayCols[endCol];
      if (!startDay || !endDay) return;

      if (startCol === endCol) {
        onSelectEmptyCell(active.room, startDay.iso);
      } else {
        // Exclusive departure date = day after the last selected night cell
        const toIsoExclusive = dayCols[endCol + 1]?.iso ?? addDaysIso(endDay.iso, 1);
        onDragSelectRange(active.room, startDay.iso, toIsoExclusive);
      }
    };

    const cancelDrag = () => {
      dragStateRef.current = null;
      setDragState(null);
    };

    window.addEventListener('pointerup', finalizeDrag);
    window.addEventListener('pointercancel', cancelDrag);
    return () => {
      window.removeEventListener('pointerup', finalizeDrag);
      window.removeEventListener('pointercancel', cancelDrag);
    };
  }, [isDragging, dayCols, onDragSelectRange, onSelectEmptyCell]);

  const emptyCellLabelBuilder = React.useCallback(
    (roomNumber: string, dateLabel: string) =>
      tGrid('emptyCellLabel', { room: roomNumber, date: dateLabel }),
    [tGrid],
  );

  const activeDragRange = React.useMemo(() => {
    if (!dragState) return null;
    return {
      roomId: dragState.room.roomId,
      ...clampDragRange(dragState.anchorCol, dragState.currentCol, dragState.occupiedCols),
    };
  }, [dragState]);

  const emptyOccupiedSet = React.useMemo(() => new Set<number>(), []);
  const virtualTag = tGrid('virtualRoomTag');

  return (
    <div
      data-testid="board-grid-frame"
      className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-xs)]"
    >
      {isLoading ? (
        <div
          aria-busy="true"
          aria-label={tStates('loadingLabel')}
          data-testid="board-loading"
          className="h-[calc(100vh-270px)] min-h-[420px] overflow-hidden"
        >
          <div className="flex h-11 items-center gap-2 border-b border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] px-3">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-5 flex-1" />
          </div>
          <div className="divide-y divide-[var(--color-border-subtle)]">
            {Array.from({ length: SKELETON_ROWS }, (_, idx) => (
              <div key={idx} className="flex h-9 items-center gap-3 px-3">
                <Skeleton className="h-4 w-8" />
                <Skeleton className="h-4 w-14" />
                <Skeleton className="h-4 w-12" />
                <Skeleton className="h-5 w-5" />
                <Skeleton className="h-5 flex-1" />
              </div>
            ))}
          </div>
        </div>
      ) : isError ? (
        <div
          data-testid="board-error"
          className="flex h-[calc(100vh-270px)] min-h-[420px] items-center justify-center p-6"
        >
          <EmptyState
            icon={<AlertTriangle className="h-6 w-6 text-[var(--color-danger-600)]" />}
            title={tStates('errorTitle')}
            description={errorMessage || tStates('errorFallback')}
            action={
              <Button
                type="button"
                variant="primary"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={onRetry}
              >
                {tCommon('retry')}
              </Button>
            }
          />
        </div>
      ) : rooms.length === 0 ? (
        <div
          data-testid="board-empty"
          className="flex h-[calc(100vh-270px)] min-h-[420px] items-center justify-center p-6"
        >
          <EmptyState
            icon={<Hotel className="h-6 w-6 text-[var(--color-text-muted)]" />}
            title={tStates('emptyTitle')}
            description={tStates('emptyDesc')}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                leftIcon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={onRetry}
              >
                {tCommon('retry')}
              </Button>
            }
          />
        </div>
      ) : (
        <div
          data-testid="board-grid-scroll"
          onPointerMove={handlePointerMoveGrid}
          className="h-[calc(100vh-270px)] min-h-[420px] overflow-auto touch-pan-x touch-pan-y select-none"
        >
          <div
            role="grid"
            aria-label={tGrid('ariaLabel')}
            aria-rowcount={rooms.length + 1}
            aria-colcount={4 + dayCols.length}
            data-testid="board-grid"
            style={{ minWidth: `max(100%, ${minGridWidthPx}px)` }}
          >
            {/* Sticky header row */}
            <div
              role="row"
              className="sticky top-0 z-30 flex border-b border-[var(--color-border-strong)] bg-[var(--color-surface-muted)] shadow-[0_1px_0_var(--color-border)]"
            >
              <div
                role="none"
                className="sticky left-0 z-40 flex w-[164px] sm:w-[208px] shrink-0 border-r border-[var(--color-border-strong)] bg-[var(--color-surface-muted)]"
              >
                <div
                  role="columnheader"
                  className="flex h-11 w-[28px] sm:w-[38px] shrink-0 items-center justify-center border-r border-[var(--color-border)] text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]"
                >
                  {tGrid('colIndex')}
                </div>
                <div
                  role="columnheader"
                  className="flex h-11 w-[52px] sm:w-[68px] shrink-0 items-center border-r border-[var(--color-border)] px-1 sm:px-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]"
                >
                  {tGrid('colClass')}
                </div>
                <div
                  role="columnheader"
                  className="flex h-11 w-[48px] sm:w-[58px] shrink-0 items-center border-r border-[var(--color-border)] px-1 sm:px-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]"
                >
                  {tGrid('colRoom')}
                </div>
                <div
                  role="columnheader"
                  className="flex h-11 w-[36px] sm:w-[44px] shrink-0 items-center justify-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]"
                >
                  {tGrid('colHk')}
                </div>
              </div>

              <div
                role="none"
                className="grid flex-1"
                style={{
                  gridTemplateColumns: `repeat(${dayCols.length}, minmax(${minDayWidthPx}px, 1fr))`,
                }}
              >
                {dayCols.map((day) => (
                  <div
                    key={day.iso}
                    role="columnheader"
                    data-date={day.iso}
                    data-today={day.isToday ? 'true' : 'false'}
                    data-weekend={day.isWeekend ? 'true' : 'false'}
                    data-month-start={day.isMonthStart ? 'true' : 'false'}
                    aria-label={day.headerLabel}
                    className={cn(
                      'flex h-11 flex-col items-center justify-center border-r border-[var(--color-border)] last:border-r-0 px-0.5 text-center',
                      day.isMonthStart && 'border-l-2 border-l-[var(--color-brand-300)]',
                      day.isToday
                        ? 'border-b-2 border-b-[var(--color-brand)] bg-[var(--color-brand-50)] text-[var(--color-brand-700)]'
                        : day.isWeekend
                          ? 'bg-[var(--color-surface-subtle)] text-[var(--color-text-secondary)]'
                          : 'text-[var(--color-text-secondary)]',
                    )}
                  >
                    <span className="text-[10px] font-medium leading-none">{day.weekdayLabel}</span>
                    <span className="mt-0.5 font-[var(--font-mono)] text-[11px] font-semibold tabular-nums leading-none">
                      {day.dateLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Room rows */}
            <div>
              {rooms.map((room, index) => (
                <BoardGridRow
                  key={room.roomId}
                  index={index}
                  room={room}
                  dayCols={dayCols}
                  minDayWidthPx={minDayWidthPx}
                  segments={segmentsByRoom.get(room.roomId) ?? []}
                  occupiedCols={occupiedColsByRoom.get(room.roomId) ?? emptyOccupiedSet}
                  selectedSegmentId={selectedSegmentId}
                  selectedCellDateForRoom={
                    selectedCell?.room.roomId === room.roomId ? selectedCell.date : null
                  }
                  dragRangeForRoom={
                    activeDragRange?.roomId === room.roomId
                      ? { startCol: activeDragRange.startCol, endCol: activeDragRange.endCol }
                      : null
                  }
                  locale={locale}
                  emptyCellLabelBuilder={emptyCellLabelBuilder}
                  virtualTag={virtualTag}
                  onSelectSegment={onSelectSegment}
                  onStartDrag={handleStartDrag}
                  onHoverDragCell={handleHoverDragCell}
                  onKeySelectCell={onSelectEmptyCell}
                />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
