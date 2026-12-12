import {
  CatalogResponse,
  ChangePasswordRequest,
  LoginRequest,
  SessionResponse,
} from '@tpn/contracts';
import { z } from 'zod';
import { apiRequest } from './client';

const EmptyResponse = z.void();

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
