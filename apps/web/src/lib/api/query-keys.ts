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
  housekeepingBoard: (params: Record<string, unknown> = {}) =>
    ['housekeeping', 'board', params] as const,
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
  staysFeed: (params: Record<string, unknown>) => ['stays', params] as const,
  folio: (reservationId: string, reservationRoomId?: string) =>
    ['finance', 'folio', reservationId, reservationRoomId ?? null] as const,
  deposits: (params: Record<string, unknown>) => ['finance', 'deposits', params] as const,
  depositPrintHtml: (id: string) => ['finance', 'deposits', 'print-html', id] as const,
  invoices: (params: Record<string, unknown>) => ['finance', 'invoices', params] as const,
  invoiceDetail: (id: string) => ['finance', 'invoices', 'detail', id] as const,
  invoicePrintHtml: (id: string, options: Record<string, unknown>) =>
    ['finance', 'invoices', 'print-html', id, options] as const,
  vouchers: (params: Record<string, unknown>) => ['finance', 'vouchers', params] as const,
  voucherDetail: (id: string) => ['finance', 'vouchers', 'detail', id] as const,
  voucherPrintHtml: (id: string) => ['finance', 'vouchers', 'print-html', id] as const,
  registrationCardHtml: (rid: string) =>
    ['reservations', 'rooms', 'registration-card', rid] as const,
  debts: (companyId?: string) => ['finance', 'debts', companyId ?? null] as const,
  report: (name: string, params: Record<string, unknown>) => ['reports', name, params] as const,
  portalSyncStatus: ['portal-sync', 'status'] as const,
  portalSyncDeclarations: (params: Record<string, unknown>) =>
    ['portal-sync', 'declarations', params] as const,
  oneHotelSyncStatus: ['onehotel-sync', 'status'] as const,
} as const;
