import {
  AssignRoomRequest,
  AvailabilityQuery,
  AvailabilityResponse,
  BoardQuery,
  BoardResponse,
  BulkHkStatusRequest,
  CancelRequest,
  CatalogResponse,
  ChangePasswordRequest,
  CleanFloorResponse,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateDeposit,
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  CreateInvoice,
  CreatePaymentTransfer,
  CreatePaymentVoucher,
  DebtQuery,
  DebtResponse,
  Deposit,
  DepositSearchQuery,
  DepositSearchResponse,
  FinanceCancel,
  Folio,
  FolioQuery,
  GuestSearchResponse,
  HousekeepingBoardQuery,
  HousekeepingBoardResponse,
  Invoice,
  InvoicePrintQuery,
  InvoiceSearchQuery,
  InvoiceSearchResponse,
  IsoDate,
  LoginRequest,
  MoveRoomRequest,
  OneHotelSyncBatchRequest,
  OneHotelSyncBatchResponse,
  OneHotelSyncFinishRequest,
  OneHotelSyncRun,
  OneHotelSyncRunStartRequest,
  OneHotelSyncStatus,
  PaymentTransfer,
  PaymentVoucher,
  PaymentVoucherSearchQuery,
  PaymentVoucherSearchResponse,
  PortalDeclarationPage,
  PortalDeclarationQuery,
  PortalSyncBatchRequest,
  PortalSyncBatchResponse,
  PortalSyncFinishRequest,
  PortalSyncRun,
  PortalSyncRunStartRequest,
  PortalSyncStatus,
  PriceQuoteResponse,
  RefundDeposit,
  reportDefinitions,
  type ReportName,
  Reservation,
  ReservationRoom,
  ReservationSearchQuery,
  ReservationSearchResponse,
  Room,
  RoomClass,
  SessionResponse,
  SetHkStatusRequest,
  StayBulkResponse,
  StayListQuery,
  StayListResponse,
  StayRoomUpdate,
  StayRow,
  StaySelection,
  UpdatePaymentVoucher,
  UpdateRoomClassPriceRequest,
  UpdateRoomVisibilityRequest,
  Uuid,
  Vnd,
} from '@tpn/contracts';
import { z } from 'zod';
import {
  ApiClientError,
  type BlobDownloadResult,
  apiBlobRequest,
  apiRequest,
  getApiBaseUrl,
  mapHttpStatusToErrorCode,
} from './client';

const EmptyResponse = z.void();
const RoomClassListResponse = z.array(RoomClass);
const HkStatusUpdateResponse = CleanFloorResponse.omit({ floor: true });
const FloorParamSchema = z.coerce.number().int().min(0).max(999);

export type AvailabilityQueryInput = z.input<typeof AvailabilityQuery>;
export type AvailabilityData = z.infer<typeof AvailabilityResponse>;
export type PriceQuoteData = z.infer<typeof PriceQuoteResponse>;
export type GuestSearchData = z.infer<typeof GuestSearchResponse>;
export type CreateCompanyInput = z.input<typeof CreateCompanyRequest>;
export type CreateContactInput = z.input<typeof CreateContactRequest>;
export type ContactData = z.infer<typeof Contact>;
export type ReservationSearchQueryInput = z.input<typeof ReservationSearchQuery>;
export type ReservationSearchRowData = z.infer<typeof ReservationSearchResponse>['items'][number];
export type ReservationSearchData = z.infer<typeof ReservationSearchResponse>;
export type UpdateRoomClassPriceInput = z.input<typeof UpdateRoomClassPriceRequest>;
export type UpdateRoomVisibilityInput = z.input<typeof UpdateRoomVisibilityRequest>;

export interface UpdateReservationHeaderInput {
  companyId?: string | null;
  contactId?: string | null;
  customerTypeId?: string | null;
  marketId?: string | null;
  provinceId?: string | null;
  salePlaceId?: string | null;
  bookerName?: string | null;
  bookerPhone?: string | null;
  bookerEmail?: string | null;
  fax?: string | null;
  groupCode?: string | null;
  groupName?: string | null;
  otaRef?: string | null;
  paymentMethodId?: string;
  currency?: 'VND' | 'USD';
  exchangeRate?: number;
  companyPaysRoom?: boolean;
  companyPaysService?: boolean;
  hidePriceOnInvoice?: boolean;
  showGuestName?: boolean;
  confirmed?: boolean;
  note?: string | null;
}

export type StaySelectionInput = z.input<typeof StaySelection>;
export type MoveRoomInput = z.input<typeof MoveRoomRequest>;
export type StayRoomUpdateInput = z.input<typeof StayRoomUpdate>;
export type UpdateReservationRoomInput = StayRoomUpdateInput;
export type StayBulkData = z.infer<typeof StayBulkResponse>;
export type StayListQueryInput = z.input<typeof StayListQuery>;
export type StayRowData = z.infer<typeof StayRow>;
export type StayListData = z.infer<typeof StayListResponse>;
export type HousekeepingBoardQueryInput = z.input<typeof HousekeepingBoardQuery>;
export type HousekeepingRoomData = HousekeepingBoardResponse['rooms'][number];
export type SetHkStatusInput = z.input<typeof SetHkStatusRequest>;
export type BulkHkStatusInput = z.input<typeof BulkHkStatusRequest>;
export type HkStatusUpdateData = z.infer<typeof HkStatusUpdateResponse>;

export const PriceQuoteParamsSchema = z.object({
  roomClassId: Uuid,
  from: IsoDate,
  to: IsoDate,
  priceTypeId: Uuid.optional(),
  priceVnd: Vnd.min(0).optional(),
});
export type PriceQuoteParams = z.infer<typeof PriceQuoteParamsSchema>;

export const authApi = {
  me(signal?: AbortSignal): Promise<SessionResponse> {
    return apiRequest('/auth/me', {
      method: 'GET',
      responseSchema: SessionResponse,
      signal,
    });
  },

  login(input: LoginRequest): Promise<SessionResponse> {
    return apiRequest('/auth/login', {
      method: 'POST',
      body: input,
      bodySchema: LoginRequest,
      responseSchema: SessionResponse,
    });
  },

  logout(): Promise<void> {
    return apiRequest('/auth/logout', {
      method: 'POST',
      responseSchema: EmptyResponse,
    });
  },

  changePassword(input: ChangePasswordRequest): Promise<void> {
    return apiRequest('/auth/change-password', {
      method: 'POST',
      body: input,
      bodySchema: ChangePasswordRequest,
      responseSchema: EmptyResponse,
    });
  },
};

export const catalogApi = {
  getCatalog(signal?: AbortSignal): Promise<CatalogResponse> {
    return apiRequest('/catalog', {
      method: 'GET',
      responseSchema: CatalogResponse,
      signal,
    });
  },
};

export const roomClassesApi = {
  list(signal?: AbortSignal): Promise<RoomClass[]> {
    return apiRequest('/room-classes', {
      method: 'GET',
      responseSchema: RoomClassListResponse,
      signal,
    });
  },

  updatePrice(id: string, input: UpdateRoomClassPriceInput): Promise<RoomClass> {
    const validId = Uuid.parse(id);
    return apiRequest(`/room-classes/${validId}`, {
      method: 'PATCH',
      body: input,
      bodySchema: UpdateRoomClassPriceRequest,
      responseSchema: RoomClass,
    });
  },
};

export const roomsApi = {
  updateVisibility(id: string, input: UpdateRoomVisibilityInput): Promise<Room> {
    const validId = Uuid.parse(id);
    return apiRequest(`/rooms/${validId}/visibility`, {
      method: 'PATCH',
      body: input,
      bodySchema: UpdateRoomVisibilityRequest,
      responseSchema: Room,
    });
  },
};

export const boardApi = {
  get(params: BoardQuery, signal?: AbortSignal): Promise<BoardResponse> {
    const validated = BoardQuery.parse(params);
    const search = new URLSearchParams({
      from: validated.from,
      days: String(validated.days),
    });
    return apiRequest(`/frontdesk/board?${search.toString()}`, {
      method: 'GET',
      responseSchema: BoardResponse,
      signal,
    });
  },
};

export const availabilityApi = {
  get(params: AvailabilityQueryInput, signal?: AbortSignal): Promise<AvailabilityData> {
    const validated = AvailabilityQuery.parse(params);
    const search = new URLSearchParams({
      from: validated.from,
      to: validated.to,
    });
    if (validated.roomClassId) {
      search.set('roomClassId', validated.roomClassId);
    }
    return apiRequest(`/availability?${search.toString()}`, {
      method: 'GET',
      responseSchema: AvailabilityResponse,
      signal,
    });
  },
};

export const pricingApi = {
  quote(params: PriceQuoteParams, signal?: AbortSignal): Promise<PriceQuoteData> {
    const validated = PriceQuoteParamsSchema.parse(params);
    const search = new URLSearchParams({
      roomClassId: validated.roomClassId,
      from: validated.from,
      to: validated.to,
    });
    if (validated.priceTypeId) {
      search.set('priceTypeId', validated.priceTypeId);
    }
    if (validated.priceVnd !== undefined) {
      search.set('priceVnd', String(validated.priceVnd));
    }
    return apiRequest(`/pricing/quote?${search.toString()}`, {
      method: 'GET',
      responseSchema: PriceQuoteResponse,
      signal,
    });
  },
};

export const companiesApi = {
  create(input: CreateCompanyInput): Promise<Company> {
    return apiRequest('/companies', {
      method: 'POST',
      body: input,
      bodySchema: CreateCompanyRequest,
      responseSchema: Company,
    });
  },

  createContact(companyId: string, input: CreateContactInput): Promise<ContactData> {
    const validCompanyId = Uuid.parse(companyId);
    return apiRequest(`/companies/${validCompanyId}/contacts`, {
      method: 'POST',
      body: input,
      bodySchema: CreateContactRequest,
      responseSchema: Contact,
    });
  },
};

export const guestsApi = {
  search(q: string, signal?: AbortSignal): Promise<GuestSearchData> {
    const search = new URLSearchParams({ q: q.trim() });
    return apiRequest(`/guests?${search.toString()}`, {
      method: 'GET',
      responseSchema: GuestSearchResponse,
      signal,
    });
  },
};

export const reservationsApi = {
  createIndividual(input: z.input<typeof CreateIndividualReservationRequest>): Promise<Reservation> {
    return apiRequest('/reservations/individual', {
      method: 'POST',
      body: input,
      bodySchema: CreateIndividualReservationRequest,
      responseSchema: Reservation,
    });
  },

  createGroup(input: z.input<typeof CreateGroupReservationRequest>): Promise<Reservation> {
    return apiRequest('/reservations/group', {
      method: 'POST',
      body: input,
      bodySchema: CreateGroupReservationRequest,
      responseSchema: Reservation,
    });
  },

  search(params: ReservationSearchQueryInput, signal?: AbortSignal): Promise<ReservationSearchData> {
    const validated = ReservationSearchQuery.parse(params);
    const search = new URLSearchParams({
      page: String(validated.page),
      pageSize: String(validated.pageSize),
    });

    const optionalStrings: Array<
      [
        keyof Pick<
          typeof validated,
          | 'arrivalFrom'
          | 'arrivalTo'
          | 'departureFrom'
          | 'departureTo'
          | 'createdFrom'
          | 'createdTo'
          | 'code'
          | 'groupCode'
          | 'groupName'
          | 'guestName'
          | 'bookerName'
        >,
        string | undefined,
      ]
    > = [
      ['arrivalFrom', validated.arrivalFrom],
      ['arrivalTo', validated.arrivalTo],
      ['departureFrom', validated.departureFrom],
      ['departureTo', validated.departureTo],
      ['createdFrom', validated.createdFrom],
      ['createdTo', validated.createdTo],
      ['code', validated.code],
      ['groupCode', validated.groupCode],
      ['groupName', validated.groupName],
      ['guestName', validated.guestName],
      ['bookerName', validated.bookerName],
    ];

    for (const [key, value] of optionalStrings) {
      if (value && value.trim().length > 0) {
        search.set(key, value.trim());
      }
    }

    if (validated.state && validated.state.length > 0) {
      for (const item of validated.state) {
        search.append('state', item);
      }
    }

    return apiRequest(`/reservations?${search.toString()}`, {
      method: 'GET',
      responseSchema: ReservationSearchResponse,
      signal,
    });
  },

  get(id: string, signal?: AbortSignal): Promise<Reservation> {
    const validId = Uuid.parse(id);
    return apiRequest(`/reservations/${validId}`, {
      method: 'GET',
      responseSchema: Reservation,
      signal,
    });
  },

  updateHeader(id: string, input: UpdateReservationHeaderInput): Promise<Reservation> {
    const validId = Uuid.parse(id);
    return apiRequest(`/reservations/${validId}`, {
      method: 'PATCH',
      body: input,
      responseSchema: Reservation,
    });
  },

  updateRoom(rid: string, input: UpdateReservationRoomInput): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}`, {
      method: 'PATCH',
      body: input,
      responseSchema: ReservationRoom,
    });
  },

  assignRoom(
    reservationId: string,
    reservationRoomId: string,
    input: z.input<typeof AssignRoomRequest>,
  ): Promise<Reservation> {
    const validId = Uuid.parse(reservationId);
    const validRid = Uuid.parse(reservationRoomId);
    return apiRequest(`/reservations/${validId}/rooms/${validRid}/assign`, {
      method: 'POST',
      body: input,
      bodySchema: AssignRoomRequest,
      responseSchema: Reservation,
    });
  },

  autoAssign(reservationId: string): Promise<Reservation> {
    const validId = Uuid.parse(reservationId);
    return apiRequest(`/reservations/${validId}/auto-assign`, {
      method: 'POST',
      responseSchema: Reservation,
    });
  },

  confirm(reservationId: string): Promise<Reservation> {
    const validId = Uuid.parse(reservationId);
    return apiRequest(`/reservations/${validId}/confirm`, {
      method: 'POST',
      responseSchema: Reservation,
    });
  },

  cancel(reservationId: string, input?: z.input<typeof CancelRequest>): Promise<Reservation> {
    const validId = Uuid.parse(reservationId);
    return apiRequest(`/reservations/${validId}/cancel`, {
      method: 'POST',
      body: input ?? {},
      bodySchema: CancelRequest,
      responseSchema: Reservation,
    });
  },

  cancelRoom(rid: string, input?: z.input<typeof CancelRequest>): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/cancel`, {
      method: 'POST',
      body: input ?? {},
      bodySchema: CancelRequest,
      responseSchema: ReservationRoom,
    });
  },

  noShowRoom(rid: string): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/no-show`, {
      method: 'POST',
      responseSchema: ReservationRoom,
    });
  },

  revertNoShowRoom(rid: string): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/revert-no-show`, {
      method: 'POST',
      responseSchema: ReservationRoom,
    });
  },

  checkInRoom(rid: string): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/check-in`, {
      method: 'POST',
      responseSchema: ReservationRoom,
    });
  },

  checkOutRoom(rid: string): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/check-out`, {
      method: 'POST',
      responseSchema: ReservationRoom,
    });
  },

  restoreCheckInRoom(rid: string): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/restore-check-in`, {
      method: 'POST',
      responseSchema: ReservationRoom,
    });
  },

  revertCheckInRoom(rid: string): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/revert-check-in`, {
      method: 'POST',
      responseSchema: ReservationRoom,
    });
  },

  bulkCheckIns(input: StaySelectionInput): Promise<StayBulkData> {
    return apiRequest('/check-ins', {
      method: 'POST',
      body: input,
      bodySchema: StaySelection,
      responseSchema: StayBulkResponse,
    });
  },

  bulkCheckOuts(input: StaySelectionInput): Promise<StayBulkData> {
    return apiRequest('/check-outs', {
      method: 'POST',
      body: input,
      bodySchema: StaySelection,
      responseSchema: StayBulkResponse,
    });
  },

  bulkRestoreCheckIns(input: StaySelectionInput): Promise<StayBulkData> {
    return apiRequest('/restore-check-ins', {
      method: 'POST',
      body: input,
      bodySchema: StaySelection,
      responseSchema: StayBulkResponse,
    });
  },

  moveRoom(rid: string, input: MoveRoomInput): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/move`, {
      method: 'POST',
      body: input,
      bodySchema: MoveRoomRequest,
      responseSchema: ReservationRoom,
    });
  },

  registrationCardHtmlUrl(rid: string): string {
    const validRid = Uuid.parse(rid);
    return `${getApiBaseUrl()}/reservation-rooms/${validRid}/registration-card`;
  },

  fetchRegistrationCardHtml(rid: string, signal?: AbortSignal): Promise<string> {
    return fetchPrintHtmlDocument(reservationsApi.registrationCardHtmlUrl(rid), signal);
  },
};

export const staysApi = {
  list(params: StayListQueryInput, signal?: AbortSignal): Promise<StayListData> {
    const validated = StayListQuery.parse(params);
    const search = buildQuerySearchParams(validated);
    return apiRequest(`/stays?${search.toString()}`, {
      method: 'GET',
      responseSchema: StayListResponse,
      signal,
    });
  },
};

export type DepositSearchQueryInput = z.input<typeof DepositSearchQuery>;
export type DepositSearchData = z.infer<typeof DepositSearchResponse>;
export type CreateDepositInput = z.input<typeof CreateDeposit>;
export type RefundDepositInput = z.input<typeof RefundDeposit>;
export type InvoiceSearchQueryInput = z.input<typeof InvoiceSearchQuery>;
export type InvoiceSearchData = z.infer<typeof InvoiceSearchResponse>;
export type CreateInvoiceInput = z.input<typeof CreateInvoice>;
export type CreatePaymentTransferInput = z.input<typeof CreatePaymentTransfer>;
export type PaymentVoucherSearchQueryInput = z.input<typeof PaymentVoucherSearchQuery>;
export type PaymentVoucherSearchData = z.infer<typeof PaymentVoucherSearchResponse>;
export type CreatePaymentVoucherInput = z.input<typeof CreatePaymentVoucher>;
export type UpdatePaymentVoucherInput = z.input<typeof UpdatePaymentVoucher>;
export type FinanceCancelInput = z.input<typeof FinanceCancel>;
export type DebtQueryInput = z.input<typeof DebtQuery>;
export type DebtData = z.infer<typeof DebtResponse>;

async function fetchPrintHtmlDocument(url: string, signal?: AbortSignal): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: 'text/html',
      },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(0, {
      code: 'NETWORK_ERROR',
      message: 'Không thể kết nối tới máy chủ để tải bản in.',
    });
  }

  if (!response.ok) {
    throw new ApiClientError(response.status, {
      code: mapHttpStatusToErrorCode(response.status),
      message: 'Không tải được bản in từ máy chủ.',
    });
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().includes('text/html')) {
    throw new ApiClientError(response.status, {
      code: 'INVALID_RESPONSE',
      message: 'Máy chủ không trả về định dạng bản in HTML (text/html).',
    });
  }

  return response.text();
}

function buildQuerySearchParams(validated: Record<string, unknown>): URLSearchParams {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(validated)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed.length > 0) {
        search.set(key, trimmed);
      }
      continue;
    }
    search.set(key, String(value));
  }
  return search;
}

export const folioApi = {
  get(reservationId: string, reservationRoomId?: string, signal?: AbortSignal): Promise<Folio> {
    const validId = Uuid.parse(reservationId);
    const validatedQuery = FolioQuery.parse(reservationRoomId ? { reservationRoomId } : {});
    const search = buildQuerySearchParams(validatedQuery);
    const suffix = search.toString() ? `?${search.toString()}` : '';
    return apiRequest(`/reservations/${validId}/folio${suffix}`, {
      method: 'GET',
      responseSchema: Folio,
      signal,
    });
  },
};

export const depositsApi = {
  list(params: DepositSearchQueryInput = {}, signal?: AbortSignal): Promise<DepositSearchData> {
    const validated = DepositSearchQuery.parse(params);
    const search = buildQuerySearchParams(validated);
    return apiRequest(`/deposits?${search.toString()}`, {
      method: 'GET',
      responseSchema: DepositSearchResponse,
      signal,
    });
  },

  create(input: CreateDepositInput): Promise<Deposit> {
    return apiRequest('/deposits', {
      method: 'POST',
      body: input,
      bodySchema: CreateDeposit,
      responseSchema: Deposit,
    });
  },

  refund(id: string, input: RefundDepositInput): Promise<Deposit> {
    const validId = Uuid.parse(id);
    return apiRequest(`/deposits/${validId}/refund`, {
      method: 'POST',
      body: input,
      bodySchema: RefundDeposit,
      responseSchema: Deposit,
    });
  },

  cancel(id: string, input: FinanceCancelInput): Promise<Deposit> {
    const validId = Uuid.parse(id);
    return apiRequest(`/deposits/${validId}/cancel`, {
      method: 'POST',
      body: input,
      bodySchema: FinanceCancel,
      responseSchema: Deposit,
    });
  },

  printHtmlUrl(id: string): string {
    const validId = Uuid.parse(id);
    return `${getApiBaseUrl()}/deposits/${validId}/print`;
  },

  fetchPrintHtml(id: string, signal?: AbortSignal): Promise<string> {
    return fetchPrintHtmlDocument(depositsApi.printHtmlUrl(id), signal);
  },
};

export const invoicesApi = {
  list(params: InvoiceSearchQueryInput = {}, signal?: AbortSignal): Promise<InvoiceSearchData> {
    const validated = InvoiceSearchQuery.parse(params);
    const search = buildQuerySearchParams(validated);
    return apiRequest(`/invoices?${search.toString()}`, {
      method: 'GET',
      responseSchema: InvoiceSearchResponse,
      signal,
    });
  },

  create(input: CreateInvoiceInput): Promise<Invoice> {
    return apiRequest('/invoices', {
      method: 'POST',
      body: input,
      bodySchema: CreateInvoice,
      responseSchema: Invoice,
    });
  },

  cancel(id: string, input: FinanceCancelInput): Promise<Invoice> {
    const validId = Uuid.parse(id);
    return apiRequest(`/invoices/${validId}/cancel`, {
      method: 'POST',
      body: input,
      bodySchema: FinanceCancel,
      responseSchema: Invoice,
    });
  },

  get(id: string, signal?: AbortSignal): Promise<Invoice> {
    const validId = Uuid.parse(id);
    return apiRequest(`/invoices/${validId}`, {
      method: 'GET',
      responseSchema: Invoice,
      signal,
    });
  },

  printHtmlUrl(id: string, options: InvoicePrintQuery = {}): string {
    const validId = Uuid.parse(id);
    const search = new URLSearchParams();
    if (options.hidePrice !== undefined) {
      search.set('hidePrice', String(options.hidePrice));
    }
    if (options.groupByPrice !== undefined) {
      search.set('groupByPrice', String(options.groupByPrice));
    }
    if (options.currency) {
      search.set('currency', options.currency);
    }
    if (options.combined !== undefined) {
      search.set('combined', String(options.combined));
    }
    const suffix = search.toString() ? `?${search.toString()}` : '';
    return `${getApiBaseUrl()}/invoices/${validId}/print${suffix}`;
  },

  fetchPrintHtml(
    id: string,
    options: InvoicePrintQuery = {},
    signal?: AbortSignal,
  ): Promise<string> {
    return fetchPrintHtmlDocument(invoicesApi.printHtmlUrl(id, options), signal);
  },
};

export const paymentTransfersApi = {
  create(input: CreatePaymentTransferInput): Promise<PaymentTransfer> {
    return apiRequest('/payment-transfers', {
      method: 'POST',
      body: input,
      bodySchema: CreatePaymentTransfer,
      responseSchema: PaymentTransfer,
    });
  },

  cancel(id: string, input: FinanceCancelInput): Promise<PaymentTransfer> {
    const validId = Uuid.parse(id);
    return apiRequest(`/payment-transfers/${validId}/cancel`, {
      method: 'POST',
      body: input,
      bodySchema: FinanceCancel,
      responseSchema: PaymentTransfer,
    });
  },
};

export const paymentVouchersApi = {
  list(
    params: PaymentVoucherSearchQueryInput = {},
    signal?: AbortSignal,
  ): Promise<PaymentVoucherSearchData> {
    const validated = PaymentVoucherSearchQuery.parse(params);
    const search = buildQuerySearchParams(validated);
    return apiRequest(`/payment-vouchers?${search.toString()}`, {
      method: 'GET',
      responseSchema: PaymentVoucherSearchResponse,
      signal,
    });
  },

  get(id: string, signal?: AbortSignal): Promise<PaymentVoucher> {
    const validId = Uuid.parse(id);
    return apiRequest(`/payment-vouchers/${validId}`, {
      method: 'GET',
      responseSchema: PaymentVoucher,
      signal,
    });
  },

  create(input: CreatePaymentVoucherInput): Promise<PaymentVoucher> {
    return apiRequest('/payment-vouchers', {
      method: 'POST',
      body: input,
      bodySchema: CreatePaymentVoucher,
      responseSchema: PaymentVoucher,
    });
  },

  update(id: string, input: UpdatePaymentVoucherInput): Promise<PaymentVoucher> {
    const validId = Uuid.parse(id);
    return apiRequest(`/payment-vouchers/${validId}`, {
      method: 'PATCH',
      body: input,
      bodySchema: UpdatePaymentVoucher,
      responseSchema: PaymentVoucher,
    });
  },

  remove(id: string, input: FinanceCancelInput): Promise<PaymentVoucher> {
    const validId = Uuid.parse(id);
    return apiRequest(`/payment-vouchers/${validId}`, {
      method: 'DELETE',
      body: input,
      bodySchema: FinanceCancel,
      responseSchema: PaymentVoucher,
    });
  },

  cancel(id: string, input: FinanceCancelInput): Promise<PaymentVoucher> {
    const validId = Uuid.parse(id);
    return apiRequest(`/payment-vouchers/${validId}/cancel`, {
      method: 'POST',
      body: input,
      bodySchema: FinanceCancel,
      responseSchema: PaymentVoucher,
    });
  },

  printHtmlUrl(id: string): string {
    const validId = Uuid.parse(id);
    return `${getApiBaseUrl()}/payment-vouchers/${validId}/print`;
  },

  fetchPrintHtml(id: string, signal?: AbortSignal): Promise<string> {
    return fetchPrintHtmlDocument(paymentVouchersApi.printHtmlUrl(id), signal);
  },
};

export const debtsApi = {
  list(params: DebtQueryInput = {}, signal?: AbortSignal): Promise<DebtData> {
    const validated = DebtQuery.parse(params);
    const search = buildQuerySearchParams(validated);
    const suffix = search.toString() ? `?${search.toString()}` : '';
    return apiRequest(`/debts${suffix}`, {
      method: 'GET',
      responseSchema: DebtResponse,
      signal,
    });
  },
};

export const housekeepingApi = {
  board(
    params: HousekeepingBoardQueryInput = {},
    signal?: AbortSignal,
  ): Promise<HousekeepingBoardResponse> {
    const validated = HousekeepingBoardQuery.parse(params);
    const search = buildQuerySearchParams(validated);
    const suffix = search.toString() ? `?${search.toString()}` : '';
    return apiRequest(`/housekeeping/board${suffix}`, {
      method: 'GET',
      responseSchema: HousekeepingBoardResponse,
      signal,
    });
  },

  setRoomStatus(id: string, input: SetHkStatusInput): Promise<HkStatusUpdateData> {
    const validId = Uuid.parse(id);
    return apiRequest(`/rooms/${validId}/hk-status`, {
      method: 'POST',
      body: input,
      bodySchema: SetHkStatusRequest,
      responseSchema: HkStatusUpdateResponse,
    });
  },

  bulkSetStatus(input: BulkHkStatusInput): Promise<HkStatusUpdateData> {
    return apiRequest('/rooms/hk-status', {
      method: 'POST',
      body: input,
      bodySchema: BulkHkStatusRequest,
      responseSchema: HkStatusUpdateResponse,
    });
  },

  cleanFloor(floor: number): Promise<CleanFloorResponse> {
    const validFloor = FloorParamSchema.parse(floor);
    return apiRequest(`/floors/${validFloor}/clean`, {
      method: 'POST',
      responseSchema: CleanFloorResponse,
    });
  },
};

export const REPORT_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const REPORT_PDF_MIME = 'application/pdf';

export type ReportQueryInputMap = {
  [K in ReportName]: Omit<z.input<(typeof reportDefinitions)[K]['query']>, 'format'>;
};

export type ReportResponseDataMap = {
  [K in ReportName]: z.infer<(typeof reportDefinitions)[K]['response']>;
};

function getReportPeriodFrom(query: Record<string, unknown>): string {
  if (typeof query.date === 'string') return query.date;
  if (typeof query.month === 'string') return `${query.month}-01`;
  if (typeof query.from === 'string') return query.from;
  return 'report';
}

export const reportsApi = {
  get<K extends ReportName>(
    name: K,
    params: ReportQueryInputMap[K],
    signal?: AbortSignal,
  ): Promise<ReportResponseDataMap[K]> {
    const def = reportDefinitions[name];
    const validated = def.query.parse({ ...params, format: 'json' }) as Record<string, unknown>;
    const search = buildQuerySearchParams(validated);
    return apiRequest(`/reports/${name}?${search.toString()}`, {
      method: 'GET',
      responseSchema: def.response as unknown as z.ZodType<ReportResponseDataMap[K]>,
      signal,
    });
  },

  downloadExport<K extends ReportName>(
    name: K,
    params: ReportQueryInputMap[K],
    format: 'xlsx' | 'pdf',
    signal?: AbortSignal,
  ): Promise<BlobDownloadResult> {
    const def = reportDefinitions[name];
    const validated = def.query.parse({ ...params, format }) as Record<string, unknown>;
    const search = buildQuerySearchParams(validated);
    const periodFrom = getReportPeriodFrom(validated);
    return apiBlobRequest(`/reports/${name}?${search.toString()}`, {
      accept: format === 'xlsx' ? REPORT_XLSX_MIME : REPORT_PDF_MIME,
      fallbackFilename: `${name}-${periodFrom}.${format}`,
      signal,
    });
  },
};

export type PortalDeclarationQueryInput = z.input<typeof PortalDeclarationQuery>;
export type PortalSyncRunStartInput = z.input<typeof PortalSyncRunStartRequest>;
export type PortalSyncBatchInput = z.input<typeof PortalSyncBatchRequest>;
export type PortalSyncFinishInput = z.input<typeof PortalSyncFinishRequest>;

export const portalSyncApi = {
  getStatus(signal?: AbortSignal): Promise<PortalSyncStatus> {
    return apiRequest('/portal-sync/status', {
      method: 'GET',
      responseSchema: PortalSyncStatus,
      signal,
    });
  },

  startRun(input: PortalSyncRunStartInput): Promise<PortalSyncRun> {
    return apiRequest('/portal-sync/runs', {
      method: 'POST',
      body: input,
      bodySchema: PortalSyncRunStartRequest,
      responseSchema: PortalSyncRun,
    });
  },

  submitBatch(
    runId: string,
    input: PortalSyncBatchInput,
    signal?: AbortSignal,
  ): Promise<PortalSyncBatchResponse> {
    const validId = Uuid.parse(runId);
    return apiRequest(`/portal-sync/runs/${validId}/batches`, {
      method: 'POST',
      body: input,
      bodySchema: PortalSyncBatchRequest,
      responseSchema: PortalSyncBatchResponse,
      signal,
    });
  },

  finishRun(
    runId: string,
    input: PortalSyncFinishInput,
  ): Promise<PortalSyncRun> {
    const validId = Uuid.parse(runId);
    return apiRequest(`/portal-sync/runs/${validId}/finish`, {
      method: 'POST',
      body: input,
      bodySchema: PortalSyncFinishRequest,
      responseSchema: PortalSyncRun,
    });
  },

  listDeclarations(
    params: PortalDeclarationQueryInput = {},
    signal?: AbortSignal,
  ): Promise<PortalDeclarationPage> {
    const validated = PortalDeclarationQuery.parse(params);
    const search = buildQuerySearchParams(validated);
    const suffix = search.toString() ? `?${search.toString()}` : '';
    return apiRequest(`/portal-sync/declarations${suffix}`, {
      method: 'GET',
      responseSchema: PortalDeclarationPage,
      signal,
    });
  },
};

export type OneHotelSyncRunStartInput = z.input<typeof OneHotelSyncRunStartRequest>;
export type OneHotelSyncBatchInput = z.input<typeof OneHotelSyncBatchRequest>;
export type OneHotelSyncFinishInput = z.input<typeof OneHotelSyncFinishRequest>;

export const oneHotelSyncApi = {
  getStatus(signal?: AbortSignal): Promise<OneHotelSyncStatus> {
    return apiRequest('/onehotel-sync/status', {
      method: 'GET',
      responseSchema: OneHotelSyncStatus,
      signal,
    });
  },

  startRun(input: OneHotelSyncRunStartInput): Promise<OneHotelSyncRun> {
    return apiRequest('/onehotel-sync/runs', {
      method: 'POST',
      body: input,
      bodySchema: OneHotelSyncRunStartRequest,
      responseSchema: OneHotelSyncRun,
    });
  },

  submitBatch(
    runId: string,
    input: OneHotelSyncBatchInput,
    signal?: AbortSignal,
  ): Promise<OneHotelSyncBatchResponse> {
    const validId = Uuid.parse(runId);
    return apiRequest(`/onehotel-sync/runs/${validId}/batches`, {
      method: 'POST',
      body: input,
      bodySchema: OneHotelSyncBatchRequest,
      responseSchema: OneHotelSyncBatchResponse,
      signal,
    });
  },

  finishRun(
    runId: string,
    input: OneHotelSyncFinishInput,
  ): Promise<OneHotelSyncRun> {
    const validId = Uuid.parse(runId);
    return apiRequest(`/onehotel-sync/runs/${validId}/finish`, {
      method: 'POST',
      body: input,
      bodySchema: OneHotelSyncFinishRequest,
      responseSchema: OneHotelSyncRun,
    });
  },
};
