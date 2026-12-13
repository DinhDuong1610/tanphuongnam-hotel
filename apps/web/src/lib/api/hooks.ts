'use client';

import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type {
  BoardResponse,
  CatalogResponse,
  ChangePasswordRequest,
  Company,
  CreateIndividualReservationRequest,
  LoginRequest,
  Reservation,
  SessionResponse,
} from '@tpn/contracts';
import type { z } from 'zod';
import { isApiClientError } from './client';
import {
  type AvailabilityData,
  type ContactData,
  type CreateCompanyInput,
  type CreateContactInput,
  type GuestSearchData,
  type PriceQuoteData,
  authApi,
  availabilityApi,
  boardApi,
  catalogApi,
  companiesApi,
  guestsApi,
  pricingApi,
  reservationsApi,
} from './endpoints';
import { useMswReady } from './msw-context';
import { queryKeys } from './query-keys';

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        retry: (failureCount, error) => {
          if (isApiClientError(error) && error.status >= 400 && error.status < 500) {
            return false;
          }
          return failureCount < 1;
        },
        refetchOnWindowFocus: false,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function useMe(options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<SessionResponse>({
    queryKey: queryKeys.me,
    queryFn: ({ signal }) => authApi.me(signal),
    enabled: mswReady && (options?.enabled ?? true),
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation<SessionResponse, Error, LoginRequest>({
    mutationFn: (input) => authApi.login(input),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.me, data);
      if (!data.user.mustChangePassword) {
        void queryClient.prefetchQuery({
          queryKey: queryKeys.catalog,
          queryFn: ({ signal }) => catalogApi.getCatalog(signal),
        });
      }
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, void>({
    mutationFn: () => authApi.logout(),
    onSettled: () => {
      queryClient.removeQueries({ queryKey: queryKeys.me });
      queryClient.removeQueries({ queryKey: queryKeys.catalog });
    },
  });
}

export function useChangePassword() {
  const queryClient = useQueryClient();

  return useMutation<void, Error, ChangePasswordRequest>({
    mutationFn: (input) => authApi.changePassword(input),
    onSuccess: () => {
      queryClient.setQueryData<SessionResponse | undefined>(queryKeys.me, (prev) => {
        if (!prev) return prev;
        return {
          user: {
            ...prev.user,
            mustChangePassword: false,
          },
        };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
    },
  });
}

export type BoardRangeDays = 14 | 21 | 31;

export function useCatalog(options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<CatalogResponse>({
    queryKey: queryKeys.catalog,
    queryFn: ({ signal }) => catalogApi.getCatalog(signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 5 * 60_000,
  });
}

export function useBoard(
  from: string,
  days: BoardRangeDays,
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<BoardResponse>({
    queryKey: queryKeys.board(from, days),
    queryFn: ({ signal }) => boardApi.get({ from, days }, signal),
    enabled: mswReady && Boolean(from) && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useAvailability(
  from: string,
  to: string,
  roomClassId?: string,
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();
  const validRange = Boolean(from && to && to >= from);

  return useQuery<AvailabilityData>({
    queryKey: queryKeys.availability(from, to, roomClassId),
    queryFn: ({ signal }) => availabilityApi.get({ from, to, roomClassId }, signal),
    enabled: mswReady && validRange && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function usePricingQuote(
  params: {
    roomClassId: string;
    from: string;
    to: string;
    priceTypeId?: string;
    priceVnd?: number | null;
  },
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();
  const validRange = Boolean(params.roomClassId && params.from && params.to && params.to >= params.from);

  return useQuery<PriceQuoteData>({
    queryKey: queryKeys.pricingQuote(params),
    queryFn: ({ signal }) =>
      pricingApi.quote(
        {
          roomClassId: params.roomClassId,
          from: params.from,
          to: params.to,
          priceTypeId: params.priceTypeId || undefined,
          priceVnd: params.priceVnd !== null && params.priceVnd !== undefined ? params.priceVnd : undefined,
        },
        signal,
      ),
    enabled: mswReady && validRange && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useGuestSearch(q: string, options?: { enabled?: boolean }) {
  const mswReady = useMswReady();
  const trimmed = q.trim();

  return useQuery<GuestSearchData>({
    queryKey: queryKeys.guestsSearch(trimmed),
    queryFn: ({ signal }) => guestsApi.search(trimmed, signal),
    enabled: mswReady && trimmed.length > 0 && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useCreateCompany() {
  const queryClient = useQueryClient();

  return useMutation<Company, Error, CreateCompanyInput>({
    mutationFn: (input) => companiesApi.create(input),
    onSuccess: (created) => {
      queryClient.setQueryData<CatalogResponse | undefined>(queryKeys.catalog, (prev) => {
        if (!prev) return prev;
        const exists = prev.companies.some((c) => c.id === created.id);
        if (exists) return prev;
        const companies = [...prev.companies, created].sort((a, b) =>
          a.name.localeCompare(b.name, 'vi'),
        );
        return { ...prev, companies };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
    },
  });
}

export function useCreateContact() {
  const queryClient = useQueryClient();

  return useMutation<ContactData, Error, { companyId: string; input: CreateContactInput }>({
    mutationFn: ({ companyId, input }) => companiesApi.createContact(companyId, input),
    onSuccess: (created) => {
      queryClient.setQueryData<CatalogResponse | undefined>(queryKeys.catalog, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          companies: prev.companies.map((c) =>
            c.id === created.companyId ? { ...c, contacts: [...c.contacts, created] } : c,
          ),
        };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
    },
  });
}

export function useCreateIndividualReservation() {
  const queryClient = useQueryClient();

  return useMutation<
    Reservation,
    Error,
    z.input<typeof CreateIndividualReservationRequest>
  >({
    mutationFn: (input) => reservationsApi.createIndividual(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['frontdesk', 'board'] });
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
    },
  });
}
