import {
  AvailabilityQuery,
  AvailabilityResponse,
  BoardQuery,
  BoardResponse,
  CatalogResponse,
  ChangePasswordRequest,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateIndividualReservationRequest,
  GuestSearchResponse,
  IsoDate,
  LoginRequest,
  PriceQuoteResponse,
  Reservation,
  SessionResponse,
  Uuid,
  Vnd,
} from '@tpn/contracts';
import { z } from 'zod';
import { apiRequest } from './client';

const EmptyResponse = z.void();

export type AvailabilityQueryInput = z.input<typeof AvailabilityQuery>;
export type AvailabilityData = z.infer<typeof AvailabilityResponse>;
export type PriceQuoteData = z.infer<typeof PriceQuoteResponse>;
export type GuestSearchData = z.infer<typeof GuestSearchResponse>;
export type CreateCompanyInput = z.input<typeof CreateCompanyRequest>;
export type CreateContactInput = z.input<typeof CreateContactRequest>;
export type ContactData = z.infer<typeof Contact>;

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
};
