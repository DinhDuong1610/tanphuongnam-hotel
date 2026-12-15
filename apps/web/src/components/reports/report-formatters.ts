import type { CatalogResponse } from '@tpn/contracts';
import { formatDisplayDate, formatDisplayDateTime, formatVnd } from '@tpn/ui';

const REPORT_SOURCE_KEY_BY_RAW: Record<string, string> = {
  WALKIN: 'WALKIN',
  OTA: 'OTA',
  TA: 'TA',
  CORP: 'CORP',
  AGE: 'AGE',
  FIT: 'FIT',
  KHACHQUEN: 'KHACHQUEN',
  'TT CHÂU ÂU': 'MARKET_EUROPE',
  'TT CHAU AU': 'MARKET_EUROPE',
  'CHÂU Á': 'MARKET_ASIA',
  'CHAU A': 'MARKET_ASIA',
};

export function formatReportSourceValue(
  raw: string | null | undefined,
  options: {
    translateSource: (key: string) => string;
    catalog?: CatalogResponse;
  },
): string {
  const trimmed = raw?.trim();
  if (!trimmed) return '—';
  const normalized = trimmed.toUpperCase();

  const catalogMatch =
    options.catalog?.customerTypes.find(
      (item) => item.code.toUpperCase() === normalized || item.name.toUpperCase() === normalized,
    ) ??
    options.catalog?.markets.find(
      (item) => item.code.toUpperCase() === normalized || item.name.toUpperCase() === normalized,
    );

  if (catalogMatch && catalogMatch.name.trim().toUpperCase() !== catalogMatch.code.toUpperCase()) {
    return catalogMatch.name;
  }

  const key = REPORT_SOURCE_KEY_BY_RAW[normalized];
  if (key) {
    return options.translateSource(key);
  }

  return catalogMatch?.name || trimmed;
}

const REPORT_COMPANY_SYSTEM_CODE_KEYS: Record<string, string> = {
  WALKIN: 'WALKIN',
  KHACHQUEN: 'KHACHQUEN',
};

export function formatReportCompanyValue(
  raw: string | null | undefined,
  options: {
    translateSource: (key: string) => string;
  },
): string {
  const trimmed = raw?.trim();
  if (!trimmed) return '—';
  const key = REPORT_COMPANY_SYSTEM_CODE_KEYS[trimmed.toUpperCase()];
  if (key) {
    return options.translateSource(key);
  }
  return trimmed;
}

export function formatReportNationalityValue(
  raw: string | null | undefined,
  options: {
    catalog?: CatalogResponse;
    locale?: string;
  },
): string {
  const trimmed = raw?.trim();
  if (!trimmed) return '—';
  const normalized = trimmed.toUpperCase();
  const nation = options.catalog?.nations.find((item) => item.iso3.toUpperCase() === normalized);
  if (!nation) return trimmed;
  return options.locale === 'en' ? nation.nameEn : nation.nameVi;
}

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
