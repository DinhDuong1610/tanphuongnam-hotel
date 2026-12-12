export interface NavItemConfig {
  id: string;
  labelKey: string;
  href: string;
  matchPath: string;
  matchQuery?: { key: string; value: string };
}

export interface NavGroupConfig {
  id: string;
  labelKey: string;
  href?: string;
  items?: readonly NavItemConfig[];
}

export const APP_NAV_GROUPS: readonly NavGroupConfig[] = [
  {
    id: 'hotel',
    labelKey: 'nav.groups.hotel',
    items: [
      {
        id: 'frontdesk',
        labelKey: 'nav.items.frontdesk',
        href: '/frontdesk',
        matchPath: '/frontdesk',
      },
      {
        id: 'housekeeping',
        labelKey: 'nav.items.housekeeping',
        href: '/housekeeping',
        matchPath: '/housekeeping',
      },
    ],
  },
  {
    id: 'reservations',
    labelKey: 'nav.groups.reservations',
    items: [
      {
        id: 'newIndividual',
        labelKey: 'nav.items.newIndividual',
        href: '/reservations/new?kind=individual',
        matchPath: '/reservations/new',
        matchQuery: { key: 'kind', value: 'individual' },
      },
      {
        id: 'newGroup',
        labelKey: 'nav.items.newGroup',
        href: '/reservations/new?kind=group',
        matchPath: '/reservations/new',
        matchQuery: { key: 'kind', value: 'group' },
      },
      {
        id: 'reservations',
        labelKey: 'nav.items.reservations',
        href: '/reservations',
        matchPath: '/reservations',
      },
      {
        id: 'availability',
        labelKey: 'nav.items.availability',
        href: '/availability',
        matchPath: '/availability',
      },
      {
        id: 'checkIn',
        labelKey: 'nav.items.checkIn',
        href: '/check-in',
        matchPath: '/check-in',
      },
      {
        id: 'checkOut',
        labelKey: 'nav.items.checkOut',
        href: '/check-out',
        matchPath: '/check-out',
      },
      {
        id: 'rates',
        labelKey: 'nav.items.rates',
        href: '/rates',
        matchPath: '/rates',
      },
    ],
  },
  {
    id: 'payments',
    labelKey: 'nav.groups.payments',
    items: [
      {
        id: 'invoices',
        labelKey: 'nav.items.invoices',
        href: '/invoices',
        matchPath: '/invoices',
      },
      {
        id: 'deposits',
        labelKey: 'nav.items.deposits',
        href: '/deposits',
        matchPath: '/deposits',
      },
      {
        id: 'vouchers',
        labelKey: 'nav.items.vouchers',
        href: '/vouchers',
        matchPath: '/vouchers',
      },
    ],
  },
  {
    id: 'residence',
    labelKey: 'nav.groups.residence',
    href: '/residence',
  },
  {
    id: 'reports',
    labelKey: 'nav.groups.reports',
    href: '/reports',
  },
] as const;

export function isNavItemActive(
  item: NavItemConfig,
  pathname: string,
  searchParams: URLSearchParams,
): boolean {
  if (item.matchQuery) {
    return (
      pathname === item.matchPath &&
      searchParams.get(item.matchQuery.key) === item.matchQuery.value
    );
  }
  if (item.matchPath === '/reservations') {
    return pathname === '/reservations';
  }
  return pathname === item.matchPath || pathname.startsWith(`${item.matchPath}/`);
}

export function isNavGroupActive(
  group: NavGroupConfig,
  pathname: string,
  searchParams: URLSearchParams,
): boolean {
  if (group.href) {
    return pathname === group.href || pathname.startsWith(`${group.href}/`);
  }
  return (group.items ?? []).some((item) => isNavItemActive(item, pathname, searchParams));
}
