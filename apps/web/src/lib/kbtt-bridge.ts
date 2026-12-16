import {
  KbttExtError,
  KbttExtRequest,
  KbttExtResponse,
  type OneHotelBooking,
  OneHotelExtRequest,
  OneHotelExtResponse,
  type PortalKind,
} from '@tpn/contracts';
import type { z } from 'zod';

export const KBTT_WEB_SOURCE = 'tpn-web' as const;
export const KBTT_EXT_SOURCE = 'tpn-kbtt-ext' as const;

export const DEFAULT_PING_TIMEOUT_MS = 2_000;
export const DEFAULT_FETCH_TIMEOUT_MS = 60_000;
export const DEFAULT_OH_FETCH_TIMEOUT_MS = 120_000;
export const DEFAULT_OPEN_LOGIN_TIMEOUT_MS = 2_000;

export type KbttBridgeErrorCode =
  | z.infer<typeof KbttExtError>
  | 'PARSE_ERROR'
  | 'INVALID_RESPONSE'
  | 'ABORTED'
  | 'UNSUPPORTED_ENV';

export class KbttBridgeError extends Error {
  readonly code: KbttBridgeErrorCode;

  constructor(code: KbttBridgeErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'KbttBridgeError';
    this.code = code;
  }
}

export function isKbttBridgeError(err: unknown): err is KbttBridgeError {
  return err instanceof KbttBridgeError;
}

export interface KbttPingResult {
  version: string;
  loggedIn: boolean;
}

export interface KbttFetchParams {
  kind: PortalKind;
  endpoint: 'history' | 'current';
  dateFrom?: string;
  dateTo?: string;
  page: number;
  size: number;
}

export interface KbttFetchResult {
  content: Array<Record<string, unknown>>;
  totalElements: number;
}

export interface KbttExtensionProbe {
  installed: boolean;
  version: string | null;
  loggedIn: boolean;
  errorCode?: KbttBridgeErrorCode;
  errorMessage?: string;
}

export interface OneHotelPingResult {
  loggedIn: boolean;
}

export interface OneHotelFetchParams {
  dateFrom: string;
  dateTo: string;
}

export interface OneHotelFetchResult {
  bookings: OneHotelBooking[];
}

export interface OneHotelProbe {
  installed: boolean;
  loggedIn: boolean;
  errorCode?: KbttBridgeErrorCode;
  errorMessage?: string;
}

export interface KbttBridgeOptions {
  targetWindow?: Window;
  pingTimeoutMs?: number;
  fetchTimeoutMs?: number;
  ohFetchTimeoutMs?: number;
  openLoginTimeoutMs?: number;
}

type ReadyListener = (version: string) => void;

export interface KbttBridge {
  ensureListening(): void;
  destroy(): void;
  getReadyVersion(): string | null;
  isDetected(): boolean;
  subscribeReady(listener: ReadyListener): () => void;
  ping(signal?: AbortSignal): Promise<KbttPingResult>;
  fetch(params: KbttFetchParams, signal?: AbortSignal): Promise<KbttFetchResult>;
  openLogin(signal?: AbortSignal): Promise<void>;
  probe(signal?: AbortSignal): Promise<KbttExtensionProbe>;
  ohPing(signal?: AbortSignal): Promise<OneHotelPingResult>;
  ohFetch(params: OneHotelFetchParams, signal?: AbortSignal): Promise<OneHotelFetchResult>;
  ohOpenLogin(signal?: AbortSignal): Promise<void>;
  ohProbe(signal?: AbortSignal): Promise<OneHotelProbe>;
}

function generateRequestId(counter: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `kbtt-${Date.now()}-${counter}`;
}

function isTrustedBridgeEvent(event: MessageEvent, win: Window): boolean {
  if (event.source !== null && event.source !== win) {
    return false;
  }
  const winOrigin = win.location?.origin;
  if (
    event.origin &&
    winOrigin &&
    winOrigin !== 'null' &&
    event.origin !== winOrigin
  ) {
    return false;
  }
  if (!event.data || typeof event.data !== 'object' || Array.isArray(event.data)) {
    return false;
  }
  return (event.data as Record<string, unknown>).source === KBTT_EXT_SOURCE;
}

function resolvePostOrigin(win: Window): string {
  const origin = win.location?.origin;
  return origin && origin !== 'null' ? origin : '*';
}

export function createKbttBridge(options: KbttBridgeOptions = {}): KbttBridge {
  const pingTimeoutMs = options.pingTimeoutMs ?? DEFAULT_PING_TIMEOUT_MS;
  const fetchTimeoutMs = options.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const ohFetchTimeoutMs = options.ohFetchTimeoutMs ?? DEFAULT_OH_FETCH_TIMEOUT_MS;
  const openLoginTimeoutMs = options.openLoginTimeoutMs ?? DEFAULT_OPEN_LOGIN_TIMEOUT_MS;

  let readyVersion: string | null = null;
  let detected = false;
  let seqCounter = 0;
  let listening = false;
  const readyListeners = new Set<ReadyListener>();

  const getWin = (): Window | null => {
    if (options.targetWindow) return options.targetWindow;
    return typeof window !== 'undefined' ? window : null;
  };

  const handleGlobalMessage = (event: MessageEvent) => {
    const win = getWin();
    if (!win || !isTrustedBridgeEvent(event, win)) return;
    const record = event.data as Record<string, unknown>;
    if (record.type === 'READY') {
      const version = typeof record.version === 'string' && record.version ? record.version : '0.0.0';
      readyVersion = version;
      detected = true;
      for (const listener of readyListeners) {
        listener(version);
      }
    }
  };

  const ensureListening = () => {
    if (listening) return;
    const win = getWin();
    if (!win) return;
    win.addEventListener('message', handleGlobalMessage);
    listening = true;
  };

  const destroy = () => {
    if (!listening) return;
    const win = getWin();
    if (win) {
      win.removeEventListener('message', handleGlobalMessage);
    }
    listening = false;
    readyListeners.clear();
  };

  const sendBridgeRequest = <
    TReq extends { type: string },
    TReply extends
      | { ok: true }
      | { ok: false; error: KbttBridgeErrorCode; message?: string },
  >(config: {
    reqSchema: z.ZodType<TReq>;
    resSchema: z.ZodType<TReply>;
    reqInput: unknown;
    timeoutMs: number;
    signal?: AbortSignal;
    onSuccessReply?: (reply: Extract<TReply, { ok: true }>, rawRecord: Record<string, unknown>) => string | null;
  }): Promise<Extract<TReply, { ok: true }>> => {
    const win = getWin();
    if (!win) {
      return Promise.reject(new KbttBridgeError('UNSUPPORTED_ENV', 'Window is not available.'));
    }

    ensureListening();

    if (config.signal?.aborted) {
      return Promise.reject(new KbttBridgeError('ABORTED', 'Request aborted.'));
    }

    const validatedReq = config.reqSchema.parse(config.reqInput);
    seqCounter += 1;
    const id = generateRequestId(seqCounter);

    return new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        win.removeEventListener('message', onMessage);
        clearTimeout(timer);
        config.signal?.removeEventListener('abort', onAbort);
      };

      const finishReject = (err: KbttBridgeError) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const finishResolve = (res: Extract<TReply, { ok: true }>) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(res);
      };

      const onAbort = () => {
        finishReject(new KbttBridgeError('ABORTED', 'Sync cancelled.'));
      };

      const onMessage = (event: MessageEvent) => {
        if (!isTrustedBridgeEvent(event, win)) return;
        const record = event.data as Record<string, unknown>;
        if (record.id !== id) return;

        const parsed = config.resSchema.safeParse(record);
        if (!parsed.success) {
          finishReject(new KbttBridgeError('INVALID_RESPONSE', 'Invalid bridge response payload.'));
          return;
        }

        const reply = parsed.data;
        if (!reply.ok) {
          finishReject(new KbttBridgeError(reply.error, reply.message ?? reply.error));
          return;
        }

        const successReply = reply as Extract<TReply, { ok: true }>;
        const validationError = config.onSuccessReply?.(successReply, record) ?? null;
        if (validationError) {
          finishReject(new KbttBridgeError('INVALID_RESPONSE', validationError));
          return;
        }

        finishResolve(successReply);
      };

      const timer = setTimeout(() => {
        finishReject(new KbttBridgeError('TIMEOUT', `Extension ${validatedReq.type} timed out.`));
      }, config.timeoutMs);

      config.signal?.addEventListener('abort', onAbort, { once: true });
      win.addEventListener('message', onMessage);

      win.postMessage(
        {
          source: KBTT_WEB_SOURCE,
          id,
          ...validatedReq,
        },
        resolvePostOrigin(win),
      );
    });
  };

  const sendKbttRequest = (
    reqInput: z.input<typeof KbttExtRequest>,
    timeoutMs: number,
    signal?: AbortSignal,
  ) =>
    sendBridgeRequest({
      reqSchema: KbttExtRequest,
      resSchema: KbttExtResponse,
      reqInput,
      timeoutMs,
      signal,
      onSuccessReply: (reply) => {
        if (reqInput.type === 'PING') {
          if (
            !('version' in reply) ||
            typeof reply.version !== 'string' ||
            !('loggedIn' in reply) ||
            typeof reply.loggedIn !== 'boolean'
          ) {
            return 'Invalid PING response payload.';
          }
          detected = true;
          readyVersion = reply.version;
        } else if (reqInput.type === 'FETCH') {
          if (
            !('content' in reply) ||
            !Array.isArray(reply.content) ||
            !('totalElements' in reply) ||
            typeof reply.totalElements !== 'number'
          ) {
            return 'Invalid FETCH response payload.';
          }
        }
        return null;
      },
    });

  const sendOneHotelRequest = (
    reqInput: z.input<typeof OneHotelExtRequest>,
    timeoutMs: number,
    signal?: AbortSignal,
  ) =>
    sendBridgeRequest({
      reqSchema: OneHotelExtRequest,
      resSchema: OneHotelExtResponse,
      reqInput,
      timeoutMs,
      signal,
      onSuccessReply: (reply, rawRecord) => {
        if (reqInput.type === 'OH_PING') {
          if (!('loggedIn' in reply) || typeof reply.loggedIn !== 'boolean') {
            return 'Invalid OH_PING response payload.';
          }
          detected = true;
          if (!readyVersion && typeof rawRecord.version === 'string' && rawRecord.version) {
            readyVersion = rawRecord.version;
          }
        } else if (reqInput.type === 'OH_FETCH') {
          if (!('bookings' in reply) || !Array.isArray(reply.bookings)) {
            return 'Invalid OH_FETCH response payload.';
          }
        }
        return null;
      },
    });

  const ping = async (signal?: AbortSignal): Promise<KbttPingResult> => {
    const reply = await sendKbttRequest({ type: 'PING' }, pingTimeoutMs, signal);
    if (!reply.ok || !('version' in reply) || !('loggedIn' in reply)) {
      throw new KbttBridgeError('INVALID_RESPONSE', 'Invalid PING response.');
    }
    return { version: reply.version, loggedIn: reply.loggedIn };
  };

  const fetch = async (
    params: KbttFetchParams,
    signal?: AbortSignal,
  ): Promise<KbttFetchResult> => {
    const reply = await sendKbttRequest(
      {
        type: 'FETCH',
        kind: params.kind,
        endpoint: params.endpoint,
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
        page: params.page,
        size: params.size,
      },
      fetchTimeoutMs,
      signal,
    );
    if (!reply.ok || !('content' in reply) || !('totalElements' in reply)) {
      throw new KbttBridgeError('INVALID_RESPONSE', 'Invalid FETCH response.');
    }
    return {
      content: reply.content,
      totalElements: reply.totalElements,
    };
  };

  const openLogin = async (signal?: AbortSignal): Promise<void> => {
    await sendKbttRequest({ type: 'OPEN_LOGIN' }, openLoginTimeoutMs, signal);
  };

  const probe = async (signal?: AbortSignal): Promise<KbttExtensionProbe> => {
    ensureListening();
    try {
      const res = await ping(signal);
      return {
        installed: true,
        version: res.version,
        loggedIn: res.loggedIn,
      };
    } catch (err) {
      if (isKbttBridgeError(err)) {
        if (err.code === 'ABORTED') {
          throw err;
        }
        if (err.code === 'NOT_LOGGED_IN') {
          return {
            installed: true,
            version: readyVersion,
            loggedIn: false,
            errorCode: err.code,
            errorMessage: err.message,
          };
        }
        if (err.code === 'TIMEOUT') {
          if (detected && readyVersion !== null) {
            return {
              installed: true,
              version: readyVersion,
              loggedIn: false,
              errorCode: 'TIMEOUT',
              errorMessage: err.message,
            };
          }
          return {
            installed: false,
            version: null,
            loggedIn: false,
          };
        }
        return {
          installed: detected,
          version: readyVersion,
          loggedIn: false,
          errorCode: err.code,
          errorMessage: err.message,
        };
      }
      return {
        installed: detected,
        version: readyVersion,
        loggedIn: false,
      };
    }
  };

  const ohPing = async (signal?: AbortSignal): Promise<OneHotelPingResult> => {
    const reply = await sendOneHotelRequest({ type: 'OH_PING' }, pingTimeoutMs, signal);
    if (!reply.ok || !('loggedIn' in reply)) {
      throw new KbttBridgeError('INVALID_RESPONSE', 'Invalid OH_PING response.');
    }
    return { loggedIn: reply.loggedIn };
  };

  const ohFetch = async (
    params: OneHotelFetchParams,
    signal?: AbortSignal,
  ): Promise<OneHotelFetchResult> => {
    const reply = await sendOneHotelRequest(
      {
        type: 'OH_FETCH',
        dateFrom: params.dateFrom,
        dateTo: params.dateTo,
      },
      ohFetchTimeoutMs,
      signal,
    );
    if (!reply.ok || !('bookings' in reply)) {
      throw new KbttBridgeError('INVALID_RESPONSE', 'Invalid OH_FETCH response.');
    }
    return { bookings: reply.bookings };
  };

  const ohOpenLogin = async (signal?: AbortSignal): Promise<void> => {
    await sendOneHotelRequest({ type: 'OH_OPEN_LOGIN' }, openLoginTimeoutMs, signal);
  };

  const ohProbe = async (signal?: AbortSignal): Promise<OneHotelProbe> => {
    ensureListening();
    try {
      const res = await ohPing(signal);
      return {
        installed: true,
        loggedIn: res.loggedIn,
      };
    } catch (err) {
      if (isKbttBridgeError(err)) {
        if (err.code === 'ABORTED') {
          throw err;
        }
        if (err.code === 'NOT_LOGGED_IN') {
          return {
            installed: true,
            loggedIn: false,
            errorCode: err.code,
            errorMessage: err.message,
          };
        }
        if (err.code === 'TIMEOUT') {
          if (detected && readyVersion !== null) {
            return {
              installed: true,
              loggedIn: false,
              errorCode: 'TIMEOUT',
              errorMessage: err.message,
            };
          }
          return {
            installed: false,
            loggedIn: false,
          };
        }
        return {
          installed: detected,
          loggedIn: false,
          errorCode: err.code,
          errorMessage: err.message,
        };
      }
      return {
        installed: detected,
        loggedIn: false,
      };
    }
  };

  return {
    ensureListening,
    destroy,
    getReadyVersion: () => readyVersion,
    isDetected: () => detected,
    subscribeReady: (listener) => {
      ensureListening();
      readyListeners.add(listener);
      return () => {
        readyListeners.delete(listener);
      };
    },
    ping,
    fetch,
    openLogin,
    probe,
    ohPing,
    ohFetch,
    ohOpenLogin,
    ohProbe,
  };
}

export const kbttBridge: KbttBridge = createKbttBridge();
