import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ApiClientError,
  DEFAULT_API_BASE_URL,
  apiRequest,
  authApi,
  catalogApi,
  getApiBaseUrl,
  isApiClientError,
  mapHttpStatusToErrorCode,
} from '@/lib/api';
import { getSafeRedirectPath } from '@/lib/auth/redirect';
import { server } from '@/mocks/node';
import { DEFAULT_MOCK_PASSWORD } from '@/mocks/state';

describe('API client & error mapping', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('uses default base URL and strips trailing slashes from NEXT_PUBLIC_API_BASE_URL', () => {
    expect(getApiBaseUrl()).toBe(DEFAULT_API_BASE_URL);
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'https://pms.tpn.vn/api/v1///');
    expect(getApiBaseUrl()).toBe('https://pms.tpn.vn/api/v1');
  });

  it('always sends requests with credentials: "include"', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await authApi.login({ username: 'minh', password: DEFAULT_MOCK_PASSWORD });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0]!;
    expect(init?.credentials).toBe('include');
  });

  it('maps HTTP 401, 423, and 429 contract ApiError responses to typed ApiClientError', async () => {
    await expect(
      authApi.login({ username: 'minh', password: 'WrongPassword' }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        isApiClientError(err) &&
        err.status === 401 &&
        err.code === 'INVALID_CREDENTIALS' &&
        err.apiError.message.length > 0
      );
    });

    await expect(
      authApi.login({ username: 'locked', password: DEFAULT_MOCK_PASSWORD }),
    ).rejects.toSatisfy((err: unknown) => {
      return isApiClientError(err) && err.status === 423 && err.code === 'ACCOUNT_LOCKED';
    });

    await expect(
      authApi.login({ username: 'ratelimit', password: DEFAULT_MOCK_PASSWORD }),
    ).rejects.toSatisfy((err: unknown) => {
      return isApiClientError(err) && err.status === 429 && err.code === 'RATE_LIMITED';
    });
  });

  it('maps non-JSON HTTP errors and network failures cleanly', async () => {
    server.use(
      http.get(/\/api\/v1\/auth\/me$/, () => {
        return new HttpResponse('Too Many Requests', { status: 429 });
      }),
    );

    await expect(authApi.me()).rejects.toSatisfy((err: unknown) => {
      return (
        isApiClientError(err) &&
        err.status === 429 &&
        err.code === 'RATE_LIMITED' &&
        err.message === 'Too Many Requests'
      );
    });

    expect(mapHttpStatusToErrorCode(422)).toBe('BUSINESS_RULE');
    expect(mapHttpStatusToErrorCode(503)).toBe('INTERNAL_ERROR');

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(authApi.me()).rejects.toSatisfy((err: unknown) => {
      return isApiClientError(err) && err.status === 0 && err.code === 'NETWORK_ERROR';
    });
  });

  it('validates every response against zod contract schemas and rejects malformed payloads', async () => {
    server.use(
      http.get(/\/api\/v1\/test-invalid$/, () => {
        return HttpResponse.json({ unexpected: true }, { status: 200 });
      }),
    );

    await expect(
      apiRequest('/test-invalid', {
        method: 'GET',
        responseSchema: z.object({ id: z.string().uuid() }),
      }),
    ).rejects.toThrowError(ApiClientError);

    await expect(
      apiRequest('/test-invalid', {
        method: 'GET',
        responseSchema: z.object({ id: z.string().uuid() }),
      }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE', status: 200 });
  });

  it('fetches and parses mocked /catalog matching legacy 9 room classes & 44 rooms', async () => {
    await authApi.login({ username: 'minh', password: DEFAULT_MOCK_PASSWORD });
    const catalog = await catalogApi.getCatalog();
    expect(catalog.roomClasses).toHaveLength(9);
    expect(catalog.rooms).toHaveLength(44);
    expect(catalog.rooms.filter((r) => r.isVirtual).map((r) => r.number)).toEqual(['9000', '9001']);
  });

  it('sanitizes redirect paths to prevent open redirects', () => {
    expect(getSafeRedirectPath('/reservations?page=2')).toBe('/reservations?page=2');
    expect(getSafeRedirectPath('//evil.com')).toBe('/frontdesk');
    expect(getSafeRedirectPath('https://evil.com')).toBe('/frontdesk');
    expect(getSafeRedirectPath('/login?next=/rates')).toBe('/frontdesk');
    expect(getSafeRedirectPath(null)).toBe('/frontdesk');
  });
});
