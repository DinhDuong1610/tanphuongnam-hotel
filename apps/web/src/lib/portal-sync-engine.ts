import {
  PortalForeignRow,
  PortalVnRow,
  type PortalKind,
  type PortalSyncBatchRequest,
  type PortalSyncBatchResponse,
  type PortalSyncFinishRequest,
  type PortalSyncRun,
  type PortalSyncRunStartRequest,
  type PortalSyncStatus,
} from '@tpn/contracts';
import { todayHotelIso, toHotelDayjs } from '@tpn/ui';
import { isApiClientError } from './api/client';
import { portalSyncApi } from './api/endpoints';
import { isKbttBridgeError, type KbttBridge } from './kbtt-bridge';

export const PORTAL_SYNC_FETCH_PAGE_SIZE = 500;
export const PORTAL_SYNC_MAX_BATCH_SIZE = 1000;
export const PORTAL_SYNC_LOCK_KEY = 'tpn_portal_sync_lock';
export const PORTAL_SYNC_CHANNEL_NAME = 'tpn-portal-sync';
export const PORTAL_SYNC_LOCK_TTL_MS = 90_000;
export const PORTAL_SYNC_LOCK_HEARTBEAT_MS = 15_000;
const STALE_RUNNING_CUTOFF_MS = 30 * 60_000;

export interface MonthRange {
  month: string; // YYYY-MM
  dateFrom: string; // YYYY-MM-DD
  dateTo: string; // YYYY-MM-DD
}

export interface PortalSyncProgress {
  phase: 'PING' | 'HISTORY' | 'CURRENT' | 'FINISHING';
  kind: PortalKind | null;
  month: string | null;
  page: number;
  rowsDone: number;
  created: number;
  updated: number;
  staysCreated: number;
  skipped: number;
  percent: number;
}

export interface PortalSyncErrorInfo {
  code: string;
  message: string;
  at: string;
}

export interface PortalSyncRunSummary {
  received: number;
  created: number;
  updated: number;
  staysCreated: number;
  skipped: number;
}

export type PortalSyncOutcome =
  | {
      outcome: 'SUCCESS';
      run: PortalSyncRun;
      stats: PortalSyncRunSummary;
      extensionVersion?: string | null;
    }
  | {
      outcome: 'NO_EXTENSION' | 'LOCKED';
    }
  | {
      outcome: 'NOT_LOGGED_IN' | 'FAILED' | 'CANCELLED';
      errorCode: string;
      message: string;
      extensionVersion?: string | null;
    };

export interface PortalSyncApiClient {
  getStatus(signal?: AbortSignal): Promise<PortalSyncStatus>;
  startRun(input: PortalSyncRunStartRequest): Promise<PortalSyncRun>;
  submitBatch(
    runId: string,
    input: PortalSyncBatchRequest,
    signal?: AbortSignal,
  ): Promise<PortalSyncBatchResponse>;
  finishRun(runId: string, input: PortalSyncFinishRequest): Promise<PortalSyncRun>;
}

export interface PortalSyncLockPayload {
  ownerId: string;
  trigger: 'AUTO' | 'MANUAL';
  expiresAt: number;
}

export type PortalSyncBroadcastMessage =
  | {
      type: 'SYNC_STARTED';
      ownerId: string;
      trigger: 'AUTO' | 'MANUAL';
      progress: PortalSyncProgress;
    }
  | {
      type: 'SYNC_PROGRESS';
      ownerId: string;
      progress: PortalSyncProgress;
    }
  | {
      type: 'SYNC_FINISHED';
      ownerId: string;
      outcome: 'SUCCESS' | 'FAILED' | 'NOT_LOGGED_IN' | 'CANCELLED';
      errorCode?: string;
      message?: string;
    };

export interface BroadcastChannelLike {
  postMessage(message: unknown): void;
  close(): void;
  onmessage: ((event: MessageEvent) => void) | null;
}

export interface PortalSyncLockAdapter {
  acquire(ownerId: string, trigger: 'AUTO' | 'MANUAL'): boolean;
  refresh(ownerId: string, trigger: 'AUTO' | 'MANUAL'): void;
  release(ownerId: string): void;
  isLockedByOther(ownerId: string): boolean;
  broadcast(message: PortalSyncBroadcastMessage): void;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function createBrowserPortalSyncLock(options?: {
  storage?: StorageLike | null;
  channel?: BroadcastChannelLike | null;
  now?: () => number;
  ttlMs?: number;
}): PortalSyncLockAdapter {
  const getStorage = (): StorageLike | null => {
    if (options && 'storage' in options) return options.storage ?? null;
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };

  const now = options?.now ?? (() => Date.now());
  const ttlMs = options?.ttlMs ?? PORTAL_SYNC_LOCK_TTL_MS;

  const readLock = (storage: StorageLike | null): PortalSyncLockPayload | null => {
    if (!storage) return null;
    try {
      const raw = storage.getItem(PORTAL_SYNC_LOCK_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<PortalSyncLockPayload>;
      if (
        typeof parsed.ownerId === 'string' &&
        typeof parsed.expiresAt === 'number' &&
        (parsed.trigger === 'AUTO' || parsed.trigger === 'MANUAL')
      ) {
        return parsed as PortalSyncLockPayload;
      }
      return null;
    } catch {
      return null;
    }
  };

  return {
    acquire(ownerId, trigger) {
      const storage = getStorage();
      if (!storage) return true;
      const currentTime = now();
      const existing = readLock(storage);
      if (existing && existing.expiresAt > currentTime && existing.ownerId !== ownerId) {
        return false;
      }
      const payload: PortalSyncLockPayload = {
        ownerId,
        trigger,
        expiresAt: currentTime + ttlMs,
      };
      try {
        storage.setItem(PORTAL_SYNC_LOCK_KEY, JSON.stringify(payload));
        const confirmed = readLock(storage);
        return confirmed?.ownerId === ownerId;
      } catch {
        return true;
      }
    },

    refresh(ownerId, trigger) {
      const storage = getStorage();
      if (!storage) return;
      const existing = readLock(storage);
      if (existing && existing.ownerId !== ownerId) return;
      try {
        storage.setItem(
          PORTAL_SYNC_LOCK_KEY,
          JSON.stringify({
            ownerId,
            trigger,
            expiresAt: now() + ttlMs,
          } satisfies PortalSyncLockPayload),
        );
      } catch {
        // Ignore storage write errors
      }
    },

    release(ownerId) {
      const storage = getStorage();
      if (!storage) return;
      const existing = readLock(storage);
      if (existing && existing.ownerId !== ownerId) return;
      try {
        storage.removeItem(PORTAL_SYNC_LOCK_KEY);
      } catch {
        // Ignore storage remove errors
      }
    },

    isLockedByOther(ownerId) {
      const storage = getStorage();
      const existing = readLock(storage);
      return Boolean(existing && existing.expiresAt > now() && existing.ownerId !== ownerId);
    },

    broadcast(message) {
      if (options?.channel) {
        try {
          options.channel.postMessage(message);
        } catch {
          // Ignore closed channel
        }
      }
    },
  };
}

/**
 * Splits `[fromIso, toIso]` into inclusive calendar month ranges in Asia/Ho_Chi_Minh.
 */
export function splitDateRangeByMonth(fromIso: string, toIso: string): MonthRange[] {
  const start = toHotelDayjs(fromIso);
  const end = toHotelDayjs(toIso);
  if (!start || !end) return [];

  const startDate = start.format('YYYY-MM-DD');
  const endDate = end.format('YYYY-MM-DD');
  if (startDate > endDate) return [];

  const ranges: MonthRange[] = [];
  let cursor = start.startOf('month');
  const endMonthStart = end.startOf('month');

  while (!cursor.isAfter(endMonthStart, 'day')) {
    const monthStartIso = cursor.format('YYYY-MM-DD');
    const monthEndIso = cursor.endOf('month').format('YYYY-MM-DD');
    const dateFrom = startDate > monthStartIso ? startDate : monthStartIso;
    const dateTo = endDate < monthEndIso ? endDate : monthEndIso;
    if (dateFrom <= dateTo) {
      ranges.push({
        month: cursor.format('YYYY-MM'),
        dateFrom,
        dateTo,
      });
    }
    cursor = cursor.add(1, 'month').startOf('month');
  }

  return ranges;
}

export function chunkArray<T>(items: readonly T[], maxChunkSize = PORTAL_SYNC_MAX_BATCH_SIZE): T[][] {
  if (items.length === 0) return [];
  const size = Math.max(1, Math.trunc(maxChunkSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

const SENSITIVE_FIELD_RE = /^(anhcc|image|noidungxml)/i;

export function sanitizePortalRow(
  kind: PortalKind,
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_FIELD_RE.test(key)) continue;
    cleaned[key] = value;
  }

  const rawId = cleaned.id;
  if (typeof rawId === 'number' && Number.isFinite(rawId)) {
    cleaned.id = String(rawId);
  }
  if (typeof cleaned.hoTen !== 'string') {
    cleaned.hoTen = cleaned.hoTen === null || cleaned.hoTen === undefined ? '' : String(cleaned.hoTen);
  }

  return kind === 'VN' ? PortalVnRow.parse(cleaned) : PortalForeignRow.parse(cleaned);
}

export function isAutoSyncDue(status: PortalSyncStatus, nowMs = Date.now()): boolean {
  const intervalMs = Math.max(1, status.intervalMinutes) * 60_000;
  const lastRun = status.lastRun;
  if (!lastRun) {
    return true;
  }

  if (lastRun.status === 'RUNNING') {
    const startedMs = Date.parse(lastRun.startedAt);
    if (Number.isFinite(startedMs) && nowMs - startedMs < STALE_RUNNING_CUTOFF_MS) {
      return false;
    }
    return true;
  }

  const referenceIso = lastRun.finishedAt ?? lastRun.startedAt;
  const refMs = Date.parse(referenceIso);
  if (!Number.isFinite(refMs)) {
    return true;
  }
  return nowMs - refMs > intervalMs;
}

export function computeNextAutoSyncAt(
  status: PortalSyncStatus | null | undefined,
  nowMs = Date.now(),
): string | null {
  if (!status) return null;
  const intervalMs = Math.max(1, status.intervalMinutes) * 60_000;
  const lastRun = status.lastRun;
  if (!lastRun) {
    return new Date(nowMs).toISOString();
  }
  const referenceIso = lastRun.finishedAt ?? lastRun.startedAt;
  const refMs = Date.parse(referenceIso);
  if (!Number.isFinite(refMs)) {
    return new Date(nowMs + intervalMs).toISOString();
  }
  const nextMs = Math.max(nowMs, refMs + intervalMs);
  return new Date(nextMs).toISOString();
}

function extractSyncErrorDetails(err: unknown): { code: string; message: string } {
  if (isKbttBridgeError(err)) {
    return { code: err.code, message: err.message };
  }
  if (isApiClientError(err)) {
    return { code: err.code, message: err.message };
  }
  if (err instanceof DOMException && err.name === 'AbortError') {
    return { code: 'ABORTED', message: 'Sync cancelled.' };
  }
  if (err instanceof Error) {
    return { code: 'SYNC_ERROR', message: err.message };
  }
  return { code: 'SYNC_ERROR', message: 'Unknown sync error.' };
}

let inMemoryActiveOwner: string | null = null;

export function resetInMemorySyncLockForTests(): void {
  inMemoryActiveOwner = null;
}

export interface ExecutePortalSyncOptions {
  trigger: 'AUTO' | 'MANUAL';
  bridge: KbttBridge;
  api?: PortalSyncApiClient;
  signal?: AbortSignal;
  todayIso?: string;
  skipPingCheck?: boolean;
  pageSize?: number;
  maxBatchSize?: number;
  lock?: PortalSyncLockAdapter;
  ownerId?: string;
  onProgress?: (progress: PortalSyncProgress) => void;
}

export async function executePortalSync(
  options: ExecutePortalSyncOptions,
): Promise<PortalSyncOutcome> {
  const {
    trigger,
    bridge,
    api = portalSyncApi,
    signal,
    todayIso = todayHotelIso(),
    skipPingCheck = false,
    pageSize = PORTAL_SYNC_FETCH_PAGE_SIZE,
    maxBatchSize = PORTAL_SYNC_MAX_BATCH_SIZE,
    lock = createBrowserPortalSyncLock(),
    ownerId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    onProgress,
  } = options;

  if (inMemoryActiveOwner !== null) {
    return { outcome: 'LOCKED' };
  }
  if (!lock.acquire(ownerId, trigger)) {
    return { outcome: 'LOCKED' };
  }
  inMemoryActiveOwner = ownerId;

  const heartbeat = setInterval(() => {
    lock.refresh(ownerId, trigger);
  }, PORTAL_SYNC_LOCK_HEARTBEAT_MS);

  const emitProgress = (progress: PortalSyncProgress) => {
    onProgress?.(progress);
    lock.broadcast({ type: 'SYNC_PROGRESS', ownerId, progress });
  };

  const handlePageUnload = () => {
    if (inMemoryActiveOwner === ownerId) {
      inMemoryActiveOwner = null;
    }
    lock.release(ownerId);
    lock.broadcast({ type: 'SYNC_FINISHED', ownerId, outcome: 'CANCELLED' });
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', handlePageUnload);
    window.addEventListener('beforeunload', handlePageUnload);
  }

  let runId: string | null = null;
  let probedExtensionVersion: string | null = null;

  try {
    if (signal?.aborted) {
      return { outcome: 'CANCELLED', errorCode: 'ABORTED', message: 'Sync cancelled.' };
    }

    const initialProgress: PortalSyncProgress = {
      phase: 'PING',
      kind: null,
      month: null,
      page: 0,
      rowsDone: 0,
      created: 0,
      updated: 0,
      staysCreated: 0,
      skipped: 0,
      percent: 0,
    };
    onProgress?.(initialProgress);
    lock.broadcast({ type: 'SYNC_STARTED', ownerId, trigger, progress: initialProgress });

    if (!skipPingCheck) {
      const probe = await bridge.probe(signal);
      probedExtensionVersion = probe.version;
      if (!probe.installed) {
        return { outcome: 'NO_EXTENSION' };
      }
      if (!probe.loggedIn) {
        const message = probe.errorMessage ?? 'Chưa đăng nhập cổng khai báo lưu trú.';
        const code = probe.errorCode ?? 'NOT_LOGGED_IN';
        lock.broadcast({
          type: 'SYNC_FINISHED',
          ownerId,
          outcome: 'NOT_LOGGED_IN',
          errorCode: code,
          message,
        });
        return {
          outcome: 'NOT_LOGGED_IN',
          errorCode: code,
          message,
          extensionVersion: probe.version,
        };
      }
    }

    const status = await api.getStatus(signal);
    if (signal?.aborted) {
      return { outcome: 'CANCELLED', errorCode: 'ABORTED', message: 'Sync cancelled.' };
    }

    const run = await api.startRun({ trigger });
    runId = run.id;

    const months = splitDateRangeByMonth(status.fetchFrom, todayIso);
    const kinds: readonly PortalKind[] = ['VN', 'FOREIGN'];
    const totalSteps = Math.max(1, kinds.length * (months.length + 1));
    let completedSteps = 0;

    const stats: PortalSyncRunSummary = {
      received: 0,
      created: 0,
      updated: 0,
      staysCreated: 0,
      skipped: 0,
    };

    const reportProgress = (
      phase: PortalSyncProgress['phase'],
      kind: PortalKind | null,
      month: string | null,
      page: number,
    ) => {
      const percent = Math.min(99, Math.round((completedSteps / totalSteps) * 100));
      emitProgress({
        phase,
        kind,
        month,
        page,
        rowsDone: stats.received,
        created: stats.created,
        updated: stats.updated,
        staysCreated: stats.staysCreated,
        skipped: stats.skipped,
        percent,
      });
    };

    const ingestPages = async (
      kind: PortalKind,
      endpoint: 'history' | 'current',
      monthRange: MonthRange | null,
    ) => {
      let page = 0;
      while (true) {
        if (signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        reportProgress(
          endpoint === 'history' ? 'HISTORY' : 'CURRENT',
          kind,
          monthRange?.month ?? null,
          page,
        );

        const res = await bridge.fetch(
          {
            kind,
            endpoint,
            dateFrom: monthRange?.dateFrom,
            dateTo: monthRange?.dateTo,
            page,
            size: pageSize,
          },
          signal,
        );

        if (res.content.length > 0) {
          const sanitizedRows = res.content.map((row) => sanitizePortalRow(kind, row));
          const chunks = chunkArray(sanitizedRows, maxBatchSize);
          for (const chunk of chunks) {
            if (signal?.aborted) {
              throw new DOMException('Aborted', 'AbortError');
            }
            const batchPayload: PortalSyncBatchRequest =
              kind === 'VN'
                ? { kind: 'VN', rows: chunk as PortalSyncBatchRequest['rows'] & Array<Record<string, unknown>> }
                : { kind: 'FOREIGN', rows: chunk as PortalSyncBatchRequest['rows'] & Array<Record<string, unknown>> };
            const batchRes = await api.submitBatch(run.id, batchPayload, signal);
            stats.received += batchRes.received;
            stats.created += batchRes.created;
            stats.updated += batchRes.updated;
            stats.staysCreated += batchRes.staysCreated;
            stats.skipped += batchRes.skipped.length;
            reportProgress(
              endpoint === 'history' ? 'HISTORY' : 'CURRENT',
              kind,
              monthRange?.month ?? null,
              page,
            );
          }
        }

        const reachedEndByCount =
          res.content.length === 0 ||
          res.content.length < pageSize ||
          (res.totalElements > 0 && (page + 1) * pageSize >= res.totalElements);

        if (reachedEndByCount) {
          break;
        }
        page += 1;
      }
      completedSteps += 1;
    };

    for (const kind of kinds) {
      for (const monthRange of months) {
        await ingestPages(kind, 'history', monthRange);
      }
      await ingestPages(kind, 'current', null);
    }

    emitProgress({
      phase: 'FINISHING',
      kind: null,
      month: null,
      page: 0,
      rowsDone: stats.received,
      created: stats.created,
      updated: stats.updated,
      staysCreated: stats.staysCreated,
      skipped: stats.skipped,
      percent: 100,
    });

    const finishedRun = await api.finishRun(run.id, { status: 'SUCCESS' });
    lock.broadcast({ type: 'SYNC_FINISHED', ownerId, outcome: 'SUCCESS' });
    return {
      outcome: 'SUCCESS',
      run: finishedRun,
      stats,
      extensionVersion: probedExtensionVersion,
    };
  } catch (err) {
    const { code, message } = extractSyncErrorDetails(err);
    const isAborted = Boolean(signal?.aborted) || code === 'ABORTED';
    const isNotLoggedIn = code === 'NOT_LOGGED_IN';
    const failureText = (isAborted ? 'Cancelled by user' : message).slice(0, 500);

    if (runId) {
      try {
        await api.finishRun(runId, {
          status: 'FAILED',
          error: failureText,
        });
      } catch {
        // Preserve original failure
      }
    }

    const broadcastOutcome = isAborted
      ? 'CANCELLED'
      : isNotLoggedIn
        ? 'NOT_LOGGED_IN'
        : 'FAILED';
    lock.broadcast({
      type: 'SYNC_FINISHED',
      ownerId,
      outcome: broadcastOutcome,
      errorCode: code,
      message,
    });

    if (isAborted) {
      return { outcome: 'CANCELLED', errorCode: 'ABORTED', message: failureText };
    }
    if (isNotLoggedIn) {
      return { outcome: 'NOT_LOGGED_IN', errorCode: code, message };
    }
    return { outcome: 'FAILED', errorCode: code, message };
  } finally {
    clearInterval(heartbeat);
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', handlePageUnload);
      window.removeEventListener('beforeunload', handlePageUnload);
    }
    if (inMemoryActiveOwner === ownerId) {
      inMemoryActiveOwner = null;
    }
    lock.release(ownerId);
  }
}

export type ExtensionCheckStatus = 'checking' | 'installed' | 'not_installed';

export interface PortalSyncControllerSnapshot {
  extensionStatus: ExtensionCheckStatus;
  extensionVersion: string | null;
  portalLoggedIn: boolean;
  isSyncing: boolean;
  syncingInOtherTab: boolean;
  progress: PortalSyncProgress | null;
  lastError: PortalSyncErrorInfo | null;
  lastOutcome: PortalSyncOutcome | null;
  nextAutoSyncAt: string | null;
}

export interface PortalSyncControllerOptions {
  bridge: KbttBridge;
  api?: PortalSyncApiClient;
  lock?: PortalSyncLockAdapter;
  createChannel?: () => BroadcastChannelLike | null;
  onSuccessInvalidate?: () => void;
  onNotifyToast?: (event: {
    trigger: 'AUTO' | 'MANUAL';
    outcome: 'SUCCESS' | 'FAILED' | 'NOT_LOGGED_IN' | 'NO_EXTENSION' | 'LOCKED' | 'CANCELLED';
    errorCode?: string;
    message?: string;
    stats?: PortalSyncRunSummary;
  }) => void;
  now?: () => number;
  autoRunEnabled?: boolean;
}

export class PortalSyncController {
  private readonly bridge: KbttBridge;
  private readonly api: PortalSyncApiClient;
  private readonly lock: PortalSyncLockAdapter;
  private readonly createChannel?: () => BroadcastChannelLike | null;
  private readonly onSuccessInvalidate?: () => void;
  private readonly onNotifyToast?: PortalSyncControllerOptions['onNotifyToast'];
  private readonly now: () => number;
  private readonly ownerId: string;

  private channel: BroadcastChannelLike | null = null;
  private unsubscribeReady: (() => void) | null = null;
  private abortController: AbortController | null = null;
  private intervalTimer: ReturnType<typeof setInterval> | null = null;
  private activeIntervalMinutes: number | null = null;
  private initialAutoChecked = false;
  private started = false;
  private disposed = false;
  private listeners = new Set<() => void>();

  private snapshot: PortalSyncControllerSnapshot = {
    extensionStatus: 'checking',
    extensionVersion: null,
    portalLoggedIn: false,
    isSyncing: false,
    syncingInOtherTab: false,
    progress: null,
    lastError: null,
    lastOutcome: null,
    nextAutoSyncAt: null,
  };

  constructor(options: PortalSyncControllerOptions) {
    this.bridge = options.bridge;
    this.api = options.api ?? portalSyncApi;
    this.createChannel = options.createChannel;
    this.now = options.now ?? (() => Date.now());
    this.ownerId = `ctrl-${this.now()}-${Math.random().toString(36).slice(2, 8)}`;

    this.lock =
      options.lock ??
      createBrowserPortalSyncLock({
        channel: {
          postMessage: (msg) => {
            this.channel?.postMessage(msg);
          },
          close: () => {
            this.channel?.close();
          },
          onmessage: null,
        },
        now: this.now,
      });
    this.onSuccessInvalidate = options.onSuccessInvalidate;
    this.onNotifyToast = options.onNotifyToast;

    this.start();
  }

  private handleStorageEvent = (event: StorageEvent): void => {
    if (event.key !== PORTAL_SYNC_LOCK_KEY) return;
    if (!this.lock.isLockedByOther(this.ownerId)) {
      this.updateSnapshot({ syncingInOtherTab: false, progress: null });
    }
  };

  start(): void {
    if (this.started) return;
    this.disposed = false;
    this.started = true;

    if (!this.channel) {
      if (this.createChannel) {
        this.channel = this.createChannel();
      } else if (typeof BroadcastChannel !== 'undefined') {
        try {
          this.channel = new BroadcastChannel(PORTAL_SYNC_CHANNEL_NAME);
        } catch {
          this.channel = null;
        }
      }
      if (this.channel) {
        this.channel.onmessage = (event: MessageEvent) => {
          this.handleBroadcastMessage(event.data as PortalSyncBroadcastMessage);
        };
      }
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.handleStorageEvent);
    }

    this.bridge.ensureListening();
    if (!this.unsubscribeReady) {
      this.unsubscribeReady = this.bridge.subscribeReady((version) => {
        this.updateSnapshot({
          extensionStatus: 'installed',
          extensionVersion: version,
        });
        if (!this.snapshot.isSyncing) {
          void this.recheckConnection();
        }
      });
    }

    if (this.lock.isLockedByOther(this.ownerId)) {
      this.updateSnapshot({ syncingInOtherTab: true });
    }
  }

  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.abortController?.abort();
    this.abortController = null;
    if (inMemoryActiveOwner === this.ownerId) {
      inMemoryActiveOwner = null;
    }
    this.lock.release(this.ownerId);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', this.handleStorageEvent);
    }
    if (this.intervalTimer) {
      clearInterval(this.intervalTimer);
      this.intervalTimer = null;
    }
    this.activeIntervalMinutes = null;
    this.unsubscribeReady?.();
    this.unsubscribeReady = null;
    if (this.channel) {
      this.channel.onmessage = null;
      this.channel.close();
      this.channel = null;
    }
  }

  getSnapshot = (): PortalSyncControllerSnapshot => {
    return this.snapshot;
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private updateSnapshot(patch: Partial<PortalSyncControllerSnapshot>): void {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener();
    }
  }

  private handleBroadcastMessage(msg: PortalSyncBroadcastMessage | null | undefined): void {
    if (!msg || typeof msg !== 'object' || msg.ownerId === this.ownerId) return;
    if (msg.type === 'SYNC_STARTED' || msg.type === 'SYNC_PROGRESS') {
      this.updateSnapshot({
        syncingInOtherTab: true,
        progress: msg.progress,
      });
    } else if (msg.type === 'SYNC_FINISHED') {
      this.updateSnapshot({
        syncingInOtherTab: false,
        progress: null,
        lastError:
          msg.outcome === 'FAILED' || msg.outcome === 'NOT_LOGGED_IN'
            ? {
                code: msg.errorCode ?? msg.outcome,
                message: msg.message ?? msg.outcome,
                at: new Date(this.now()).toISOString(),
              }
            : msg.outcome === 'SUCCESS'
              ? null
              : this.snapshot.lastError,
      });
      if (msg.outcome === 'SUCCESS') {
        this.onSuccessInvalidate?.();
      }
    }
  }

  async recheckConnection(): Promise<boolean> {
    this.updateSnapshot({
      extensionStatus:
        this.snapshot.extensionStatus === 'installed' ? 'installed' : 'checking',
    });
    const probe = await this.bridge.probe();
    const shouldClearNotLoggedIn =
      probe.installed && probe.loggedIn && this.snapshot.lastError?.code === 'NOT_LOGGED_IN';
    this.updateSnapshot({
      extensionStatus: probe.installed ? 'installed' : 'not_installed',
      extensionVersion: probe.version,
      portalLoggedIn: probe.loggedIn,
      ...(shouldClearNotLoggedIn ? { lastError: null } : {}),
    });
    return probe.installed && probe.loggedIn;
  }

  async openPortalLogin(): Promise<boolean> {
    try {
      await this.bridge.openLogin();
      return true;
    } catch (err) {
      const { code, message } = extractSyncErrorDetails(err);
      this.updateSnapshot({
        lastError: {
          code,
          message,
          at: new Date(this.now()).toISOString(),
        },
      });
      this.onNotifyToast?.({
        trigger: 'MANUAL',
        outcome: 'FAILED',
        errorCode: code,
        message,
      });
      return false;
    }
  }

  async runSync(trigger: 'AUTO' | 'MANUAL'): Promise<PortalSyncOutcome> {
    if (this.snapshot.isSyncing || this.lock.isLockedByOther(this.ownerId)) {
      if (trigger === 'MANUAL') {
        this.onNotifyToast?.({ trigger, outcome: 'LOCKED' });
      }
      return { outcome: 'LOCKED' };
    }

    const controller = new AbortController();
    this.abortController = controller;
    this.updateSnapshot({
      isSyncing: true,
      progress: {
        phase: 'PING',
        kind: null,
        month: null,
        page: 0,
        rowsDone: 0,
        created: 0,
        updated: 0,
        staysCreated: 0,
        skipped: 0,
        percent: 0,
      },
      ...(trigger === 'MANUAL' ? { lastError: null } : {}),
    });

    try {
      const result = await executePortalSync({
        trigger,
        bridge: this.bridge,
        api: this.api,
        signal: controller.signal,
        lock: this.lock,
        ownerId: this.ownerId,
        onProgress: (progress) => {
          this.updateSnapshot({ progress });
        },
      });

      const intervalMs = (this.activeIntervalMinutes ?? 60) * 60_000;
      const nextAutoSyncAt =
        result.outcome === 'SUCCESS' || result.outcome === 'FAILED' || result.outcome === 'NOT_LOGGED_IN'
          ? new Date(this.now() + intervalMs).toISOString()
          : this.snapshot.nextAutoSyncAt;

      if (result.outcome === 'NO_EXTENSION') {
        this.updateSnapshot({
          extensionStatus: 'not_installed',
          extensionVersion: null,
          portalLoggedIn: false,
          lastOutcome: result,
        });
        if (trigger === 'MANUAL') {
          this.onNotifyToast?.({ trigger, outcome: 'NO_EXTENSION' });
        }
      } else if (result.outcome === 'NOT_LOGGED_IN') {
        this.updateSnapshot({
          extensionStatus: 'installed',
          extensionVersion: result.extensionVersion ?? this.snapshot.extensionVersion,
          portalLoggedIn: false,
          lastError: {
            code: result.errorCode,
            message: result.message,
            at: new Date(this.now()).toISOString(),
          },
          lastOutcome: result,
          nextAutoSyncAt,
        });
        this.onNotifyToast?.({
          trigger,
          outcome: 'NOT_LOGGED_IN',
          errorCode: result.errorCode,
          message: result.message,
        });
      } else if (result.outcome === 'FAILED') {
        this.updateSnapshot({
          lastError: {
            code: result.errorCode,
            message: result.message,
            at: new Date(this.now()).toISOString(),
          },
          lastOutcome: result,
          nextAutoSyncAt,
        });
        this.onNotifyToast?.({
          trigger,
          outcome: 'FAILED',
          errorCode: result.errorCode,
          message: result.message,
        });
      } else if (result.outcome === 'CANCELLED') {
        this.updateSnapshot({
          lastOutcome: result,
        });
        if (trigger === 'MANUAL') {
          this.onNotifyToast?.({ trigger, outcome: 'CANCELLED' });
        }
      } else if (result.outcome === 'SUCCESS') {
        this.updateSnapshot({
          extensionStatus: 'installed',
          extensionVersion: result.extensionVersion ?? this.snapshot.extensionVersion,
          portalLoggedIn: true,
          lastError: null,
          lastOutcome: result,
          nextAutoSyncAt,
        });
        this.onSuccessInvalidate?.();
        if (trigger === 'MANUAL') {
          this.onNotifyToast?.({
            trigger,
            outcome: 'SUCCESS',
            stats: result.stats,
          });
        }
      }

      return result;
    } finally {
      if (this.abortController === controller) {
        this.abortController = null;
      }
      this.updateSnapshot({
        isSyncing: false,
        progress: null,
      });
    }
  }

  cancelSync(): void {
    this.abortController?.abort();
  }

  configureAutoSchedule(status: PortalSyncStatus): void {
    if (this.disposed) return;

    const intervalMinutes = Math.max(1, status.intervalMinutes);
    if (this.activeIntervalMinutes !== intervalMinutes) {
      if (this.intervalTimer) {
        clearInterval(this.intervalTimer);
      }
      this.activeIntervalMinutes = intervalMinutes;
      this.intervalTimer = setInterval(() => {
        if (!this.disposed) {
          void this.runSync('AUTO');
        }
      }, intervalMinutes * 60_000);
    }

    if (!this.initialAutoChecked) {
      this.initialAutoChecked = true;
      const nowMs = this.now();
      this.updateSnapshot({
        nextAutoSyncAt: computeNextAutoSyncAt(status, nowMs),
      });
      if (isAutoSyncDue(status, nowMs)) {
        void this.runSync('AUTO');
      } else {
        void this.recheckConnection();
      }
    } else if (!this.snapshot.nextAutoSyncAt) {
      this.updateSnapshot({
        nextAutoSyncAt: computeNextAutoSyncAt(status, this.now()),
      });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.listeners.clear();
  }
}
