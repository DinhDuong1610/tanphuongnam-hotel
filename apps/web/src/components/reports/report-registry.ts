import { reportDefinitions, type ReportName, Uuid } from '@tpn/contracts';
import { addDaysIso } from '@tpn/ui';

export type ReportFilterKind =
  | 'singleDate'
  | 'month'
  | 'range'
  | 'guestsInHouse'
  | 'occupancy';

export type ReportCategory = 'finance' | 'operations' | 'guests';

export interface ReportMeta {
  slug: ReportName;
  category: ReportCategory;
  filterKind: ReportFilterKind;
  supportsCompanyFilter: boolean;
  isNew?: boolean;
  needsConfirmation?: boolean;
}

export const REPORT_REGISTRY: readonly ReportMeta[] = [
  {
    slug: 'cashier',
    category: 'finance',
    filterKind: 'singleDate',
    supportsCompanyFilter: false,
  },
  {
    slug: 'room-status-daily',
    category: 'operations',
    filterKind: 'range',
    supportsCompanyFilter: true,
  },
  {
    slug: 'monthly-bookings-by-company',
    category: 'operations',
    filterKind: 'month',
    supportsCompanyFilter: true,
  },
  {
    slug: 'front-desk-room-revenue',
    category: 'finance',
    filterKind: 'range',
    supportsCompanyFilter: true,
  },
  {
    slug: 'daily-revenue',
    category: 'finance',
    filterKind: 'range',
    supportsCompanyFilter: true,
  },
  {
    slug: 'stay-list',
    category: 'operations',
    filterKind: 'range',
    supportsCompanyFilter: true,
  },
  {
    slug: 'guests-in-house',
    category: 'guests',
    filterKind: 'guestsInHouse',
    supportsCompanyFilter: true,
  },
  {
    slug: 'occupancy',
    category: 'operations',
    filterKind: 'occupancy',
    supportsCompanyFilter: true,
    isNew: true,
  },
  {
    slug: 'company-debt',
    category: 'finance',
    filterKind: 'range',
    supportsCompanyFilter: true,
    isNew: true,
    needsConfirmation: true,
  },
] as const;

export const REPORT_META_BY_SLUG: Record<ReportName, ReportMeta> = Object.fromEntries(
  REPORT_REGISTRY.map((meta) => [meta.slug, meta]),
) as Record<ReportName, ReportMeta>;

export function isReportSlug(value: string): value is ReportName {
  return Object.prototype.hasOwnProperty.call(reportDefinitions, value);
}

export interface ReportFilterState {
  date: string;
  month: string;
  from: string;
  to: string;
  companyId: string;
  name: string;
  room: string;
  dob: string;
  arrivalDate: string;
  departureDate: string;
  groupBy: 'day' | 'month';
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function getDefaultReportFilters(slug: ReportName, todayIso: string): ReportFilterState {
  const defaultFrom =
    slug === 'room-status-daily' ? todayIso : addDaysIso(todayIso, -6);
  return {
    date: todayIso,
    month: todayIso.slice(0, 7),
    from: defaultFrom,
    to: todayIso,
    companyId: 'ALL',
    name: '',
    room: '',
    dob: '',
    arrivalDate: '',
    departureDate: '',
    groupBy: 'day',
  };
}

export function parseReportFiltersFromSearchParams(
  slug: ReportName,
  searchParams: Pick<URLSearchParams, 'get'>,
  todayIso: string,
): ReportFilterState {
  const defaults = getDefaultReportFilters(slug, todayIso);
  const meta = REPORT_META_BY_SLUG[slug];

  const rawDate = searchParams.get('date');
  const rawMonth = searchParams.get('month');
  const rawFrom = searchParams.get('from');
  const rawTo = searchParams.get('to');
  const rawCompanyId = searchParams.get('companyId');
  const rawGroupBy = searchParams.get('groupBy');
  const rawDob = searchParams.get('dob');
  const rawArrivalDate = searchParams.get('arrivalDate');
  const rawDepartureDate = searchParams.get('departureDate');

  return {
    date: rawDate && ISO_DATE_RE.test(rawDate) ? rawDate : defaults.date,
    month: rawMonth && YEAR_MONTH_RE.test(rawMonth) ? rawMonth : defaults.month,
    from: rawFrom && ISO_DATE_RE.test(rawFrom) ? rawFrom : defaults.from,
    to: rawTo && ISO_DATE_RE.test(rawTo) ? rawTo : defaults.to,
    companyId:
      meta.supportsCompanyFilter && rawCompanyId && Uuid.safeParse(rawCompanyId).success
        ? rawCompanyId
        : 'ALL',
    name: meta.filterKind === 'guestsInHouse' ? (searchParams.get('name') ?? '') : '',
    room: meta.filterKind === 'guestsInHouse' ? (searchParams.get('room') ?? '') : '',
    dob:
      meta.filterKind === 'guestsInHouse' && rawDob && ISO_DATE_RE.test(rawDob) ? rawDob : '',
    arrivalDate:
      meta.filterKind === 'guestsInHouse' && rawArrivalDate && ISO_DATE_RE.test(rawArrivalDate)
        ? rawArrivalDate
        : '',
    departureDate:
      meta.filterKind === 'guestsInHouse' &&
      rawDepartureDate &&
      ISO_DATE_RE.test(rawDepartureDate)
        ? rawDepartureDate
        : '',
    groupBy:
      meta.filterKind === 'occupancy' && rawGroupBy === 'month' ? 'month' : 'day',
  };
}

export function buildReportQueryInput(
  slug: ReportName,
  state: ReportFilterState,
): Record<string, string> {
  const meta = REPORT_META_BY_SLUG[slug];
  if (meta.filterKind === 'singleDate') {
    return { date: state.date };
  }

  const out: Record<string, string> = {};
  if (meta.filterKind === 'month') {
    out.month = state.month;
  } else {
    out.from = state.from;
    out.to = state.to;
  }

  if (meta.supportsCompanyFilter && state.companyId !== 'ALL') {
    out.companyId = state.companyId;
  }

  if (meta.filterKind === 'guestsInHouse') {
    if (state.name.trim()) out.name = state.name.trim();
    if (state.room.trim()) out.room = state.room.trim();
    if (state.dob) out.dob = state.dob;
    if (state.arrivalDate) out.arrivalDate = state.arrivalDate;
    if (state.departureDate) out.departureDate = state.departureDate;
  }

  if (meta.filterKind === 'occupancy') {
    out.groupBy = state.groupBy;
  }

  return out;
}

export function serializeReportSearchParams(
  slug: ReportName,
  state: ReportFilterState,
): URLSearchParams {
  const query = buildReportQueryInput(slug, state);
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    search.set(k, v);
  }
  return search;
}

export type ReportFilterValidationError =
  | 'dateRequired'
  | 'monthRequired'
  | 'rangeRequired'
  | 'rangeOrder'
  | 'rangeMaxDays';

export function validateReportFilterState(
  slug: ReportName,
  state: ReportFilterState,
): ReportFilterValidationError | null {
  const meta = REPORT_META_BY_SLUG[slug];
  if (meta.filterKind === 'singleDate') {
    return ISO_DATE_RE.test(state.date) ? null : 'dateRequired';
  }
  if (meta.filterKind === 'month') {
    return YEAR_MONTH_RE.test(state.month) ? null : 'monthRequired';
  }
  if (!ISO_DATE_RE.test(state.from) || !ISO_DATE_RE.test(state.to)) {
    return 'rangeRequired';
  }
  if (state.from > state.to) {
    return 'rangeOrder';
  }
  const diffMs = Date.parse(`${state.to}T00:00:00Z`) - Date.parse(`${state.from}T00:00:00Z`);
  if (diffMs > 366 * 86_400_000) {
    return 'rangeMaxDays';
  }
  return null;
}
