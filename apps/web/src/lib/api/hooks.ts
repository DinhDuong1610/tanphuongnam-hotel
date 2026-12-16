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
  CleanFloorResponse,
  Company,
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  Deposit,
  Folio,
  HousekeepingBoardResponse,
  Invoice,
  InvoicePrintQuery,
  LoginRequest,
  OneHotelSyncStatus,
  PaymentTransfer,
  PaymentVoucher,
  PortalDeclarationPage,
  PortalSyncStatus,
  ReportName,
  Reservation,
  ReservationRoom,
  Room,
  RoomClass,
  SessionResponse,
} from '@tpn/contracts';
import type { z } from 'zod';
import { isApiClientError } from './client';
import {
  type AvailabilityData,
  type BulkHkStatusInput,
  type ContactData,
  type CreateCompanyInput,
  type CreateContactInput,
  type CreateDepositInput,
  type CreateInvoiceInput,
  type CreatePaymentTransferInput,
  type CreatePaymentVoucherInput,
  type DebtData,
  type DebtQueryInput,
  type DepositSearchData,
  type DepositSearchQueryInput,
  type FinanceCancelInput,
  type GuestSearchData,
  type HkStatusUpdateData,
  type HousekeepingBoardQueryInput,
  type InvoiceSearchData,
  type InvoiceSearchQueryInput,
  type MoveRoomInput,
  type PaymentVoucherSearchData,
  type PaymentVoucherSearchQueryInput,
  type PortalDeclarationQueryInput,
  type PriceQuoteData,
  type RefundDepositInput,
  type ReportQueryInputMap,
  type ReportResponseDataMap,
  type ReservationSearchData,
  type ReservationSearchQueryInput,
  type SetHkStatusInput,
  type StayBulkData,
  type StayListData,
  type StayListQueryInput,
  type StaySelectionInput,
  type UpdatePaymentVoucherInput,
  type UpdateReservationHeaderInput,
  type UpdateReservationRoomInput,
  type UpdateRoomClassPriceInput,
  authApi,
  availabilityApi,
  boardApi,
  catalogApi,
  companiesApi,
  debtsApi,
  depositsApi,
  folioApi,
  guestsApi,
  housekeepingApi,
  invoicesApi,
  oneHotelSyncApi,
  paymentTransfersApi,
  paymentVouchersApi,
  portalSyncApi,
  pricingApi,
  reportsApi,
  reservationsApi,
  roomClassesApi,
  roomsApi,
  staysApi,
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
  void queryClient.invalidateQueries({ queryKey: ['housekeeping'] });
  void queryClient.invalidateQueries({ queryKey: ['availability'] });
  void queryClient.invalidateQueries({ queryKey: ['finance'] });
  if (includeCatalog) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
  }
}

function invalidateHousekeepingScopes(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['housekeeping'] });
  void queryClient.invalidateQueries({ queryKey: ['frontdesk', 'board'] });
  void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
  void queryClient.invalidateQueries({ queryKey: ['availability'] });
  void queryClient.invalidateQueries({ queryKey: ['stays'] });
}

function invalidateFinanceScopes(
  queryClient: QueryClient,
  reservationIds?: readonly (string | null | undefined)[],
) {
  void queryClient.invalidateQueries({ queryKey: ['finance'] });
  const uniqueResIds = Array.from(
    new Set((reservationIds ?? []).filter((id): id is string => Boolean(id))),
  );
  if (uniqueResIds.length > 0) {
    for (const id of uniqueResIds) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.reservationDetail(id) });
    }
  } else {
    void queryClient.invalidateQueries({ queryKey: ['reservations', 'detail'] });
  }
  void queryClient.invalidateQueries({ queryKey: ['reservations', 'search'] });
  void queryClient.invalidateQueries({ queryKey: ['stays'] });
  void queryClient.invalidateQueries({ queryKey: ['frontdesk', 'board'] });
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

export function useUpdateRoomVisibility() {
  const queryClient = useQueryClient();

  return useMutation<
    Room,
    Error,
    { id: string; hidden: boolean },
    { id: string; previousHidden?: boolean }
  >({
    mutationFn: ({ id, hidden }) => roomsApi.updateVisibility(id, { hidden }),
    onMutate: async ({ id, hidden }) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.catalog });
      const currentCatalog = queryClient.getQueryData<CatalogResponse>(queryKeys.catalog);
      const previousHidden = currentCatalog?.rooms.find((r) => r.id === id)?.hidden;

      queryClient.setQueryData<CatalogResponse | undefined>(queryKeys.catalog, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          rooms: prev.rooms.map((r) => (r.id === id ? { ...r, hidden } : r)),
        };
      });

      return { id, previousHidden };
    },
    onError: (_err, _vars, context) => {
      if (context && context.previousHidden !== undefined) {
        queryClient.setQueryData<CatalogResponse | undefined>(queryKeys.catalog, (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            rooms: prev.rooms.map((r) =>
              r.id === context.id ? { ...r, hidden: context.previousHidden! } : r,
            ),
          };
        });
      }
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<CatalogResponse | undefined>(queryKeys.catalog, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          rooms: prev.rooms.map((r) => (r.id === updated.id ? updated : r)),
        };
      });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.catalog });
      void queryClient.invalidateQueries({ queryKey: ['frontdesk', 'board'] });
      void queryClient.invalidateQueries({ queryKey: ['availability'] });
      void queryClient.invalidateQueries({ queryKey: ['housekeeping'] });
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

  return useMutation<StayBulkData, Error, StaySelectionInput>({
    mutationFn: (input) => reservationsApi.bulkCheckIns(input),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useBulkCheckOuts(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<StayBulkData, Error, StaySelectionInput>({
    mutationFn: (input) => reservationsApi.bulkCheckOuts(input),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useBulkRestoreCheckIns(reservationId?: string) {
  const queryClient = useQueryClient();

  return useMutation<StayBulkData, Error, StaySelectionInput>({
    mutationFn: (input) => reservationsApi.bulkRestoreCheckIns(input),
    onSuccess: () => {
      invalidateReservationScopes(queryClient, reservationId, true);
    },
  });
}

export function useStayRoomsFeed(
  params: StayListQueryInput,
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<StayListData>({
    queryKey: queryKeys.staysFeed(params as Record<string, unknown>),
    queryFn: ({ signal }) => staysApi.list(params, signal),
    enabled: mswReady && Boolean(params.date) && (options?.enabled ?? true),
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

export function useFolio(
  reservationId: string,
  reservationRoomId?: string,
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<Folio>({
    queryKey: queryKeys.folio(reservationId, reservationRoomId),
    queryFn: ({ signal }) => folioApi.get(reservationId, reservationRoomId, signal),
    enabled: mswReady && Boolean(reservationId) && (options?.enabled ?? true),
    staleTime: 5_000,
  });
}

export function useDeposits(
  params: DepositSearchQueryInput = {},
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<DepositSearchData>({
    queryKey: queryKeys.deposits(params as Record<string, unknown>),
    queryFn: ({ signal }) => depositsApi.list(params, signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useCreateDeposit() {
  const queryClient = useQueryClient();

  return useMutation<Deposit, Error, CreateDepositInput>({
    mutationFn: (input) => depositsApi.create(input),
    onSuccess: (created) => {
      invalidateFinanceScopes(queryClient, [created.reservationId]);
    },
  });
}

export function useRefundDeposit() {
  const queryClient = useQueryClient();

  return useMutation<Deposit, Error, { id: string; input: RefundDepositInput }>({
    mutationFn: ({ id, input }) => depositsApi.refund(id, input),
    onSuccess: (updated) => {
      invalidateFinanceScopes(queryClient, [updated.reservationId]);
    },
  });
}

export function useCancelDeposit() {
  const queryClient = useQueryClient();

  return useMutation<Deposit, Error, { id: string; input: FinanceCancelInput }>({
    mutationFn: ({ id, input }) => depositsApi.cancel(id, input),
    onSuccess: (updated) => {
      invalidateFinanceScopes(queryClient, [updated.reservationId]);
    },
  });
}

export function useInvoices(
  params: InvoiceSearchQueryInput = {},
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<InvoiceSearchData>({
    queryKey: queryKeys.invoices(params as Record<string, unknown>),
    queryFn: ({ signal }) => invoicesApi.list(params, signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useInvoice(id: string, options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<Invoice>({
    queryKey: queryKeys.invoiceDetail(id),
    queryFn: ({ signal }) => invoicesApi.get(id, signal),
    enabled: mswReady && Boolean(id) && (options?.enabled ?? true),
    staleTime: 30_000,
  });
}

export function useInvoicePrintHtml(
  id: string,
  printOptions: InvoicePrintQuery = {},
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<string>({
    queryKey: queryKeys.invoicePrintHtml(id, printOptions as Record<string, unknown>),
    queryFn: ({ signal }) => invoicesApi.fetchPrintHtml(id, printOptions, signal),
    enabled: mswReady && Boolean(id) && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useDepositPrintHtml(id: string, options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<string>({
    queryKey: queryKeys.depositPrintHtml(id),
    queryFn: ({ signal }) => depositsApi.fetchPrintHtml(id, signal),
    enabled: mswReady && Boolean(id) && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useVoucherPrintHtml(id: string, options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<string>({
    queryKey: queryKeys.voucherPrintHtml(id),
    queryFn: ({ signal }) => paymentVouchersApi.fetchPrintHtml(id, signal),
    enabled: mswReady && Boolean(id) && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useRegistrationCardHtml(rid: string, options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<string>({
    queryKey: queryKeys.registrationCardHtml(rid),
    queryFn: ({ signal }) => reservationsApi.fetchRegistrationCardHtml(rid, signal),
    enabled: mswReady && Boolean(rid) && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useCreateInvoice() {
  const queryClient = useQueryClient();

  return useMutation<Invoice, Error, CreateInvoiceInput>({
    mutationFn: (input) => invoicesApi.create(input),
    onSuccess: (created) => {
      invalidateFinanceScopes(queryClient, [created.reservationId]);
    },
  });
}

export function useCancelInvoice() {
  const queryClient = useQueryClient();

  return useMutation<Invoice, Error, { id: string; input: FinanceCancelInput }>({
    mutationFn: ({ id, input }) => invoicesApi.cancel(id, input),
    onSuccess: (updated) => {
      invalidateFinanceScopes(queryClient, [updated.reservationId]);
    },
  });
}

export function useCreatePaymentTransfer() {
  const queryClient = useQueryClient();

  return useMutation<
    PaymentTransfer,
    Error,
    { input: CreatePaymentTransferInput; sourceReservationId?: string }
  >({
    mutationFn: ({ input }) => paymentTransfersApi.create(input),
    onSuccess: (created, vars) => {
      invalidateFinanceScopes(queryClient, [vars.sourceReservationId, created.toReservationId]);
    },
  });
}

export function useCancelPaymentTransfer() {
  const queryClient = useQueryClient();

  return useMutation<
    PaymentTransfer,
    Error,
    { id: string; input: FinanceCancelInput; sourceReservationId?: string }
  >({
    mutationFn: ({ id, input }) => paymentTransfersApi.cancel(id, input),
    onSuccess: (updated, vars) => {
      invalidateFinanceScopes(queryClient, [vars.sourceReservationId, updated.toReservationId]);
    },
  });
}

export function usePaymentVouchers(
  params: PaymentVoucherSearchQueryInput = {},
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<PaymentVoucherSearchData>({
    queryKey: queryKeys.vouchers(params as Record<string, unknown>),
    queryFn: ({ signal }) => paymentVouchersApi.list(params, signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function usePaymentVoucher(id: string, options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<PaymentVoucher>({
    queryKey: queryKeys.voucherDetail(id),
    queryFn: ({ signal }) => paymentVouchersApi.get(id, signal),
    enabled: mswReady && Boolean(id) && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function useCreatePaymentVoucher() {
  const queryClient = useQueryClient();

  return useMutation<PaymentVoucher, Error, CreatePaymentVoucherInput>({
    mutationFn: (input) => paymentVouchersApi.create(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['finance', 'vouchers'] });
    },
  });
}

export function useUpdatePaymentVoucher() {
  const queryClient = useQueryClient();

  return useMutation<PaymentVoucher, Error, { id: string; input: UpdatePaymentVoucherInput }>({
    mutationFn: ({ id, input }) => paymentVouchersApi.update(id, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.voucherDetail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: ['finance', 'vouchers'] });
    },
  });
}

export function useDeletePaymentVoucher() {
  const queryClient = useQueryClient();

  return useMutation<PaymentVoucher, Error, { id: string; input: FinanceCancelInput }>({
    mutationFn: ({ id, input }) => paymentVouchersApi.remove(id, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.voucherDetail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: ['finance', 'vouchers'] });
    },
  });
}

export function useCancelPaymentVoucher() {
  const queryClient = useQueryClient();

  return useMutation<PaymentVoucher, Error, { id: string; input: FinanceCancelInput }>({
    mutationFn: ({ id, input }) => paymentVouchersApi.cancel(id, input),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.voucherDetail(updated.id), updated);
      void queryClient.invalidateQueries({ queryKey: ['finance', 'vouchers'] });
    },
  });
}

export function useDebts(params: DebtQueryInput = {}, options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<DebtData>({
    queryKey: queryKeys.debts(params.companyId),
    queryFn: ({ signal }) => debtsApi.list(params, signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useHousekeepingBoard(
  params: HousekeepingBoardQueryInput = {},
  options?: { enabled?: boolean; refetchInterval?: number | false },
) {
  const mswReady = useMswReady();

  return useQuery<HousekeepingBoardResponse>({
    queryKey: queryKeys.housekeepingBoard(params as Record<string, unknown>),
    queryFn: ({ signal }) => housekeepingApi.board(params, signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 10_000,
    refetchInterval: options?.refetchInterval ?? 20_000,
  });
}

export function useSetRoomHkStatus() {
  const queryClient = useQueryClient();

  return useMutation<HkStatusUpdateData, Error, { roomId: string; input: SetHkStatusInput }>({
    mutationFn: ({ roomId, input }) => housekeepingApi.setRoomStatus(roomId, input),
    onSuccess: () => {
      invalidateHousekeepingScopes(queryClient);
    },
  });
}

export function useBulkSetHkStatus() {
  const queryClient = useQueryClient();

  return useMutation<HkStatusUpdateData, Error, BulkHkStatusInput>({
    mutationFn: (input) => housekeepingApi.bulkSetStatus(input),
    onSuccess: () => {
      invalidateHousekeepingScopes(queryClient);
    },
  });
}

export function useCleanFloor() {
  const queryClient = useQueryClient();

  return useMutation<CleanFloorResponse, Error, number>({
    mutationFn: (floor) => housekeepingApi.cleanFloor(floor),
    onSuccess: () => {
      invalidateHousekeepingScopes(queryClient);
    },
  });
}

export function useReport<K extends ReportName>(
  name: K,
  params: ReportQueryInputMap[K] | null,
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<ReportResponseDataMap[K]>({
    queryKey: queryKeys.report(name, (params ?? {}) as Record<string, unknown>),
    queryFn: ({ signal }) => {
      if (!params) {
        return Promise.reject(new Error('Report query parameters are missing'));
      }
      return reportsApi.get(name, params, signal);
    },
    enabled: mswReady && Boolean(params) && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}

export function invalidateAfterPortalSync(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: ['portal-sync'] });
  void queryClient.invalidateQueries({ queryKey: ['onehotel-sync'] });
  void queryClient.invalidateQueries({ queryKey: ['frontdesk', 'board'] });
  void queryClient.invalidateQueries({ queryKey: ['stays'] });
  void queryClient.invalidateQueries({ queryKey: ['reservations'] });
  void queryClient.invalidateQueries({ queryKey: ['availability'] });
  void queryClient.invalidateQueries({ queryKey: ['housekeeping'] });
  void queryClient.invalidateQueries({ queryKey: ['residence'] });
  void queryClient.invalidateQueries({ queryKey: ['finance'] });
  void queryClient.invalidateQueries({ queryKey: ['reports'] });
}

export function usePortalSyncStatus(options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<PortalSyncStatus>({
    queryKey: queryKeys.portalSyncStatus,
    queryFn: ({ signal }) => portalSyncApi.getStatus(signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function useOneHotelSyncStatus(options?: { enabled?: boolean }) {
  const mswReady = useMswReady();

  return useQuery<OneHotelSyncStatus>({
    queryKey: queryKeys.oneHotelSyncStatus,
    queryFn: ({ signal }) => oneHotelSyncApi.getStatus(signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 15_000,
  });
}

export function usePortalDeclarations(
  params: PortalDeclarationQueryInput = {},
  options?: { enabled?: boolean },
) {
  const mswReady = useMswReady();

  return useQuery<PortalDeclarationPage>({
    queryKey: queryKeys.portalSyncDeclarations(params as Record<string, unknown>),
    queryFn: ({ signal }) => portalSyncApi.listDeclarations(params, signal),
    enabled: mswReady && (options?.enabled ?? true),
    staleTime: 10_000,
  });
}
