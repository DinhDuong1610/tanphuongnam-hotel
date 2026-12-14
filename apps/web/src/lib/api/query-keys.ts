export interface PricingQuoteKeyParams {
  roomClassId: string;
  from: string;
  to: string;
  priceTypeId?: string;
  priceVnd?: number | null;
}

export const queryKeys = {
  me: ['auth', 'me'] as const,
  catalog: ['catalog'] as const,
  roomClasses: ['room-classes'] as const,
  board: (from: string, days: number) => ['frontdesk', 'board', from, days] as const,
  availability: (from: string, to: string, roomClassId?: string) =>
    ['availability', from, to, roomClassId ?? null] as const,
  pricingQuote: (params: PricingQuoteKeyParams) =>
    [
      'pricing',
      'quote',
      params.roomClassId,
      params.from,
      params.to,
      params.priceTypeId ?? null,
      params.priceVnd ?? null,
    ] as const,
  guestsSearch: (q: string) => ['guests', 'search', q] as const,
  reservationsSearch: (params: Record<string, unknown>) =>
    ['reservations', 'search', params] as const,
  reservationDetail: (id: string) => ['reservations', 'detail', id] as const,
  staysFeed: (mode: 'check-in' | 'check-out', params: Record<string, unknown>) =>
    ['stays', mode, params] as const,
  folio: (reservationId: string, reservationRoomId?: string) =>
    ['finance', 'folio', reservationId, reservationRoomId ?? null] as const,
  deposits: (params: Record<string, unknown>) => ['finance', 'deposits', params] as const,
  invoices: (params: Record<string, unknown>) => ['finance', 'invoices', params] as const,
  invoicePrint: (id: string) => ['finance', 'invoices', 'print', id] as const,
  vouchers: (params: Record<string, unknown>) => ['finance', 'vouchers', params] as const,
  voucherDetail: (id: string) => ['finance', 'vouchers', 'detail', id] as const,
  debts: (companyId?: string) => ['finance', 'debts', companyId ?? null] as const,
} as const;
