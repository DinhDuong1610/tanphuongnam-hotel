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
  LoginRequest,
  SessionResponse,
} from '@tpn/contracts';
import { isApiClientError } from './client';
import { authApi, boardApi, catalogApi } from './endpoints';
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
