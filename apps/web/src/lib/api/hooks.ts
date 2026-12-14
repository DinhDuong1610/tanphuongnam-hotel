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
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  LoginRequest,
  Reservation,
  ReservationRoom,
  RoomClass,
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
  type MoveRoomInput,
  type PriceQuoteData,
  type ReservationSearchData,
  type ReservationSearchQueryInput,
  type StayItemsResponse,
  type StaySelectionInput,
  type UpdateReservationHeaderInput,
  type UpdateReservationRoomInput,
  type UpdateRoomClassPriceInput,
  authApi,
  availabilityApi,
  boardApi,
  catalogApi,
  companiesApi,
  guestsApi,
  pricingApi,
  reservationsApi,
  roomClassesApi,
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

function invalidateReservationScopes(
  queryClient: QueryClient,
  reservationId?: string,
  includeCatalog = false,
) {
  if (reservationId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.reservationDetail(reservationId) });
  } else {
    void queryClient.invalidateQueries({ queryKey: ['reservations', 'detail'] });
  }
  void queryClient.invalidateQueries({ queryKey: ['reservations', 'search'] });
  void queryClient.invalidateQueries({ queryKey: ['stays'] });
  void queryClient.invalidateQueries({ queryKey: ['frontdesk', 'board'] });
  void queryClient.invalidateQueries({ queryKey: ['availability'] });
  if (includeCatalog) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
  }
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

export function useRoomClasses(options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<RoomClass[]>({
    queryKey: queryKeys.roomClasses,
    queryFn: ({ signal }) => roomClassesApi.list(signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 60_000,
  });
}

export function useUpdateRoomClassPrice() {
  const queryClient = useQueryClient();

  return useMutation<RoomClass, Error, { id: string; input: UpdateRoomClassPriceInput }>({
    mutationFn: ({ id, input }) => roomClassesApi.updatePrice(id, input),
    onSuccess: (updated) => {
      queryClient.setQueryData<RoomClass[] | undefined>(queryKeys.roomClasses, (prev) => {
        if (!prev) return prev;
        return prev.map((rc) => (rc.id === updated.id ? updated : rc));
      });
      queryClient.setQueryData<CatalogResponse | undefined>(queryKeys.catalog, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          roomClasses: prev.roomClasses.map((rc) => (rc.id === updated.id ? updated : rc)),
        };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.roomClasses });
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
      void queryClient.invalidateQueries({ queryKey: ['pricing', 'quote'] });
    },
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
    onSuccess: (created) => {
      invalidateReservationScopes(queryClient, created.id, created.rooms.some((r) => r.status === 'IN_HOUSE'));
    },
  });
}

export function useCreateGroupReservation() {
  const queryClient = useQueryClient();

  return useMutation<Reservation, Error, z.input<typeof CreateGroupReservationRequest>>({
    mutationFn: (input) => reservationsApi.createGroup(input),
    onSuccess: (created) => {
      invalidateReservationScopes(queryClient, created.id);
    },
  });
}

export function useReservationsSearch(
  params: ReservationSearchQueryInput,
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<ReservationSearchData>({
    queryKey: queryKeys.reservationsSearch(params as Record<string, unknown>),
    queryFn: ({ signal }) => reservationsApi.search(params, signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useReservation(id: string, options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<Reservation>({
    queryKey: queryKeys.reservationDetail(id),
    queryFn: ({ signal }) => reservationsApi.get(id, signal),
    enabled: mswReady && Boolean(id) && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useUpdateReservationHeader(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<Reservation, Error, UpdateReservationHeaderInput>({
    mutationFn: (input) => reservationsApi.updateHeader(reservationId, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.reservationDetail(reservationId), updated);
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useUpdateReservationRoom(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, { rid: string; input: UpdateReservationRoomInput }>({
    mutationFn: ({ rid, input }) => reservationsApi.updateRoom(rid, input),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useAssignRoom(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<Reservation, Error, { rid: string; roomId: string }>({
    mutationFn: ({ rid, roomId }) => reservationsApi.assignRoom(reservationId, rid, { roomId }),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.reservationDetail(reservationId), updated);
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useAutoAssign(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<Reservation, Error, void>({
    mutationFn: () => reservationsApi.autoAssign(reservationId),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.reservationDetail(reservationId), updated);
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useConfirmReservation(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<Reservation, Error, void>({
    mutationFn: () => reservationsApi.confirm(reservationId),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.reservationDetail(reservationId), updated);
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useCancelReservation(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<Reservation, Error, string | undefined>({
    mutationFn: (reason) => reservationsApi.cancel(reservationId, reason ? { reason } : {}),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.reservationDetail(reservationId), updated);
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useCancelReservationRoom(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, { rid: string; reason?: string }>({
    mutationFn: ({ rid, reason }) =>
      reservationsApi.cancelRoom(rid, reason ? { reason } : {}),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useNoShowRoom(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, string>({
    mutationFn: (rid) => reservationsApi.noShowRoom(rid),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useRevertNoShowRoom(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, string>({
    mutationFn: (rid) => reservationsApi.revertNoShowRoom(rid),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId);
    },
  });
}

export function useCheckInRoom(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, string>({
    mutationFn: (rid) => reservationsApi.checkInRoom(rid),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useCheckOutRoom(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, string>({
    mutationFn: (rid) => reservationsApi.checkOutRoom(rid),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useRestoreCheckInRoom(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, string>({
    mutationFn: (rid) => reservationsApi.restoreCheckInRoom(rid),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useRevertCheckInRoom(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, string>({
    mutationFn: (rid) => reservationsApi.revertCheckInRoom(rid),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useBulkCheckIns(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<StayItemsResponse, Error, StaySelectionInput>({
    mutationFn: (input) => reservationsApi.bulkCheckIns(input),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useBulkCheckOuts(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<StayItemsResponse, Error, StaySelectionInput>({
    mutationFn: (input) => reservationsApi.bulkCheckOuts(input),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useBulkRestoreCheckIns(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<StayItemsResponse, Error, StaySelectionInput>({
    mutationFn: (input) => reservationsApi.bulkRestoreCheckIns(input),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export interface StayRoomsFeedData {
  search: ReservationSearchData;
  reservationsById: Record<string, Reservation>;
}

export function useStayRoomsFeed(
  mode: 'check-in' | 'check-out',
  params: ReservationSearchQueryInput,
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();
  const queryClient = useQueryClient();

  return useQuery<StayRoomsFeedData>({
    queryKey: queryKeys.staysFeed(mode, params as Record<string, unknown>),
    queryFn: async ({ signal }) => {
      const search = await reservationsApi.search(params, signal);
      const uniqueIds = Array.from(new Set(search.items.map((row) => row.reservationId)));
      const details = await Promise.all(
        uniqueIds.map((id) => reservationsApi.get(id, signal)),
      );
      const reservationsById: Record<string, Reservation> = {};
      for (const res of details) {
        reservationsById[res.id] = res;
        queryClient.setQueryData(queryKeys.reservationDetail(res.id), res);
      }
      return { search, reservationsById };
    },
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useMoveRoom(reservationId: string) {
  const queryClient = useQueryClient();

  return useMutation<ReservationRoom, Error, { rid: string; input: MoveRoomInput }>({
    mutationFn: ({ rid, input }) => reservationsApi.moveRoom(rid, input),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}
