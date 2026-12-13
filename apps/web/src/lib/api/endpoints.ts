import {
  AssignRoomRequest,
  AvailabilityQuery,
  AvailabilityResponse,
  BoardQuery,
  BoardResponse,
  CancelRequest,
  CatalogResponse,
  ChangePasswordRequest,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  GuestSearchResponse,
  IsoDate,
  LoginRequest,
  PriceQuoteResponse,
  Reservation,
  ReservationRoom,
  ReservationSearchQuery,
  ReservationSearchResponse,
  RoomClass,
  RoomGuestInput,
  SessionResponse,
  UpdateRoomClassPriceRequest,
  Uuid,
  Vnd,
} from '@tpn/contracts';
import { z } from 'zod';
import { apiRequest } from './client';

const EmptyResponse = z.void();
const RoomClassListResponse = z.array(RoomClass);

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

export const StaySelectionSchema = z
  .object({
    reservationRoomIds: z.array(Uuid).min(1).max(100).optional(),
    reservationId: Uuid.optional(),
  })
  .refine((v) => Boolean(v.reservationId) !== Boolean(v.reservationRoomIds), {
    message: 'Supply either reservationId or reservationRoomIds',
  });
export type StaySelectionInput = z.infer<typeof StaySelectionSchema>;

export const StayItemsResponseSchema = z.object({
  items: z.array(ReservationRoom),
});
export type StayItemsResponse = z.infer<typeof StayItemsResponseSchema>;

export const MoveRoomRequestSchema = AssignRoomRequest.extend({
  reason: z.string().trim().min(1).max(500),
  allowDifferentClass: z.boolean().default(false),
});
export type MoveRoomInput = z.input<typeof MoveRoomRequestSchema>;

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

export interface UpdateReservationRoomInput {
  roomClassId?: string;
  arrivalAt?: string;
  departureAt?: string;
  adults?: number;
  children?: number;
  breakfast?: number;
  priceTypeId?: string;
  fixedPrice?: boolean;
  priceVnd?: number | null;
  priceUsd?: string | null;
  discountPercent?: number;
  discountAmountVnd?: number;
  priceFromDate?: string;
  guests?: z.input<typeof RoomGuestInput>[];
}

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

  bulkCheckIns(input: StaySelectionInput): Promise<StayItemsResponse> {
    return apiRequest('/check-ins', {
      method: 'POST',
      body: input,
      bodySchema: StaySelectionSchema,
      responseSchema: StayItemsResponseSchema,
    });
  },

  bulkCheckOuts(input: StaySelectionInput): Promise<StayItemsResponse> {
    return apiRequest('/check-outs', {
      method: 'POST',
      body: input,
      bodySchema: StaySelectionSchema,
      responseSchema: StayItemsResponseSchema,
    });
  },

  bulkRestoreCheckIns(input: StaySelectionInput): Promise<StayItemsResponse> {
    return apiRequest('/restore-check-ins', {
      method: 'POST',
      body: input,
      bodySchema: StaySelectionSchema,
      responseSchema: StayItemsResponseSchema,
    });
  },

  moveRoom(rid: string, input: MoveRoomInput): Promise<ReservationRoom> {
    const validRid = Uuid.parse(rid);
    return apiRequest(`/reservation-rooms/${validRid}/move`, {
      method: 'POST',
      body: input,
      bodySchema: MoveRoomRequestSchema,
      responseSchema: ReservationRoom,
    });
  },
};
