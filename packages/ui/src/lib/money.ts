/**
 * Integer VND and decimal USD formatting/parsing helpers.
 * VND values are always integer đồng (never floating point).
 */

export function formatVnd(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  const intVal = Math.trunc(value);
  const sign = intVal < 0 ? '-' : '';
  const digits = String(Math.abs(intVal));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}${grouped}`;
}

export function parseVnd(raw: string, options?: { allowNegative?: boolean }): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const isNegative = Boolean(options?.allowNegative) && trimmed.startsWith('-');
  const digitsOnly = trimmed.replace(/[^\d]/g, '');
  if (!digitsOnly) {
    return null;
  }
  const parsed = Number.parseInt(digitsOnly, 10);
  if (!Number.isSafeInteger(parsed)) {
    return null;
  }
  if (parsed === 0) {
    return 0;
  }
  return isNegative ? -parsed : parsed;
}

export function formatNumberDisplay(value: number | null | undefined, maxFractionDigits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return new Intl.NumberFormat('vi-VN', {
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

export function normalizeDecimalInput(raw: string, allowNegative = false): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    return '';
  }
  const sign = allowNegative && trimmed.startsWith('-') ? '-' : '';
  const cleaned = trimmed.replace(/[^\d.,]/g, '');
  if (!cleaned) {
    return sign;
  }
  // If there is a dot or comma, keep the last separator as decimal separator only when formatting USD/decimals
  return `${sign}${cleaned}`;
}
