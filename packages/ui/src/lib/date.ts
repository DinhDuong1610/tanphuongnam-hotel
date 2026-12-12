import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import customParseFormat from 'dayjs/plugin/customParseFormat.js';
import timezone from 'dayjs/plugin/timezone.js';
import utc from 'dayjs/plugin/utc.js';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(customParseFormat);

export const HOTEL_TIMEZONE = 'Asia/Ho_Chi_Minh';
export const HOTEL_UTC_OFFSET_MINUTES = 7 * 60;
export const DISPLAY_DATE_FORMAT = 'DD/MM/YYYY';
export const DISPLAY_DATETIME_FORMAT = 'DD/MM/YYYY HH:mm';
export const ISO_DATE_FORMAT = 'YYYY-MM-DD';

export const VI_WEEKDAYS_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
export const EN_WEEKDAYS_SHORT = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] as const;

export const VI_MONTHS = [
  'Tháng 1',
  'Tháng 2',
  'Tháng 3',
  'Tháng 4',
  'Tháng 5',
  'Tháng 6',
  'Tháng 7',
  'Tháng 8',
  'Tháng 9',
  'Tháng 10',
  'Tháng 11',
  'Tháng 12',
] as const;

export const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DISPLAY_DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const DISPLAY_DATETIME_RE = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})$/;

/**
 * Parse an ISO date (YYYY-MM-DD) or ISO timestamp in hotel timezone (+07:00)
 * without invoking `new Date()` during SSR/prerender.
 */
export function toHotelDayjs(value: string | null | undefined): dayjs.Dayjs | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (ISO_DATE_RE.test(trimmed)) {
    const parsed = dayjs.utc(`${trimmed}T00:00:00+07:00`).utcOffset(HOTEL_UTC_OFFSET_MINUTES);
    return parsed.isValid() ? parsed : null;
  }
  const parsed = dayjs.utc(trimmed);
  return parsed.isValid() ? parsed.utcOffset(HOTEL_UTC_OFFSET_MINUTES) : null;
}

/** Return today's date in Asia/Ho_Chi_Minh as YYYY-MM-DD (call only on client/events). */
export function todayHotelIso(): string {
  return dayjs().tz(HOTEL_TIMEZONE).format(ISO_DATE_FORMAT);
}

/** Format an ISO date or timestamp into dd/MM/yyyy in Asia/Ho_Chi_Minh. */
export function formatDisplayDate(value: string | null | undefined): string {
  const parsed = toHotelDayjs(value);
  return parsed ? parsed.format(DISPLAY_DATE_FORMAT) : '';
}

/** Format an ISO timestamp into dd/MM/yyyy HH:mm in Asia/Ho_Chi_Minh. */
export function formatDisplayDateTime(value: string | null | undefined): string {
  const parsed = toHotelDayjs(value);
  return parsed ? parsed.format(DISPLAY_DATETIME_FORMAT) : '';
}

/** Strictly parse a user-typed dd/MM/yyyy date into ISO YYYY-MM-DD (or null if invalid). */
export function parseDisplayDate(display: string): string | null {
  const trimmed = display.trim();
  const match = DISPLAY_DATE_RE.exec(trimmed);
  if (!match) {
    return null;
  }
  const day = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const year = Number.parseInt(match[3]!, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const isoCandidate = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const parsed = dayjs.utc(`${isoCandidate}T00:00:00+07:00`).utcOffset(HOTEL_UTC_OFFSET_MINUTES);
  if (
    !parsed.isValid() ||
    parsed.year() !== year ||
    parsed.month() + 1 !== month ||
    parsed.date() !== day
  ) {
    return null;
  }
  return isoCandidate;
}

/** Strictly parse dd/MM/yyyy HH:mm into an ISO-8601 timestamp with +07:00 offset. */
export function parseDisplayDateTime(display: string): string | null {
  const trimmed = display.trim();
  const match = DISPLAY_DATETIME_RE.exec(trimmed);
  if (!match) {
    return null;
  }
  const hour = Number.parseInt(match[4]!, 10);
  const minute = Number.parseInt(match[5]!, 10);
  if (hour > 23 || minute > 59) {
    return null;
  }
  const isoDate = parseDisplayDate(`${match[1]}/${match[2]}/${match[3]}`);
  if (!isoDate) {
    return null;
  }
  return toHotelIsoDateTime(isoDate, hour, minute);
}

/** Combine an ISO YYYY-MM-DD date and HH:mm time in Asia/Ho_Chi_Minh to ISO offset timestamp. */
export function toHotelIsoDateTime(isoDate: string, hours: number, minutes: number): string | null {
  if (!ISO_DATE_RE.test(isoDate)) {
    return null;
  }
  const hh = String(Math.max(0, Math.min(23, Math.trunc(hours)))).padStart(2, '0');
  const mm = String(Math.max(0, Math.min(59, Math.trunc(minutes)))).padStart(2, '0');
  const d = dayjs.utc(`${isoDate}T${hh}:${mm}:00+07:00`).utcOffset(HOTEL_UTC_OFFSET_MINUTES);
  if (!d.isValid()) {
    return null;
  }
  return `${d.format('YYYY-MM-DDTHH:mm:ss')}+07:00`;
}

export interface CalendarCell {
  iso: string;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
}

/** Build a 42-cell (6x7, Monday-first) calendar matrix for year + 0-indexed month. */
export function getCalendarGrid(
  year: number,
  monthIndex: number,
  todayIso?: string | null,
): CalendarCell[] {
  const firstIso = `${String(year).padStart(4, '0')}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const firstOfMonth = dayjs.utc(`${firstIso}T00:00:00+07:00`).utcOffset(HOTEL_UTC_OFFSET_MINUTES);
  // dayjs .day(): 0 = Sunday .. 6 = Saturday. Convert to Monday-first index (0 = Mon .. 6 = Sun)
  const firstWeekday = (firstOfMonth.day() + 6) % 7;
  const gridStart = firstOfMonth.subtract(firstWeekday, 'day');

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const current = gridStart.add(i, 'day');
    const iso = current.format(ISO_DATE_FORMAT);
    cells.push({
      iso,
      day: current.date(),
      inCurrentMonth: current.month() === monthIndex && current.year() === year,
      isToday: Boolean(todayIso && iso === todayIso),
    });
  }
  return cells;
}

export function addDaysIso(isoDate: string, days: number): string {
  const parsed = toHotelDayjs(isoDate);
  if (!parsed) {
    return isoDate;
  }
  return parsed.add(days, 'day').format(ISO_DATE_FORMAT);
}
