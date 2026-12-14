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
} as const;
