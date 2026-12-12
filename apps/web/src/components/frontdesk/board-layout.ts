import type { BoardResponse, BoardSegment, BoardStatus } from '@tpn/contracts';
import {
  type BoardStatusOrEmpty,
  EN_WEEKDAYS_SHORT,
  VI_WEEKDAYS_SHORT,
  addDaysIso,
  toHotelDayjs,
} from '@tpn/ui';

export type BoardRoomItem = BoardResponse['rooms'][number];
export type BoardUnassignedItem = BoardResponse['unassigned'][number];
export type BoardSortOption = 'api' | 'class' | 'number';

/**
 * Legacy PMS legend order (11 BoardStatus values + EMPTY).
 * TENTATIVE is placed right after CONFIRMED to group pre-check-in statuses cleanly.
 */
export const BOARD_LEGEND_ORDER: readonly BoardStatusOrEmpty[] = [
  'CONFIRMED',
  'TENTATIVE',
  'DEPOSITED',
  'EXP_ARRIVAL',
  'NO_SHOW',
  'FOC',
  'IN_HOUSE',
  'EXP_DEPARTURE',
  'CHECKED_OUT',
  'LATE_CHECKED_OUT',
  'LOCK',
  'EMPTY',
] as const;

export interface BoardDayColumn {
  index: number;
  iso: string;
  dayOfMonth: number;
  month: number;
  year: number;
  weekdayIndex: number; // 0 = Monday .. 6 = Sunday
  weekdayLabel: string;
  dateLabel: string; // dd/MM
  headerLabel: string; // e.g. "T2 15/12"
  isToday: boolean;
  isWeekend: boolean;
  isMonthStart: boolean;
}

export interface BoardSegmentLayout {
  segment: BoardSegment;
  arrivalDate: string;
  departureDate: string;
  nights: number;
  isDayUse: boolean;
  startCol: number;
  endCol: number; // exclusive column index within [0, days]
  spanCols: number;
  clippedLeft: boolean;
  clippedRight: boolean;
  leftPct: number;
  widthPct: number;
}

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoUtcEpochMs(isoDate: string): number {
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) return Number.NaN;
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  return Date.UTC(year, month - 1, day);
}

/** Convert an ISO date or timestamp into YYYY-MM-DD in hotel timezone (Asia/Ho_Chi_Minh). */
export function extractHotelIsoDate(isoDateOrDateTime: string): string {
  const parsed = toHotelDayjs(isoDateOrDateTime);
  if (parsed) {
    return parsed.format('YYYY-MM-DD');
  }
  return isoDateOrDateTime.slice(0, 10);
}

/** Exact signed calendar-day difference (toIso - fromIso). */
export function diffDaysIso(fromIso: string, toIso: string): number {
  const fromMs = parseIsoUtcEpochMs(fromIso);
  const toMs = parseIsoUtcEpochMs(toIso);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return 0;
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

/** Stay nights between arrivalAt and departureAt in Asia/Ho_Chi_Minh (0 means day-use). */
export function countStayNights(arrivalAt: string, departureAt: string): number {
  const arrivalDate = extractHotelIsoDate(arrivalAt);
  const departureDate = extractHotelIsoDate(departureAt);
  return Math.max(0, diffDaysIso(arrivalDate, departureDate));
}

/** Build the ordered column descriptors for a board window [fromIso, fromIso + days). */
export function buildBoardDays(
  fromIso: string,
  days: number,
  todayIso: string,
  locale: 'vi' | 'en',
): BoardDayColumn[] {
  const start = toHotelDayjs(fromIso);
  if (!start || days <= 0) return [];

  const weekdays = locale === 'en' ? EN_WEEKDAYS_SHORT : VI_WEEKDAYS_SHORT;
  const cols: BoardDayColumn[] = [];

  for (let i = 0; i < days; i += 1) {
    const current = start.add(i, 'day');
    const iso = current.format('YYYY-MM-DD');
    const weekdayIndex = (current.day() + 6) % 7; // Mon=0 .. Sun=6
    const weekdayLabel = weekdays[weekdayIndex] ?? '';
    const dateLabel = current.format('DD/MM');

    cols.push({
      index: i,
      iso,
      dayOfMonth: current.date(),
      month: current.month() + 1,
      year: current.year(),
      weekdayIndex,
      weekdayLabel,
      dateLabel,
      headerLabel: `${weekdayLabel} ${dateLabel}`,
      isToday: iso === todayIso,
      isWeekend: weekdayIndex === 5 || weekdayIndex === 6,
      isMonthStart: current.date() === 1,
    });
  }

  return cols;
}

/**
 * Project a reservation segment onto [0, days) columns, clipping against both window edges.
 * Day-use bookings (same arrival and departure calendar date) occupy 1 column on arrivalDate.
 */
export function computeSegmentLayout(
  segment: BoardSegment,
  windowStartIso: string,
  days: number,
): BoardSegmentLayout | null {
  if (days <= 0) return null;

  const arrivalDate = extractHotelIsoDate(segment.arrivalAt);
  const departureDate = extractHotelIsoDate(segment.departureAt);
  const nights = Math.max(0, diffDaysIso(arrivalDate, departureDate));
  const isDayUse = departureDate <= arrivalDate;
  const effectiveEndDate = isDayUse ? addDaysIso(arrivalDate, 1) : departureDate;

  const rawStart = diffDaysIso(windowStartIso, arrivalDate);
  const rawEnd = diffDaysIso(windowStartIso, effectiveEndDate);

  if (rawEnd <= 0 || rawStart >= days) {
    return null;
  }

  const startCol = Math.max(0, rawStart);
  const endCol = Math.min(days, rawEnd);
  const spanCols = endCol - startCol;

  if (spanCols <= 0) {
    return null;
  }

  return {
    segment,
    arrivalDate,
    departureDate,
    nights,
    isDayUse,
    startCol,
    endCol,
    spanCols,
    clippedLeft: rawStart < 0,
    clippedRight: rawEnd > days,
    leftPct: (startCol / days) * 100,
    widthPct: (spanCols / days) * 100,
  };
}

function compareRoomNumbers(a: string, b: string): number {
  const numA = /^\d+$/.test(a) ? Number.parseInt(a, 10) : Number.NaN;
  const numB = /^\d+$/.test(b) ? Number.parseInt(b, 10) : Number.NaN;
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.localeCompare(b, 'vi', { numeric: true });
}

/** Client-side room sorting preserving API order until user selects class or numeric sort. */
export function sortBoardRooms(
  rooms: readonly BoardRoomItem[],
  sortBy: BoardSortOption,
  roomClassSortMap?: ReadonlyMap<string, number>,
): BoardRoomItem[] {
  if (sortBy === 'api') {
    return [...rooms];
  }

  const copy = [...rooms];
  if (sortBy === 'number') {
    copy.sort((a, b) => compareRoomNumbers(a.number, b.number));
    return copy;
  }

  copy.sort((a, b) => {
    const sortA = roomClassSortMap?.get(a.roomClassCode) ?? Number.MAX_SAFE_INTEGER;
    const sortB = roomClassSortMap?.get(b.roomClassCode) ?? Number.MAX_SAFE_INTEGER;
    if (sortA !== sortB) return sortA - sortB;

    const codeCmp = a.roomClassCode.localeCompare(b.roomClassCode, 'en');
    if (codeCmp !== 0) return codeCmp;

    return compareRoomNumbers(a.number, b.number);
  });

  return copy;
}

/**
 * Clamp an empty-cell pointer drag from anchorCol toward targetCol so it never crosses
 * an already-occupied day cell on that room row.
 */
export function clampDragRange(
  anchorCol: number,
  targetCol: number,
  occupiedCols: ReadonlySet<number>,
): { startCol: number; endCol: number } {
  let reach = anchorCol;
  if (targetCol > anchorCol) {
    for (let col = anchorCol + 1; col <= targetCol; col += 1) {
      if (occupiedCols.has(col)) break;
      reach = col;
    }
  } else if (targetCol < anchorCol) {
    for (let col = anchorCol - 1; col >= targetCol; col -= 1) {
      if (occupiedCols.has(col)) break;
      reach = col;
    }
  }

  return {
    startCol: Math.min(anchorCol, reach),
    endCol: Math.max(anchorCol, reach),
  };
}

export function buildNewReservationUrl(params: {
  kind: 'individual' | 'group';
  roomId?: string;
  from?: string;
  to?: string;
}): string {
  const search = new URLSearchParams();
  search.set('kind', params.kind);
  if (params.roomId) search.set('roomId', params.roomId);
  if (params.from) search.set('from', params.from);
  if (params.to) search.set('to', params.to);
  return `/reservations/new?${search.toString()}`;
}

export function getBoardStatusLabel(
  status: BoardStatus,
  metaMap: Record<BoardStatusOrEmpty, { labelVi: string; labelEn: string }>,
  locale: 'vi' | 'en',
): string {
  const meta = metaMap[status];
  return locale === 'en' ? meta.labelEn : meta.labelVi;
}
