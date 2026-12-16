import type { z } from 'zod';
import {
  type OneHotelSyncBatchRequest,
  type OneHotelSyncBatchResponse,
  type OneHotelSyncFinishRequest,
  type OneHotelSyncRun,
  type OneHotelSyncRunStartRequest,
  type OneHotelSyncStatus,
  OneHotelSkipReason,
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
import { oneHotelSyncApi, portalSyncApi } from './api/endpoints';
import { isKbttBridgeError, type KbttBridge } from './kbtt-bridge';

export const PORTAL_SYNC_FETCH_PAGE_SIZE = 500;
export const PORTAL_SYNC_MAX_BATCH_SIZE = 1000;
export const ONEHOTEL_SYNC_MAX_BATCH_SIZE = 200;
export const PORTAL_SYNC_LOCK_KEY = 'tpn_portal_sync_lock';
export const ONEHOTEL_SKIP_REASONS_STORAGE_KEY = 'tpn_oh_last_run_skip_reasons';
export const PORTAL_SYNC_CHANNEL_NAME = 'tpn-portal-sync';
export const PORTAL_SYNC_LOCK_TTL_MS = 90_000;
export const PORTAL_SYNC_LOCK_HEARTBEAT_MS = 15_000;
const STALE_RUNNING_CUTOFF_MS = 30 * 60_000;

export type OneHotelSkipReasonType = z.infer<typeof OneHotelSkipReason>;
export type OneHotelSkipReasonCounts = Partial<Record<OneHotelSkipReasonType, number>>;

export interface OneHotelSkipReasonsSummary {
  runId: string;
  counts: OneHotelSkipReasonCounts;
}

export interface MonthRange {
  month: string; // YYYY-MM
  dateFrom: string; // YYYY-MM-DD
  dateTo: string; // YYYY-MM-DD
}

export interface PortalSyncProgress {
  phase:
    | 'PING'
    | 'HISTORY'
    | 'CURRENT'
    | 'FINISHING'
    | 'OH_STATUS'
    | 'OH_FETCH'
    | 'OH_BATCH'
    | 'OH_FINISHING';
  kind: PortalKind | null;
  month: string | null;
  page: number;
  rowsDone: number;
  created: number;
  updated: number;
  staysCreated: number;
  skipped: number;
  percent: number;
  dateFrom?: string | null;
  dateTo?: string | null;
  batch?: number;
  totalBatches?: number;
  cancelled?: number;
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

export interface OneHotelSyncRunSummary {
  received: number;
  created: number;
  updated: number;
  cancelled: number;
  skipped: number;
}

export type OneHotelSyncOutcome =
  | {
      outcome: 'SUCCESS';
      run: OneHotelSyncRun;
      stats: OneHotelSyncRunSummary;
      skipReasons: OneHotelSkipReasonCounts;
    }
  | {
      outcome: 'NOT_LOGGED_IN' | 'FAILED' | 'CANCELLED';
      errorCode: string;
      message: string;
    };

export type DataSyncOutcome =
  | {
      outcome: 'NO_EXTENSION' | 'LOCKED';
    }
  | {
      outcome: 'CANCELLED';
      kbtt: PortalSyncOutcome | null;
      oneHotel: OneHotelSyncOutcome | null;
    }
  | {
      outcome: 'COMPLETED';
      extensionVersion?: string | null;
      kbtt: PortalSyncOutcome;
      oneHotel: OneHotelSyncOutcome;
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

export interface OneHotelSyncApiClient {
  getStatus(signal?: AbortSignal): Promise<OneHotelSyncStatus>;
  startRun(input: OneHotelSyncRunStartRequest): Promise<OneHotelSyncRun>;
  submitBatch(
    runId: string,
    input: OneHotelSyncBatchRequest,
    signal?: AbortSignal,
  ): Promise<OneHotelSyncBatchResponse>;
  finishRun(runId: string, input: OneHotelSyncFinishRequest): Promise<OneHotelSyncRun>;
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
      kbttOutcome?: 'SUCCESS' | 'FAILED' | 'NOT_LOGGED_IN' | 'CANCELLED';
      kbttErrorCode?: string;
      kbttMessage?: string;
      ohOutcome?: 'SUCCESS' | 'FAILED' | 'NOT_LOGGED_IN' | 'CANCELLED';
      ohErrorCode?: string;
      ohMessage?: string;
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

export function addYearsIso(isoDate: string, years: number): string {
  const parsed = toHotelDayjs(isoDate);
  if (!parsed) return isoDate;
  return parsed.add(years, 'year').format('YYYY-MM-DD');
}

let inMemoryLastOhSkipReasons: OneHotelSkipReasonsSummary | null = null;

function sanitizeSkipReasonsSummary(raw: unknown): OneHotelSkipReasonsSummary | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (typeof record.runId !== 'string' || !record.runId) return null;
  if (!record.counts || typeof record.counts !== 'object' || Array.isArray(record.counts)) {
    return null;
  }
  const counts: OneHotelSkipReasonCounts = {};
  for (const [k, v] of Object.entries(record.counts as Record<string, unknown>)) {
    const parsedKey = OneHotelSkipReason.safeParse(k);
    if (parsedKey.success && typeof v === 'number' && Number.isInteger(v) && v > 0) {
      counts[parsedKey.data] = v;
    }
  }
  return { runId: record.runId, counts };
}

export function saveLastOneHotelSkipReasons(
  summary: OneHotelSkipReasonsSummary,
  storage?: StorageLike | null,
): void {
  const clean = sanitizeSkipReasonsSummary(summary);
  if (!clean) return;
  inMemoryLastOhSkipReasons = clean;
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;
  if (!targetStorage) return;
  try {
    targetStorage.setItem(ONEHOTEL_SKIP_REASONS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage write errors
  }
}

export function loadLastOneHotelSkipReasons(
  storage?: StorageLike | null,
): OneHotelSkipReasonsSummary | null {
  const targetStorage =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? (() => {
            try {
              return window.localStorage;
            } catch {
              return null;
            }
          })()
        : null;
  if (targetStorage) {
    try {
      const raw = targetStorage.getItem(ONEHOTEL_SKIP_REASONS_STORAGE_KEY);
      if (raw) {
        const parsed = sanitizeSkipReasonsSummary(JSON.parse(raw));
        if (parsed) {
          inMemoryLastOhSkipReasons = parsed;
          return parsed;
        }
      }
    } catch {
      // Ignore storage read errors
    }
  }
  return inMemoryLastOhSkipReasons;
}

export function resetOneHotelSkipReasonsForTests(): void {
  inMemoryLastOhSkipReasons = null;
}

export interface AutoSyncStatusLike {
  lastRun: {
    status: 'RUNNING' | 'SUCCESS' | 'FAILED';
    startedAt: string;
    finishedAt: string | null;
  } | null;
  intervalMinutes: number;
}

export function isAutoSyncDue(status: AutoSyncStatusLike, nowMs = Date.now()): boolean {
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

export function isCombinedAutoSyncDue(
  kbttStatus: AutoSyncStatusLike | null | undefined,
  ohStatus?: AutoSyncStatusLike | null,
  nowMs = Date.now(),
): boolean {
  if (kbttStatus && isAutoSyncDue(kbttStatus, nowMs)) {
    return true;
  }
  if (ohStatus && isAutoSyncDue(ohStatus, nowMs)) {
    return true;
  }
  return false;
}

export function computeNextAutoSyncAt(
  status: AutoSyncStatusLike | null | undefined,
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

export function computeCombinedNextAutoSyncAt(
  kbttStatus: AutoSyncStatusLike | null | undefined,
  ohStatus?: AutoSyncStatusLike | null,
  nowMs = Date.now(),
): string | null {
  const nextKbtt = computeNextAutoSyncAt(kbttStatus, nowMs);
  const nextOh = computeNextAutoSyncAt(ohStatus, nowMs);
  if (nextKbtt && nextOh) {
    return Date.parse(nextKbtt) <= Date.parse(nextOh) ? nextKbtt : nextOh;
  }
  return nextKbtt ?? nextOh;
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

export interface ExecuteDataSyncOptions extends ExecutePortalSyncOptions {
  oneHotelApi?: OneHotelSyncApiClient;
  oneHotelMaxBatchSize?: number;
  storage?: StorageLike | null;
}

async function withSyncLock<T>(
  config: {
    trigger: 'AUTO' | 'MANUAL';
    lock: PortalSyncLockAdapter;
    ownerId: string;
    onProgress?: (progress: PortalSyncProgress) => void;
  },
  onLocked: () => T,
  task: (emitProgress: (progress: PortalSyncProgress) => void) => Promise<T>,
): Promise<T> {
  const { trigger, lock, ownerId, onProgress } = config;
  if (inMemoryActiveOwner !== null) {
    return onLocked();
  }
  if (!lock.acquire(ownerId, trigger)) {
    return onLocked();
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

  try {
    return await task(emitProgress);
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

async function runKbttPhase(params: {
  trigger: 'AUTO' | 'MANUAL';
  bridge: KbttBridge;
  api: PortalSyncApiClient;
  signal?: AbortSignal;
  todayIso: string;
  pageSize: number;
  maxBatchSize: number;
  extensionVersion: string | null;
  percentOffset: number;
  percentSpan: number;
  emitProgress: (progress: PortalSyncProgress) => void;
}): Promise<PortalSyncOutcome> {
  const {
    trigger,
    bridge,
    api,
    signal,
    todayIso,
    pageSize,
    maxBatchSize,
    extensionVersion,
    percentOffset,
    percentSpan,
    emitProgress,
  } = params;

  let runId: string | null = null;
  try {
    if (signal?.aborted) {
      return { outcome: 'CANCELLED', errorCode: 'ABORTED', message: 'Sync cancelled.' };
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
      const percent = Math.min(
        percentOffset + percentSpan,
        percentOffset + Math.round((completedSteps / totalSteps) * percentSpan),
      );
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
      percent: percentOffset + percentSpan,
    });

    const finishedRun = await api.finishRun(run.id, { status: 'SUCCESS' });
    return {
      outcome: 'SUCCESS',
      run: finishedRun,
      stats,
      extensionVersion,
    };
  } catch (err) {
    const { code, message } = extractSyncErrorDetails(err);
    const isAborted = Boolean(signal?.aborted) || code === 'ABORTED';
    const isNotLoggedIn = code === 'NOT_LOGGED_IN';
    const failureText = (
      isAborted ? 'Cancelled by user' : isNotLoggedIn ? 'NOT_LOGGED_IN' : message
    ).slice(0, 500);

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

    if (isAborted) {
      return { outcome: 'CANCELLED', errorCode: 'ABORTED', message: failureText };
    }
    if (isNotLoggedIn) {
      return { outcome: 'NOT_LOGGED_IN', errorCode: code, message, extensionVersion };
    }
    return { outcome: 'FAILED', errorCode: code, message };
  }
}

export async function runOneHotelPhase(params: {
  trigger: 'AUTO' | 'MANUAL';
  bridge: KbttBridge;
  oneHotelApi: OneHotelSyncApiClient;
  signal?: AbortSignal;
  maxBatchSize?: number;
  storage?: StorageLike | null;
  percentOffset?: number;
  percentSpan?: number;
  emitProgress?: (progress: PortalSyncProgress) => void;
}): Promise<OneHotelSyncOutcome> {
  const {
    trigger,
    bridge,
    oneHotelApi,
    signal,
    maxBatchSize = ONEHOTEL_SYNC_MAX_BATCH_SIZE,
    storage,
    percentOffset = 62,
    percentSpan = 38,
    emitProgress,
  } = params;

  let runId: string | null = null;
  const skipReasons: OneHotelSkipReasonCounts = {};

  try {
    if (signal?.aborted) {
      return { outcome: 'CANCELLED', errorCode: 'ABORTED', message: 'Sync cancelled.' };
    }

    emitProgress?.({
      phase: 'OH_STATUS',
      kind: null,
      month: null,
      page: 0,
      rowsDone: 0,
      created: 0,
      updated: 0,
      staysCreated: 0,
      skipped: 0,
      percent: percentOffset,
    });

    const ohStatus = await oneHotelApi.getStatus(signal);
    if (signal?.aborted) {
      return { outcome: 'CANCELLED', errorCode: 'ABORTED', message: 'Sync cancelled.' };
    }

    const syncFrom = ohStatus.syncFrom;
    const dateTo = addYearsIso(syncFrom, 2);
    const run = await oneHotelApi.startRun({ trigger, syncFrom });
    runId = run.id;

    emitProgress?.({
      phase: 'OH_FETCH',
      kind: null,
      month: null,
      page: 0,
      rowsDone: 0,
      created: 0,
      updated: 0,
      staysCreated: 0,
      skipped: 0,
      percent: percentOffset + Math.round(percentSpan * 0.2),
      dateFrom: syncFrom,
      dateTo,
    });

    const fetchRes = await bridge.ohFetch({ dateFrom: syncFrom, dateTo }, signal);
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const stats: OneHotelSyncRunSummary = {
      received: 0,
      created: 0,
      updated: 0,
      cancelled: 0,
      skipped: 0,
    };

    const chunks = chunkArray(fetchRes.bookings, maxBatchSize);
    for (let idx = 0; idx < chunks.length; idx += 1) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      const chunk = chunks[idx]!;
      const batchPercent =
        percentOffset +
        Math.round(percentSpan * (0.3 + (0.6 * idx) / Math.max(1, chunks.length)));

      emitProgress?.({
        phase: 'OH_BATCH',
        kind: null,
        month: null,
        page: idx,
        rowsDone: stats.received,
        created: stats.created,
        updated: stats.updated,
        staysCreated: 0,
        skipped: stats.skipped,
        percent: batchPercent,
        dateFrom: syncFrom,
        dateTo,
        batch: idx + 1,
        totalBatches: chunks.length,
      });

      const batchRes = await oneHotelApi.submitBatch(run.id, { bookings: chunk }, signal);
      stats.received += batchRes.received;
      stats.created += batchRes.created;
      stats.updated += batchRes.updated;
      stats.skipped += batchRes.skipped.length;
      for (const item of batchRes.skipped) {
        const parsedReason = OneHotelSkipReason.safeParse(item.reason);
        if (parsedReason.success) {
          skipReasons[parsedReason.data] = (skipReasons[parsedReason.data] ?? 0) + 1;
        }
      }
    }

    emitProgress?.({
      phase: 'OH_FINISHING',
      kind: null,
      month: null,
      page: 0,
      rowsDone: stats.received,
      created: stats.created,
      updated: stats.updated,
      staysCreated: 0,
      skipped: stats.skipped,
      percent: 100,
      dateFrom: syncFrom,
      dateTo,
    });

    const finishedRun = await oneHotelApi.finishRun(run.id, {
      status: 'SUCCESS',
      complete: true,
    });
    stats.cancelled = finishedRun.cancelled;
    saveLastOneHotelSkipReasons({ runId: finishedRun.id, counts: skipReasons }, storage);

    return {
      outcome: 'SUCCESS',
      run: finishedRun,
      stats,
      skipReasons,
    };
  } catch (err) {
    const { code, message } = extractSyncErrorDetails(err);
    const isAborted = Boolean(signal?.aborted) || code === 'ABORTED';
    const isNotLoggedIn = code === 'NOT_LOGGED_IN';
    const failureText = (
      isAborted ? 'Cancelled by user' : isNotLoggedIn ? 'NOT_LOGGED_IN' : message
    ).slice(0, 500);

    if (runId) {
      if (Object.keys(skipReasons).length > 0) {
        saveLastOneHotelSkipReasons({ runId, counts: skipReasons }, storage);
      }
      try {
        await oneHotelApi.finishRun(runId, {
          status: 'FAILED',
          complete: false,
          error: failureText,
        });
      } catch {
        // Preserve original failure
      }
    }

    if (isAborted) {
      return { outcome: 'CANCELLED', errorCode: 'ABORTED', message: failureText };
    }
    if (isNotLoggedIn) {
      return { outcome: 'NOT_LOGGED_IN', errorCode: 'NOT_LOGGED_IN', message };
    }
    return { outcome: 'FAILED', errorCode: code, message };
  }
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

  return withSyncLock<PortalSyncOutcome>(
    { trigger, lock, ownerId, onProgress },
    () => ({ outcome: 'LOCKED' }),
    async (emitProgress) => {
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

      let probedExtensionVersion: string | null = null;
      if (!skipPingCheck) {
        try {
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
        } catch (err) {
          const { code, message } = extractSyncErrorDetails(err);
          const isAborted = Boolean(signal?.aborted) || code === 'ABORTED';
          lock.broadcast({
            type: 'SYNC_FINISHED',
            ownerId,
            outcome: isAborted ? 'CANCELLED' : 'FAILED',
            errorCode: code,
            message,
          });
          return isAborted
            ? { outcome: 'CANCELLED', errorCode: 'ABORTED', message: 'Cancelled by user' }
            : { outcome: 'FAILED', errorCode: code, message };
        }
      }

      const result = await runKbttPhase({
        trigger,
        bridge,
        api,
        signal,
        todayIso,
        pageSize,
        maxBatchSize,
        extensionVersion: probedExtensionVersion,
        percentOffset: 0,
        percentSpan: 100,
        emitProgress,
      });

      const broadcastOutcome =
        result.outcome === 'SUCCESS'
          ? 'SUCCESS'
          : result.outcome === 'CANCELLED'
            ? 'CANCELLED'
            : result.outcome === 'NOT_LOGGED_IN'
              ? 'NOT_LOGGED_IN'
              : 'FAILED';
      lock.broadcast({
        type: 'SYNC_FINISHED',
        ownerId,
        outcome: broadcastOutcome,
        errorCode: 'errorCode' in result ? result.errorCode : undefined,
        message: 'message' in result ? result.message : undefined,
      });
      return result;
    },
  );
}

export async function executeDataSync(
  options: ExecuteDataSyncOptions,
): Promise<DataSyncOutcome> {
  const {
    trigger,
    bridge,
    api = portalSyncApi,
    oneHotelApi = oneHotelSyncApi,
    signal,
    todayIso = todayHotelIso(),
    skipPingCheck = false,
    pageSize = PORTAL_SYNC_FETCH_PAGE_SIZE,
    maxBatchSize = PORTAL_SYNC_MAX_BATCH_SIZE,
    oneHotelMaxBatchSize = ONEHOTEL_SYNC_MAX_BATCH_SIZE,
    lock = createBrowserPortalSyncLock(),
    ownerId = `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    storage,
    onProgress,
  } = options;

  return withSyncLock<DataSyncOutcome>(
    { trigger, lock, ownerId, onProgress },
    () => ({ outcome: 'LOCKED' }),
    async (emitProgress) => {
      if (signal?.aborted) {
        return { outcome: 'CANCELLED', kbtt: null, oneHotel: null };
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

      let probedExtensionVersion: string | null = null;
      let kbttOutcome: PortalSyncOutcome;

      if (!skipPingCheck) {
        try {
          const probe = await bridge.probe(signal);
          probedExtensionVersion = probe.version;
          if (!probe.installed) {
            return { outcome: 'NO_EXTENSION' };
          }
          if (!probe.loggedIn) {
            kbttOutcome = {
              outcome: 'NOT_LOGGED_IN',
              errorCode: probe.errorCode ?? 'NOT_LOGGED_IN',
              message: probe.errorMessage ?? 'Chưa đăng nhập cổng khai báo lưu trú.',
              extensionVersion: probe.version,
            };
          } else {
            kbttOutcome = await runKbttPhase({
              trigger,
              bridge,
              api,
              signal,
              todayIso,
              pageSize,
              maxBatchSize,
              extensionVersion: probedExtensionVersion,
              percentOffset: 0,
              percentSpan: 60,
              emitProgress,
            });
          }
        } catch (err) {
          const { code, message } = extractSyncErrorDetails(err);
          const isAborted = Boolean(signal?.aborted) || code === 'ABORTED';
          if (isAborted) {
            lock.broadcast({ type: 'SYNC_FINISHED', ownerId, outcome: 'CANCELLED' });
            return {
              outcome: 'CANCELLED',
              kbtt: { outcome: 'CANCELLED', errorCode: 'ABORTED', message: 'Cancelled by user' },
              oneHotel: null,
            };
          }
          kbttOutcome = { outcome: 'FAILED', errorCode: code, message };
        }
      } else {
        kbttOutcome = await runKbttPhase({
          trigger,
          bridge,
          api,
          signal,
          todayIso,
          pageSize,
          maxBatchSize,
          extensionVersion: probedExtensionVersion,
          percentOffset: 0,
          percentSpan: 60,
          emitProgress,
        });
      }

      if (kbttOutcome.outcome === 'CANCELLED' || signal?.aborted) {
        lock.broadcast({ type: 'SYNC_FINISHED', ownerId, outcome: 'CANCELLED' });
        return { outcome: 'CANCELLED', kbtt: kbttOutcome, oneHotel: null };
      }

      // Phase 2: One Hotel always runs after KBTT finishes (whether KBTT succeeded or failed)
      const oneHotelOutcome = await runOneHotelPhase({
        trigger,
        bridge,
        oneHotelApi,
        signal,
        maxBatchSize: oneHotelMaxBatchSize,
        storage,
        percentOffset: 62,
        percentSpan: 38,
        emitProgress,
      });

      if (oneHotelOutcome.outcome === 'CANCELLED') {
        lock.broadcast({ type: 'SYNC_FINISHED', ownerId, outcome: 'CANCELLED' });
        return { outcome: 'CANCELLED', kbtt: kbttOutcome, oneHotel: oneHotelOutcome };
      }

      const kbttTag =
        kbttOutcome.outcome === 'SUCCESS'
          ? 'SUCCESS'
          : kbttOutcome.outcome === 'NOT_LOGGED_IN'
            ? 'NOT_LOGGED_IN'
            : 'FAILED';
      const ohTag =
        oneHotelOutcome.outcome === 'SUCCESS'
          ? 'SUCCESS'
          : oneHotelOutcome.outcome === 'NOT_LOGGED_IN'
            ? 'NOT_LOGGED_IN'
            : 'FAILED';

      const aggregateOutcome =
        kbttTag === 'SUCCESS' && ohTag === 'SUCCESS'
          ? 'SUCCESS'
          : kbttTag === 'FAILED' || ohTag === 'FAILED'
            ? 'FAILED'
            : 'NOT_LOGGED_IN';

      const aggregateMessage =
        kbttTag !== 'SUCCESS' && 'message' in kbttOutcome
          ? kbttOutcome.message
          : ohTag !== 'SUCCESS' && 'message' in oneHotelOutcome
            ? oneHotelOutcome.message
            : undefined;
      const aggregateCode =
        kbttTag !== 'SUCCESS' && 'errorCode' in kbttOutcome
          ? kbttOutcome.errorCode
          : ohTag !== 'SUCCESS' && 'errorCode' in oneHotelOutcome
            ? oneHotelOutcome.errorCode
            : undefined;

      lock.broadcast({
        type: 'SYNC_FINISHED',
        ownerId,
        outcome: aggregateOutcome,
        errorCode: aggregateCode,
        message: aggregateMessage,
        kbttOutcome: kbttTag,
        kbttErrorCode: 'errorCode' in kbttOutcome ? kbttOutcome.errorCode : undefined,
        kbttMessage: 'message' in kbttOutcome ? kbttOutcome.message : undefined,
        ohOutcome: ohTag,
        ohErrorCode: 'errorCode' in oneHotelOutcome ? oneHotelOutcome.errorCode : undefined,
        ohMessage: 'message' in oneHotelOutcome ? oneHotelOutcome.message : undefined,
      });

      return {
        outcome: 'COMPLETED',
        extensionVersion: probedExtensionVersion,
        kbtt: kbttOutcome,
        oneHotel: oneHotelOutcome,
      };
    },
  );
}

export type ExtensionCheckStatus = 'checking' | 'installed' | 'not_installed';

export interface PortalSyncControllerSnapshot {
  extensionStatus: ExtensionCheckStatus;
  extensionVersion: string | null;
  portalLoggedIn: boolean;
  ohLoggedIn: boolean;
  isSyncing: boolean;
  syncingInOtherTab: boolean;
  progress: PortalSyncProgress | null;
  lastError: PortalSyncErrorInfo | null;
  kbttError: PortalSyncErrorInfo | null;
  ohError: PortalSyncErrorInfo | null;
  lastOutcome: PortalSyncOutcome | null;
  lastOhOutcome: OneHotelSyncOutcome | null;
  lastOhSkipReasons: OneHotelSkipReasonsSummary | null;
  nextAutoSyncAt: string | null;
}

export interface PortalSyncNotifyEvent {
  trigger: 'AUTO' | 'MANUAL';
  outcome: 'SUCCESS' | 'FAILED' | 'NOT_LOGGED_IN' | 'NO_EXTENSION' | 'LOCKED' | 'CANCELLED';
  errorCode?: string;
  message?: string;
  stats?: PortalSyncRunSummary;
  ohStats?: OneHotelSyncRunSummary;
  kbttOutcome?: PortalSyncOutcome;
  ohOutcome?: OneHotelSyncOutcome;
}

export interface PortalSyncControllerOptions {
  bridge: KbttBridge;
  api?: PortalSyncApiClient;
  oneHotelApi?: OneHotelSyncApiClient;
  lock?: PortalSyncLockAdapter;
  createChannel?: () => BroadcastChannelLike | null;
  onSuccessInvalidate?: () => void;
  onNotifyToast?: (event: PortalSyncNotifyEvent) => void;
  now?: () => number;
  autoRunEnabled?: boolean;
}

export class PortalSyncController {
  private readonly bridge: KbttBridge;
  private readonly api: PortalSyncApiClient;
  private readonly oneHotelApi: OneHotelSyncApiClient;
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
    ohLoggedIn: false,
    isSyncing: false,
    syncingInOtherTab: false,
    progress: null,
    lastError: null,
    kbttError: null,
    ohError: null,
    lastOutcome: null,
    lastOhOutcome: null,
    lastOhSkipReasons: loadLastOneHotelSkipReasons(),
    nextAutoSyncAt: null,
  };

  constructor(options: PortalSyncControllerOptions) {
    this.bridge = options.bridge;
    this.api = options.api ?? portalSyncApi;
    this.oneHotelApi = options.oneHotelApi ?? oneHotelSyncApi;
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
      const nowIso = new Date(this.now()).toISOString();
      const nextKbttError =
        msg.kbttOutcome === 'FAILED' || msg.kbttOutcome === 'NOT_LOGGED_IN'
          ? {
              code: msg.kbttErrorCode ?? msg.kbttOutcome,
              message: msg.kbttMessage ?? msg.kbttOutcome,
              at: nowIso,
            }
          : msg.kbttOutcome === 'SUCCESS'
            ? null
            : msg.outcome === 'FAILED' || msg.outcome === 'NOT_LOGGED_IN'
              ? {
                  code: msg.errorCode ?? msg.outcome,
                  message: msg.message ?? msg.outcome,
                  at: nowIso,
                }
              : msg.outcome === 'SUCCESS'
                ? null
                : this.snapshot.kbttError;

      const nextOhError =
        msg.ohOutcome === 'FAILED' || msg.ohOutcome === 'NOT_LOGGED_IN'
          ? {
              code: msg.ohErrorCode ?? msg.ohOutcome,
              message: msg.ohMessage ?? msg.ohOutcome,
              at: nowIso,
            }
          : msg.ohOutcome === 'SUCCESS'
            ? null
            : this.snapshot.ohError;

      const nextLastError = nextKbttError ?? nextOhError;
      this.updateSnapshot({
        syncingInOtherTab: false,
        progress: null,
        kbttError: nextKbttError,
        ohError: nextOhError,
        lastError: nextLastError,
        lastOhSkipReasons: loadLastOneHotelSkipReasons() ?? this.snapshot.lastOhSkipReasons,
      });
      if (
        msg.outcome === 'SUCCESS' ||
        msg.kbttOutcome === 'SUCCESS' ||
        msg.ohOutcome === 'SUCCESS'
      ) {
        this.onSuccessInvalidate?.();
      }
    }
  }

  async recheckConnection(): Promise<boolean> {
    this.updateSnapshot({
      extensionStatus:
        this.snapshot.extensionStatus === 'installed' ? 'installed' : 'checking',
    });
    const [kbttProbe, ohProbe] = await Promise.all([
      this.bridge.probe(),
      this.bridge.ohProbe(),
    ]);
    const nextKbttError =
      kbttProbe.installed && kbttProbe.loggedIn && this.snapshot.kbttError?.code === 'NOT_LOGGED_IN'
        ? null
        : this.snapshot.kbttError;
    const nextOhError =
      ohProbe.installed && ohProbe.loggedIn && this.snapshot.ohError?.code === 'NOT_LOGGED_IN'
        ? null
        : this.snapshot.ohError;
    const installed = kbttProbe.installed || ohProbe.installed;

    this.updateSnapshot({
      extensionStatus: installed ? 'installed' : 'not_installed',
      extensionVersion: kbttProbe.version,
      portalLoggedIn: kbttProbe.loggedIn,
      ohLoggedIn: ohProbe.loggedIn,
      kbttError: nextKbttError,
      ohError: nextOhError,
      lastError: nextKbttError ?? nextOhError,
    });
    return installed && kbttProbe.loggedIn && ohProbe.loggedIn;
  }

  async openPortalLogin(): Promise<boolean> {
    try {
      await this.bridge.openLogin();
      return true;
    } catch (err) {
      const { code, message } = extractSyncErrorDetails(err);
      const nextErr = { code, message, at: new Date(this.now()).toISOString() };
      this.updateSnapshot({
        kbttError: nextErr,
        lastError: nextErr,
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

  async openOneHotelLogin(): Promise<boolean> {
    try {
      await this.bridge.ohOpenLogin();
      return true;
    } catch (err) {
      const { code, message } = extractSyncErrorDetails(err);
      const nextErr = { code, message, at: new Date(this.now()).toISOString() };
      this.updateSnapshot({
        ohError: nextErr,
        lastError: this.snapshot.kbttError ?? nextErr,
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

  async runSync(trigger: 'AUTO' | 'MANUAL'): Promise<DataSyncOutcome> {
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
      ...(trigger === 'MANUAL' ? { lastError: null, kbttError: null, ohError: null } : {}),
    });

    try {
      const result = await executeDataSync({
        trigger,
        bridge: this.bridge,
        api: this.api,
        oneHotelApi: this.oneHotelApi,
        signal: controller.signal,
        lock: this.lock,
        ownerId: this.ownerId,
        onProgress: (progress) => {
          this.updateSnapshot({ progress });
        },
      });

      const intervalMs = (this.activeIntervalMinutes ?? 60) * 60_000;

      if (result.outcome === 'NO_EXTENSION') {
        this.updateSnapshot({
          extensionStatus: 'not_installed',
          extensionVersion: null,
          portalLoggedIn: false,
          ohLoggedIn: false,
          lastOutcome: { outcome: 'NO_EXTENSION' },
        });
        if (trigger === 'MANUAL') {
          this.onNotifyToast?.({ trigger, outcome: 'NO_EXTENSION' });
        }
        return result;
      }

      if (result.outcome === 'CANCELLED') {
        this.updateSnapshot({
          lastOutcome:
            result.kbtt ?? { outcome: 'CANCELLED', errorCode: 'ABORTED', message: 'Cancelled' },
          ...(result.oneHotel ? { lastOhOutcome: result.oneHotel } : {}),
        });
        if (trigger === 'MANUAL') {
          this.onNotifyToast?.({ trigger, outcome: 'CANCELLED' });
        }
        return result;
      }

      if (result.outcome === 'COMPLETED') {
        const nextAutoSyncAt = new Date(this.now() + intervalMs).toISOString();
        const nowIso = new Date(this.now()).toISOString();
        const { kbtt, oneHotel } = result;

        const nextKbttError: PortalSyncErrorInfo | null =
          kbtt.outcome === 'NOT_LOGGED_IN' || kbtt.outcome === 'FAILED'
            ? { code: kbtt.errorCode, message: kbtt.message, at: nowIso }
            : null;
        const nextOhError: PortalSyncErrorInfo | null =
          oneHotel.outcome === 'NOT_LOGGED_IN' || oneHotel.outcome === 'FAILED'
            ? { code: oneHotel.errorCode, message: oneHotel.message, at: nowIso }
            : null;
        const nextLastError = nextKbttError ?? nextOhError;

        const nextPortalLoggedIn =
          kbtt.outcome === 'SUCCESS'
            ? true
            : kbtt.outcome === 'NOT_LOGGED_IN'
              ? false
              : this.snapshot.portalLoggedIn;
        const nextOhLoggedIn =
          oneHotel.outcome === 'SUCCESS'
            ? true
            : oneHotel.outcome === 'NOT_LOGGED_IN'
              ? false
              : this.snapshot.ohLoggedIn;

        const nextSkipReasons =
          oneHotel.outcome === 'SUCCESS'
            ? { runId: oneHotel.run.id, counts: oneHotel.skipReasons }
            : (loadLastOneHotelSkipReasons() ?? this.snapshot.lastOhSkipReasons);

        this.updateSnapshot({
          extensionStatus: 'installed',
          extensionVersion: result.extensionVersion ?? this.snapshot.extensionVersion,
          portalLoggedIn: nextPortalLoggedIn,
          ohLoggedIn: nextOhLoggedIn,
          kbttError: nextKbttError,
          ohError: nextOhError,
          lastError: nextLastError,
          lastOutcome: kbtt,
          lastOhOutcome: oneHotel,
          lastOhSkipReasons: nextSkipReasons,
          nextAutoSyncAt,
        });

        this.onSuccessInvalidate?.();

        if (kbtt.outcome === 'SUCCESS' && oneHotel.outcome === 'SUCCESS') {
          if (trigger === 'MANUAL') {
            this.onNotifyToast?.({
              trigger,
              outcome: 'SUCCESS',
              stats: kbtt.stats,
              ohStats: oneHotel.stats,
              kbttOutcome: kbtt,
              ohOutcome: oneHotel,
            });
          }
        } else if (
          kbtt.outcome === 'FAILED' ||
          oneHotel.outcome === 'FAILED'
        ) {
          const primaryFail =
            kbtt.outcome === 'FAILED' ? kbtt : (oneHotel as Extract<OneHotelSyncOutcome, { outcome: 'FAILED' }>);
          this.onNotifyToast?.({
            trigger,
            outcome: 'FAILED',
            errorCode: primaryFail.errorCode,
            message: primaryFail.message,
            stats: kbtt.outcome === 'SUCCESS' ? kbtt.stats : undefined,
            ohStats: oneHotel.outcome === 'SUCCESS' ? oneHotel.stats : undefined,
            kbttOutcome: kbtt,
            ohOutcome: oneHotel,
          });
        } else {
          // At least one is NOT_LOGGED_IN (and none hard-failed)
          const loginErr =
            kbtt.outcome === 'NOT_LOGGED_IN'
              ? kbtt
              : (oneHotel as Extract<OneHotelSyncOutcome, { outcome: 'NOT_LOGGED_IN' }>);
          this.onNotifyToast?.({
            trigger,
            outcome: 'NOT_LOGGED_IN',
            errorCode: loginErr.errorCode,
            message: loginErr.message,
            stats: kbtt.outcome === 'SUCCESS' ? kbtt.stats : undefined,
            ohStats: oneHotel.outcome === 'SUCCESS' ? oneHotel.stats : undefined,
            kbttOutcome: kbtt,
            ohOutcome: oneHotel,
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

  configureAutoSchedule(
    status: PortalSyncStatus,
    ohStatus?: OneHotelSyncStatus | null,
  ): void {
    if (this.disposed) return;

    const intervalMinutes = Math.max(
      1,
      status.intervalMinutes || ohStatus?.intervalMinutes || 60,
    );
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
        nextAutoSyncAt: computeCombinedNextAutoSyncAt(status, ohStatus, nowMs),
      });
      if (isCombinedAutoSyncDue(status, ohStatus, nowMs)) {
        void this.runSync('AUTO');
      } else {
        void this.recheckConnection();
      }
    } else if (!this.snapshot.nextAutoSyncAt) {
      this.updateSnapshot({
        nextAutoSyncAt: computeCombinedNextAutoSyncAt(status, ohStatus, this.now()),
      });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.stop();
    this.listeners.clear();
  }
}
