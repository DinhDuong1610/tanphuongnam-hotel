import { isApiClientError } from './client';

export type ApiErrorContext = 'general' | 'move' | 'stay' | 'reprice' | 'finance' | 'invoice';

export type KnownApiErrorKey =
  | 'ROOM_OVERLAP'
  | 'CONFLICT'
  | 'MOVE_CONFLICT'
  | 'INVOICE_CONFLICT'
  | 'BUSINESS_RULE'
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'ACCOUNT_LOCKED'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'INTERNAL_ERROR'
  | 'UNKNOWN';

export interface CheckOutDebtDetails {
  reservationRoomId: string | null;
  remainingVnd: number;
}

const KNOWN_CODES = new Set<KnownApiErrorKey>([
  'ROOM_OVERLAP',
  'CONFLICT',
  'BUSINESS_RULE',
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'ACCOUNT_LOCKED',
  'RATE_LIMITED',
  'SERVICE_UNAVAILABLE',
  'NETWORK_ERROR',
  'INVALID_RESPONSE',
  'INTERNAL_ERROR',
]);

export function mapApiErrorToI18nKey(
  code?: string,
  status?: number,
  context: ApiErrorContext = 'general',
): KnownApiErrorKey {
  if ((code === 'CONFLICT' || status === 409) && context === 'move') {
    return 'MOVE_CONFLICT';
  }
  if ((code === 'CONFLICT' || status === 409) && context === 'invoice') {
    return 'INVOICE_CONFLICT';
  }
  if (code && KNOWN_CODES.has(code as KnownApiErrorKey)) {
    return code as KnownApiErrorKey;
  }
  if (status === 409) {
    return 'CONFLICT';
  }
  if (status === 422) return 'BUSINESS_RULE';
  if (status === 400) return 'VALIDATION_ERROR';
  if (status === 401) return 'UNAUTHENTICATED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 423) return 'ACCOUNT_LOCKED';
  if (status === 429) return 'RATE_LIMITED';
  if (status === 503) return 'SERVICE_UNAVAILABLE';
  if (status !== undefined && status >= 500) return 'INTERNAL_ERROR';
  return 'UNKNOWN';
}

export function parseCheckOutDebtDetails(details: unknown): CheckOutDebtDetails | null {
  if (!details || typeof details !== 'object') {
    return null;
  }
  const record = details as Record<string, unknown>;
  if (typeof record.remainingVnd !== 'number' || !Number.isFinite(record.remainingVnd)) {
    return null;
  }
  return {
    reservationRoomId:
      typeof record.reservationRoomId === 'string' ? record.reservationRoomId : null,
    remainingVnd: record.remainingVnd,
  };
}

/**
 * Formats an API/client error using i18n keys for `ApiError.code` while retaining
 * specific Vietnamese business rule explanations in Vietnamese locale.
 */
export function formatApiErrorMessage(
  error: unknown,
  tErrors: (key: KnownApiErrorKey) => string,
  options?: {
    context?: ApiErrorContext;
    locale?: 'vi' | 'en';
  },
): string {
  const context = options?.context ?? 'general';
  const locale = options?.locale ?? 'vi';

  if (isApiClientError(error)) {
    const key = mapApiErrorToI18nKey(error.code, error.status, context);
    const translated = tErrors(key);
    if (
      locale === 'vi' &&
      key === 'BUSINESS_RULE' &&
      error.message.trim().length > 0 &&
      error.message !== translated
    ) {
      return error.message;
    }
    return translated;
  }

  return tErrors('UNKNOWN');
}
