import {
  KbttExtError,
  KbttExtRequest,
  KbttExtResponse,
  type PortalKind,
} from '@tpn/contracts';
import type { z } from 'zod';

export const KBTT_WEB_SOURCE = 'tpn-web' as const;
export const KBTT_EXT_SOURCE = 'tpn-kbtt-ext' as const;

export const DEFAULT_PING_TIMEOUT_MS = 2_000;
export const DEFAULT_FETCH_TIMEOUT_MS = 60_000;
export const DEFAULT_OPEN_LOGIN_TIMEOUT_MS = 2_000;

export type KbttBridgeErrorCode =
  | z.infer<typeof KbttExtError>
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

export interface KbttBridgeOptions {
  targetWindow?: Window;
  pingTimeoutMs?: number;
  fetchTimeoutMs?: number;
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

  const sendRequest = <TReq extends z.input<typeof KbttExtRequest>>(
    reqInput: TReq,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<z.infer<typeof KbttExtResponse>> => {
    const win = getWin();
    if (!win) {
      return Promise.reject(new KbttBridgeError('UNSUPPORTED_ENV', 'Window is not available.'));
    }

    ensureListening();

    if (signal?.aborted) {
      return Promise.reject(new KbttBridgeError('ABORTED', 'Request aborted.'));
    }

    const validatedReq = KbttExtRequest.parse(reqInput);
    seqCounter += 1;
    const id = generateRequestId(seqCounter);

    return new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        win.removeEventListener('message', onMessage);
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };

      const finishReject = (err: KbttBridgeError) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const finishResolve = (res: z.infer<typeof KbttExtResponse>) => {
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

        const parsed = KbttExtResponse.safeParse(record);
        if (!parsed.success) {
          finishReject(new KbttBridgeError('INVALID_RESPONSE', 'Invalid bridge response payload.'));
          return;
        }

        const reply = parsed.data;
        if (!reply.ok) {
          finishReject(new KbttBridgeError(reply.error, reply.message ?? reply.error));
          return;
        }

        if (validatedReq.type === 'PING') {
          if (
            !('version' in reply) ||
            typeof reply.version !== 'string' ||
            !('loggedIn' in reply) ||
            typeof reply.loggedIn !== 'boolean'
          ) {
            finishReject(new KbttBridgeError('INVALID_RESPONSE', 'Invalid PING response payload.'));
            return;
          }
          detected = true;
          readyVersion = reply.version;
        } else if (validatedReq.type === 'FETCH') {
          if (
            !('content' in reply) ||
            !Array.isArray(reply.content) ||
            !('totalElements' in reply) ||
            typeof reply.totalElements !== 'number'
          ) {
            finishReject(
              new KbttBridgeError('INVALID_RESPONSE', 'Invalid FETCH response payload.'),
            );
            return;
          }
        }

        finishResolve(reply);
      };

      const timer = setTimeout(() => {
        finishReject(new KbttBridgeError('TIMEOUT', `Extension ${validatedReq.type} timed out.`));
      }, timeoutMs);

      signal?.addEventListener('abort', onAbort, { once: true });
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

  const ping = async (signal?: AbortSignal): Promise<KbttPingResult> => {
    const reply = await sendRequest({ type: 'PING' }, pingTimeoutMs, signal);
    if (!reply.ok || !('version' in reply) || !('loggedIn' in reply)) {
      throw new KbttBridgeError('INVALID_RESPONSE', 'Invalid PING response.');
    }
    return { version: reply.version, loggedIn: reply.loggedIn };
  };

  const fetch = async (
    params: KbttFetchParams,
    signal?: AbortSignal,
  ): Promise<KbttFetchResult> => {
    const reply = await sendRequest(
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
    await sendRequest({ type: 'OPEN_LOGIN' }, openLoginTimeoutMs, signal);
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
  };
}

export const kbttBridge: KbttBridge = createKbttBridge();
