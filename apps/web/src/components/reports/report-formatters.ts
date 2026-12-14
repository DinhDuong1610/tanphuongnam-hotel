import { formatDisplayDate, formatDisplayDateTime, formatVnd } from '@tpn/ui';

export function formatReportVnd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '0';
  }
  return formatVnd(value);
}

/** Format a decimal USD string with exactly 2 fraction digits without float conversion. */
export function formatReportUsd(raw: string | null | undefined): string {
  if (!raw) return '0.00';
  const trimmed = raw.trim();
  if (!trimmed) return '0.00';
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [whole = '0', frac = ''] = unsigned.split('.');
  const cleanWhole = whole.replace(/[^\d]/g, '') || '0';
  const cleanFrac = frac.replace(/[^\d]/g, '').padEnd(2, '0').slice(0, 2);
  return `${negative ? '-' : ''}${cleanWhole}.${cleanFrac}`;
}

export function formatReportPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || !Number.isFinite(ratio)) {
    return '0.00%';
  }
  return `${(ratio * 100).toFixed(2)}%`;
}

export function formatReportDateValue(value: string | null | undefined): string {
  if (!value) return '—';
  return formatDisplayDate(value) || value;
}

export function formatReportDateTimeValue(value: string | null | undefined): string {
  if (!value) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatDisplayDate(value) || value;
  }
  return formatDisplayDateTime(value) || formatDisplayDate(value) || value;
}

export function formatReportPeriodValue(period: string): string {
  if (/^\d{4}-\d{2}$/.test(period)) {
    const [year, month] = period.split('-');
    return `${month}/${year}`;
  }
  return formatDisplayDate(period) || period;
}
