import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  OneHotelBooking,
  OneHotelSyncRun,
  OneHotelSyncStatus,
  PortalSyncRun,
  PortalSyncStatus,
} from '@tpn/contracts';
import type {
  KbttBridge,
  KbttFetchParams,
  OneHotelFetchParams,
} from '@/lib/kbtt-bridge';
import { KbttBridgeError } from '@/lib/kbtt-bridge';
import {
  type BroadcastChannelLike,
  ONEHOTEL_SKIP_REASONS_STORAGE_KEY,
  type OneHotelSyncApiClient,
  PORTAL_SYNC_LOCK_KEY,
  PortalSyncController,
  type PortalSyncProgress,
  type StorageLike,
  addYearsIso,
  chunkArray,
  createBrowserPortalSyncLock,
  executeDataSync,
  executePortalSync,
  isAutoSyncDue,
  isCombinedAutoSyncDue,
  loadLastOneHotelSkipReasons,
  resetInMemorySyncLockForTests,
  resetOneHotelSkipReasonsForTests,
  sanitizePortalRow,
  splitDateRangeByMonth,
} from '@/lib/portal-sync-engine';

const RUN_UUID = '00000000-0901-4000-8000-000000000001';
const OH_RUN_UUID = '00000000-0921-4000-8000-000000000001';

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value);
    },
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

function makeRun(overrides: Partial<PortalSyncRun> = {}): PortalSyncRun {
  return {
    id: RUN_UUID,
    trigger: 'MANUAL',
    status: 'RUNNING',
    startedAt: '2026-12-17T08:00:00+07:00',
    finishedAt: null,
    startedByName: 'Minh',
    received: 0,
    created: 0,
    updated: 0,
    staysCreated: 0,
    skipped: 0,
    error: null,
    ...overrides,
  };
}

function makeStatus(overrides: Partial<PortalSyncStatus> = {}): PortalSyncStatus {
  return {
    lastRun: null,
    lastSuccessAt: null,
    fetchFrom: '2026-11-15',
    intervalMinutes: 60,
    counts: { VN: 0, FOREIGN: 0 },
    ...overrides,
  };
}

function makeOhRun(overrides: Partial<OneHotelSyncRun> = {}): OneHotelSyncRun {
  return {
    id: OH_RUN_UUID,
    trigger: 'MANUAL',
    status: 'RUNNING',
    syncFrom: '2026-12-17',
    startedAt: '2026-12-17T08:02:00+07:00',
    finishedAt: null,
    startedByName: 'Minh',
    received: 0,
    created: 0,
    updated: 0,
    cancelled: 0,
    skipped: 0,
    error: null,
    ...overrides,
  };
}

function makeOhStatus(overrides: Partial<OneHotelSyncStatus> = {}): OneHotelSyncStatus {
  return {
    lastRun: null,
    lastSuccessAt: null,
    syncFrom: '2026-12-17',
    intervalMinutes: 60,
    activeImported: 0,
    ...overrides,
  };
}

function makeOhBooking(index: number, overrides: Partial<OneHotelBooking> = {}): OneHotelBooking {
  return {
    reservationId: `oh-${index}`,
    code: `W09${String(index).padStart(4, '0')}`,
    groupCode: null,
    createdDate: '2026-12-17',
    createdBy: 'Minh',
    company: null,
    guestName: `Khách OH ${index}`,
    bookerName: null,
    arrivalDate: '2026-12-20',
    departureDate: '2026-12-22',
    roomCount: 1,
    nights: 2,
    rate: 1_090_000,
    amount: 2_180_000,
    status: 'Đã xếp phòng',
    hasDeposit: false,
    currency: 'VND',
    roomClassName: 'TWJUI',
    note: null,
    assignments: [
      {
        cellId: `cell-${index}`,
        roomNumber: '201',
        from: '2026-12-20',
        nights: 2,
        statusClass: 'bg-green',
        resStatus: 'Đã xếp phòng',
      },
    ],
    ...overrides,
  };
}

function makeMockBridge(
  fetchImpl: (params: KbttFetchParams) => Promise<{ content: Array<Record<string, unknown>>; totalElements: number }>,
  probeResult = { installed: true, version: '1.0.0', loggedIn: true },
  options?: {
    ohLoggedIn?: boolean;
    ohFetchImpl?: (params: OneHotelFetchParams) => Promise<{ bookings: OneHotelBooking[] }>;
  },
): KbttBridge {
  const ohLoggedIn = options?.ohLoggedIn ?? probeResult.loggedIn;
  return {
    ensureListening: vi.fn(),
    destroy: vi.fn(),
    getReadyVersion: () => probeResult.version,
    isDetected: () => probeResult.installed,
    subscribeReady: () => () => {},
    ping: vi.fn(async () => ({
      version: probeResult.version ?? '1.0.0',
      loggedIn: probeResult.loggedIn,
    })),
    fetch: vi.fn(fetchImpl),
    openLogin: vi.fn(async () => {}),
    probe: vi.fn(async () => probeResult),
    ohPing: vi.fn(async () => ({ loggedIn: ohLoggedIn })),
    ohFetch: vi.fn(
      options?.ohFetchImpl ?? (async () => ({ bookings: [] })),
    ),
    ohOpenLogin: vi.fn(async () => {}),
    ohProbe: vi.fn(async () => ({
      installed: probeResult.installed,
      loggedIn: probeResult.installed ? ohLoggedIn : false,
    })),
  };
}

describe('portal-sync-engine helpers', () => {
  it('splits date ranges cleanly month by month across year boundaries and leap years', () => {
    expect(splitDateRangeByMonth('2025-11-15', '2026-02-03')).toEqual([
      { month: '2025-11', dateFrom: '2025-11-15', dateTo: '2025-11-30' },
      { month: '2025-12', dateFrom: '2025-12-01', dateTo: '2025-12-31' },
      { month: '2026-01', dateFrom: '2026-01-01', dateTo: '2026-01-31' },
      { month: '2026-02', dateFrom: '2026-02-01', dateTo: '2026-02-03' },
    ]);

    expect(splitDateRangeByMonth('2024-02-10', '2024-03-02')).toEqual([
      { month: '2024-02', dateFrom: '2024-02-10', dateTo: '2024-02-29' },
      { month: '2024-03', dateFrom: '2024-03-01', dateTo: '2024-03-02' },
    ]);

    expect(splitDateRangeByMonth('2026-12-17', '2026-12-17')).toEqual([
      { month: '2026-12', dateFrom: '2026-12-17', dateTo: '2026-12-17' },
    ]);

    expect(splitDateRangeByMonth('2026-12-18', '2026-12-17')).toEqual([]);
  });

  it('chunks arrays into <= 1000 rows and strips sensitive image/xml fields', () => {
    const items = Array.from({ length: 2500 }, (_, i) => i);
    const chunks = chunkArray(items, 1000);
    expect(chunks.map((c) => c.length)).toEqual([1000, 1000, 500]);

    const cleaned = sanitizePortalRow('VN', {
      id: 12345,
      hoTen: 'Nguyen Van A',
      soPhong: '201',
      anhCCTruoc: 'base64-front',
      anhCCSauFull: 'base64-back',
      imageMRZ: 'mrz',
      noiDungXml: '<xml/>',
    });
    expect(cleaned.id).toBe('12345');
    expect(cleaned).not.toHaveProperty('anhCCTruoc');
    expect(cleaned).not.toHaveProperty('anhCCSauFull');
    expect(cleaned).not.toHaveProperty('imageMRZ');
    expect(cleaned).not.toHaveProperty('noiDungXml');
  });

  it('evaluates auto-sync due threshold based on last run and intervalMinutes', () => {
    const now = Date.parse('2026-12-17T10:00:00+07:00');
    expect(isAutoSyncDue(makeStatus({ lastRun: null }), now)).toBe(true);

    expect(
      isAutoSyncDue(
        makeStatus({
          lastRun: makeRun({
            status: 'SUCCESS',
            finishedAt: '2026-12-17T09:15:00+07:00',
          }),
        }),
        now,
      ),
    ).toBe(false);

    expect(
      isAutoSyncDue(
        makeStatus({
          lastRun: makeRun({
            status: 'SUCCESS',
            finishedAt: '2026-12-17T08:59:00+07:00',
          }),
        }),
        now,
      ),
    ).toBe(true);
  });
});

describe('executePortalSync', () => {
  beforeEach(() => {
    resetInMemorySyncLockForTests();
  });

  it('splits months, pages at 500, batches <= 1000, and finishes SUCCESS', async () => {
    const fetchCalls: KbttFetchParams[] = [];
    const batchCalls: Array<{ kind: string; count: number }> = [];
    const finishCalls: Array<{ status: string; error?: string }> = [];
    const progressLog: PortalSyncProgress[] = [];

    const makeRows = (prefix: string, count: number) =>
      Array.from({ length: count }, (_, idx) => ({
        id: `${prefix}-${idx + 1}`,
        hoTen: `Khách ${prefix} ${idx + 1}`,
        soPhong: '201',
      }));

    const bridge = makeMockBridge(async (params) => {
      fetchCalls.push(params);
      if (params.kind === 'VN' && params.endpoint === 'history' && params.dateFrom === '2026-11-15') {
        if (params.page === 0) {
          return { content: makeRows('vn-nov-p0', 500), totalElements: 510 };
        }
        return { content: makeRows('vn-nov-p1', 10), totalElements: 510 };
      }
      if (params.kind === 'FOREIGN' && params.endpoint === 'current') {
        return { content: makeRows('nn-cur', 3), totalElements: 3 };
      }
      return { content: [], totalElements: 0 };
    });

    const api = {
      getStatus: vi.fn(async () => makeStatus({ fetchFrom: '2026-11-15' })),
      startRun: vi.fn(async () => makeRun()),
      submitBatch: vi.fn(async (_runId, input) => {
        batchCalls.push({ kind: input.kind, count: input.rows.length });
        return {
          received: input.rows.length,
          created: input.rows.length,
          updated: 0,
          staysCreated: 1,
          skipped: [],
        };
      }),
      finishRun: vi.fn(async (_runId, input) => {
        finishCalls.push(input);
        return makeRun({ status: input.status, error: input.error ?? null, received: 513, created: 513 });
      }),
    };

    const result = await executePortalSync({
      trigger: 'MANUAL',
      bridge,
      api,
      todayIso: '2026-12-17',
      lock: createBrowserPortalSyncLock({ storage: createMemoryStorage() }),
      onProgress: (p) => progressLog.push(p),
    });

    expect(result.outcome).toBe('SUCCESS');
    // For each kind (VN, FOREIGN): 2 history months (Nov, Dec) + 1 current.
    // VN Nov had 2 pages (500 + 10), VN Dec 1 page, VN current 1 page, FOREIGN Nov 1, FOREIGN Dec 1, FOREIGN current 1 => 7 fetches
    expect(fetchCalls).toHaveLength(7);
    expect(fetchCalls[0]).toMatchObject({
      kind: 'VN',
      endpoint: 'history',
      dateFrom: '2026-11-15',
      dateTo: '2026-11-30',
      page: 0,
      size: 500,
    });
    expect(fetchCalls[1]).toMatchObject({
      kind: 'VN',
      endpoint: 'history',
      dateFrom: '2026-11-15',
      dateTo: '2026-11-30',
      page: 1,
      size: 500,
    });
    expect(fetchCalls[2]).toMatchObject({
      kind: 'VN',
      endpoint: 'history',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-17',
      page: 0,
      size: 500,
    });
    expect(fetchCalls[3]).toMatchObject({ kind: 'VN', endpoint: 'current', page: 0, size: 500 });
    expect(batchCalls).toEqual([
      { kind: 'VN', count: 500 },
      { kind: 'VN', count: 10 },
      { kind: 'FOREIGN', count: 3 },
    ]);
    expect(finishCalls).toEqual([{ status: 'SUCCESS' }]);
    expect(progressLog.some((p) => p.phase === 'HISTORY' && p.month === '2026-11')).toBe(true);
    expect(progressLog.some((p) => p.phase === 'CURRENT' && p.kind === 'FOREIGN')).toBe(true);
  });

  it('chunks oversized page (>1000 rows) into <=1000 batches', async () => {
    const batchSizes: number[] = [];
    const bridge = makeMockBridge(async (params) => {
      if (params.kind === 'VN' && params.endpoint === 'current' && params.page === 0) {
        const rows = Array.from({ length: 1200 }, (_, i) => ({
          id: `big-${i + 1}`,
          hoTen: `Guest ${i + 1}`,
        }));
        return { content: rows, totalElements: 1200 };
      }
      return { content: [], totalElements: 0 };
    });

    const api = {
      getStatus: vi.fn(async () => makeStatus({ fetchFrom: '2026-12-15' })),
      startRun: vi.fn(async () => makeRun()),
      submitBatch: vi.fn(async (_runId, input) => {
        batchSizes.push(input.rows.length);
        return {
          received: input.rows.length,
          created: input.rows.length,
          updated: 0,
          staysCreated: 0,
          skipped: [],
        };
      }),
      finishRun: vi.fn(async (_runId, input) => makeRun({ status: input.status })),
    };

    const res = await executePortalSync({
      trigger: 'MANUAL',
      bridge,
      api,
      todayIso: '2026-12-17',
      lock: createBrowserPortalSyncLock({ storage: createMemoryStorage() }),
    });

    expect(res.outcome).toBe('SUCCESS');
    expect(batchSizes).toEqual([1000, 200]);
  });

  it('calls finish FAILED with error message when bridge or batch fails', async () => {
    const finishCalls: Array<{ status: string; error?: string }> = [];
    const bridge = makeMockBridge(async (params) => {
      if (params.kind === 'FOREIGN') {
        throw new KbttBridgeError('PORTAL_ERROR', 'Portal 502 Bad Gateway');
      }
      return { content: [], totalElements: 0 };
    });

    const api = {
      getStatus: vi.fn(async () => makeStatus({ fetchFrom: '2026-12-16' })),
      startRun: vi.fn(async () => makeRun()),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async (_runId, input) => {
        finishCalls.push(input);
        return makeRun({ status: input.status, error: input.error ?? null });
      }),
    };

    const res = await executePortalSync({
      trigger: 'MANUAL',
      bridge,
      api,
      todayIso: '2026-12-17',
      lock: createBrowserPortalSyncLock({ storage: createMemoryStorage() }),
    });

    expect(res).toEqual({
      outcome: 'FAILED',
      errorCode: 'PORTAL_ERROR',
      message: 'Portal 502 Bad Gateway',
    });
    expect(finishCalls).toEqual([{ status: 'FAILED', error: 'Portal 502 Bad Gateway' }]);
  });

  it('prevents concurrent runs via in-memory lock and cross-tab localStorage lock', async () => {
    const storage = createMemoryStorage();
    const lockA = createBrowserPortalSyncLock({ storage, now: () => 1_000_000 });
    const lockB = createBrowserPortalSyncLock({ storage, now: () => 1_000_100 });

    expect(lockA.acquire('tab-A', 'MANUAL')).toBe(true);
    expect(lockB.acquire('tab-B', 'AUTO')).toBe(false);

    // Calling executePortalSync while tab-A holds storage lock returns LOCKED
    const bridge = makeMockBridge(async () => ({ content: [], totalElements: 0 }));
    const api = {
      getStatus: vi.fn(async () => makeStatus()),
      startRun: vi.fn(async () => makeRun()),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async () => makeRun({ status: 'SUCCESS' })),
    };

    const lockedResult = await executePortalSync({
      trigger: 'AUTO',
      bridge,
      api,
      lock: lockB,
      ownerId: 'tab-B',
    });
    expect(lockedResult).toEqual({ outcome: 'LOCKED' });
    expect(api.startRun).not.toHaveBeenCalled();

    lockA.release('tab-A');
    expect(storage.getItem(PORTAL_SYNC_LOCK_KEY)).toBeNull();
  });
});

describe('PortalSyncController auto-sync & interval', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetInMemorySyncLockForTests();
    resetOneHotelSkipReasonsForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs AUTO once on open when lastRun > 60 min ago, stays silent on success, and repeats on intervalMinutes', async () => {
    vi.setSystemTime(new Date('2026-12-17T10:00:00+07:00'));

    const status = makeStatus({
      fetchFrom: '2026-12-16',
      intervalMinutes: 60,
      lastRun: makeRun({
        status: 'SUCCESS',
        finishedAt: '2026-12-17T08:00:00+07:00',
      }),
    });
    const ohStatus = makeOhStatus({
      lastRun: makeOhRun({
        status: 'SUCCESS',
        finishedAt: '2026-12-17T08:05:00+07:00',
      }),
    });

    const bridge = makeMockBridge(async () => ({ content: [], totalElements: 0 }));
    const api = {
      getStatus: vi.fn(async () => status),
      startRun: vi.fn(async () => makeRun({ trigger: 'AUTO' })),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async () => makeRun({ trigger: 'AUTO', status: 'SUCCESS' })),
    };
    const oneHotelApi: OneHotelSyncApiClient = {
      getStatus: vi.fn(async () => ohStatus),
      startRun: vi.fn(async () => makeOhRun({ trigger: 'AUTO' })),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async () => makeOhRun({ trigger: 'AUTO', status: 'SUCCESS' })),
    };
    const onSuccessInvalidate = vi.fn();
    const onNotifyToast = vi.fn();

    const ctrl = new PortalSyncController({
      bridge,
      api,
      oneHotelApi,
      lock: createBrowserPortalSyncLock({ storage: createMemoryStorage() }),
      createChannel: () => null,
      onSuccessInvalidate,
      onNotifyToast,
    });

    ctrl.configureAutoSchedule(status, ohStatus);
    await vi.advanceTimersByTimeAsync(10);

    expect(api.startRun).toHaveBeenCalledTimes(1);
    expect(oneHotelApi.startRun).toHaveBeenCalledTimes(1);
    expect(onSuccessInvalidate).toHaveBeenCalledTimes(1);
    expect(onNotifyToast).not.toHaveBeenCalled();

    // Advance 60 minutes -> triggers second AUTO sync
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(api.startRun).toHaveBeenCalledTimes(2);
    expect(oneHotelApi.startRun).toHaveBeenCalledTimes(2);
    expect(onNotifyToast).not.toHaveBeenCalled();

    ctrl.dispose();
  });

  it('waits until intervalMinutes if both runs < 60 min ago and toasts on NOT_LOGGED_IN', async () => {
    vi.setSystemTime(new Date('2026-12-17T10:00:00+07:00'));

    const status = makeStatus({
      fetchFrom: '2026-12-16',
      intervalMinutes: 60,
      lastRun: makeRun({
        status: 'SUCCESS',
        finishedAt: '2026-12-17T09:30:00+07:00',
      }),
    });
    const ohStatus = makeOhStatus({
      lastRun: makeOhRun({
        status: 'SUCCESS',
        finishedAt: '2026-12-17T09:32:00+07:00',
      }),
    });

    const bridge = makeMockBridge(
      async () => ({ content: [], totalElements: 0 }),
      { installed: true, version: '1.0.0', loggedIn: false },
    );
    const api = {
      getStatus: vi.fn(async () => status),
      startRun: vi.fn(),
      submitBatch: vi.fn(),
      finishRun: vi.fn(),
    };
    const oneHotelApi: OneHotelSyncApiClient = {
      getStatus: vi.fn(async () => ohStatus),
      startRun: vi.fn(async () => makeOhRun({ trigger: 'AUTO' })),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async () => makeOhRun({ trigger: 'AUTO', status: 'FAILED', error: 'NOT_LOGGED_IN' })),
    };
    const onNotifyToast = vi.fn();

    const ctrl = new PortalSyncController({
      bridge,
      api,
      oneHotelApi,
      lock: createBrowserPortalSyncLock({ storage: createMemoryStorage() }),
      createChannel: () => null,
      onNotifyToast,
    });

    ctrl.configureAutoSchedule(status, ohStatus);
    await vi.advanceTimersByTimeAsync(10);

    // Recent run -> did NOT start auto sync yet, only probed connection
    expect(api.startRun).not.toHaveBeenCalled();
    expect(oneHotelApi.startRun).not.toHaveBeenCalled();
    expect(onNotifyToast).not.toHaveBeenCalled();

    // Advance 60 minutes -> interval fires -> hits NOT_LOGGED_IN -> toasts and sets lastError
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(onNotifyToast).toHaveBeenCalledWith(
      expect.objectContaining({
        trigger: 'AUTO',
        outcome: 'NOT_LOGGED_IN',
      }),
    );
    expect(ctrl.getSnapshot().lastError?.code).toBe('NOT_LOGGED_IN');

    ctrl.dispose();
  });

  it('triggers AUTO sync when KBTT is recent but One Hotel has never synced', async () => {
    vi.setSystemTime(new Date('2026-12-17T10:00:00+07:00'));

    const status = makeStatus({
      fetchFrom: '2026-12-16',
      intervalMinutes: 60,
      lastRun: makeRun({
        status: 'SUCCESS',
        finishedAt: '2026-12-17T09:45:00+07:00',
      }),
    });
    const ohStatus = makeOhStatus({ lastRun: null });
    expect(isCombinedAutoSyncDue(status, ohStatus, Date.now())).toBe(true);

    const bridge = makeMockBridge(async () => ({ content: [], totalElements: 0 }));
    const api = {
      getStatus: vi.fn(async () => status),
      startRun: vi.fn(async () => makeRun({ trigger: 'AUTO' })),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async () => makeRun({ trigger: 'AUTO', status: 'SUCCESS' })),
    };
    const oneHotelApi: OneHotelSyncApiClient = {
      getStatus: vi.fn(async () => ohStatus),
      startRun: vi.fn(async () => makeOhRun({ trigger: 'AUTO' })),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async () => makeOhRun({ trigger: 'AUTO', status: 'SUCCESS' })),
    };

    const ctrl = new PortalSyncController({
      bridge,
      api,
      oneHotelApi,
      lock: createBrowserPortalSyncLock({ storage: createMemoryStorage() }),
      createChannel: () => null,
    });

    ctrl.configureAutoSchedule(status, ohStatus);
    await vi.advanceTimersByTimeAsync(10);

    expect(api.startRun).toHaveBeenCalledTimes(1);
    expect(oneHotelApi.startRun).toHaveBeenCalledTimes(1);
    ctrl.dispose();
  });

  it('tracks cross-tab progress and invalidates on BroadcastChannel SYNC_FINISHED', () => {
    let channelRef: BroadcastChannelLike | null = null;
    const onSuccessInvalidate = vi.fn();
    const bridge = makeMockBridge(async () => ({ content: [], totalElements: 0 }));

    const ctrl = new PortalSyncController({
      bridge,
      lock: createBrowserPortalSyncLock({ storage: createMemoryStorage() }),
      createChannel: () => {
        channelRef = {
          postMessage: vi.fn(),
          close: vi.fn(),
          onmessage: null,
        };
        return channelRef;
      },
      onSuccessInvalidate,
    });

    channelRef!.onmessage?.({
      data: {
        type: 'SYNC_STARTED',
        ownerId: 'other-tab',
        trigger: 'MANUAL',
        progress: {
          phase: 'HISTORY',
          kind: 'VN',
          month: '2026-12',
          page: 0,
          rowsDone: 0,
          created: 0,
          updated: 0,
          staysCreated: 0,
          skipped: 0,
          percent: 25,
        },
      },
    } as MessageEvent);

    expect(ctrl.getSnapshot().syncingInOtherTab).toBe(true);
    expect(ctrl.getSnapshot().progress?.month).toBe('2026-12');

    channelRef!.onmessage?.({
      data: {
        type: 'SYNC_FINISHED',
        ownerId: 'other-tab',
        outcome: 'SUCCESS',
      },
    } as MessageEvent);

    expect(ctrl.getSnapshot().syncingInOtherTab).toBe(false);
    expect(onSuccessInvalidate).toHaveBeenCalledTimes(1);

    ctrl.dispose();
  });
});

describe('executeDataSync (KBTT -> One Hotel)', () => {
  beforeEach(() => {
    resetInMemorySyncLockForTests();
    resetOneHotelSkipReasonsForTests();
  });

  it('runs KBTT first then One Hotel (syncFrom + 2 years), batches <= 200, finishes complete:true, and stores PII-free skip reasons', async () => {
    expect(addYearsIso('2026-12-17', 2)).toBe('2028-12-17');
    expect(addYearsIso('2024-02-29', 2)).toBe('2026-02-28');

    const callOrder: string[] = [];
    const batchSizes: number[] = [];
    const finishInputs: Array<{ status: string; complete?: boolean; error?: string }> = [];
    const progressPhases: string[] = [];
    const storage = createMemoryStorage();

    const bookings = Array.from({ length: 450 }, (_, idx) => makeOhBooking(idx + 1));

    const bridge = makeMockBridge(
      async () => ({ content: [], totalElements: 0 }),
      { installed: true, version: '1.1.0', loggedIn: true },
      {
        ohLoggedIn: true,
        ohFetchImpl: async (params) => {
          callOrder.push(`ohFetch:${params.dateFrom}->${params.dateTo}`);
          return { bookings };
        },
      },
    );

    const api = {
      getStatus: vi.fn(async () => {
        callOrder.push('kbtt:status');
        return makeStatus({ fetchFrom: '2026-12-17' });
      }),
      startRun: vi.fn(async () => {
        callOrder.push('kbtt:start');
        return makeRun();
      }),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async (_runId, input) => {
        callOrder.push(`kbtt:finish:${input.status}`);
        return makeRun({ status: input.status });
      }),
    };

    const oneHotelApi: OneHotelSyncApiClient = {
      getStatus: vi.fn(async () => {
        callOrder.push('oh:status');
        return makeOhStatus({ syncFrom: '2026-12-17' });
      }),
      startRun: vi.fn(async (input) => {
        callOrder.push(`oh:start:${input.syncFrom}`);
        return makeOhRun({ syncFrom: input.syncFrom });
      }),
      submitBatch: vi.fn<OneHotelSyncApiClient['submitBatch']>(async (_runId, input) => {
        batchSizes.push(input.bookings.length);
        callOrder.push(`oh:batch:${input.bookings.length}`);
        if (batchSizes.length === 1) {
          return {
            received: input.bookings.length,
            created: input.bookings.length - 2,
            updated: 0,
            skipped: [
              { code: 'W090001', roomNumber: '201', reason: 'KBTT_CONFLICT' },
              { code: 'W090002', roomNumber: null, reason: 'NO_ASSIGNMENT' },
            ],
          };
        }
        if (batchSizes.length === 2) {
          return {
            received: input.bookings.length,
            created: input.bookings.length - 1,
            updated: 0,
            skipped: [{ code: 'W090201', roomNumber: '202', reason: 'KBTT_CONFLICT' }],
          };
        }
        return {
          received: input.bookings.length,
          created: input.bookings.length,
          updated: 0,
          skipped: [],
        };
      }),
      finishRun: vi.fn(async (_runId, input) => {
        finishInputs.push(input);
        callOrder.push(`oh:finish:${input.status}:${String(input.complete)}`);
        return makeOhRun({
          status: input.status,
          received: 450,
          created: 447,
          updated: 0,
          cancelled: 1,
          skipped: 3,
        });
      }),
    };

    const result = await executeDataSync({
      trigger: 'MANUAL',
      bridge,
      api,
      oneHotelApi,
      todayIso: '2026-12-17',
      lock: createBrowserPortalSyncLock({ storage }),
      storage,
      onProgress: (p) => progressPhases.push(p.phase),
    });

    expect(result.outcome).toBe('COMPLETED');
    if (result.outcome !== 'COMPLETED') throw new Error('Expected COMPLETED');
    expect(result.kbtt.outcome).toBe('SUCCESS');
    expect(result.oneHotel.outcome).toBe('SUCCESS');
    if (result.oneHotel.outcome !== 'SUCCESS') throw new Error('Expected OH SUCCESS');

    expect(batchSizes).toEqual([200, 200, 50]);
    expect(finishInputs).toEqual([{ status: 'SUCCESS', complete: true }]);
    expect(result.oneHotel.stats).toEqual({
      received: 450,
      created: 447,
      updated: 0,
      cancelled: 1,
      skipped: 3,
    });
    expect(result.oneHotel.skipReasons).toEqual({
      KBTT_CONFLICT: 2,
      NO_ASSIGNMENT: 1,
    });

    // Verify KBTT completes before OH starts
    const kbttFinishIdx = callOrder.indexOf('kbtt:finish:SUCCESS');
    const ohStatusIdx = callOrder.indexOf('oh:status');
    expect(kbttFinishIdx).toBeGreaterThan(-1);
    expect(ohStatusIdx).toBeGreaterThan(kbttFinishIdx);
    expect(callOrder).toContain('ohFetch:2026-12-17->2028-12-17');

    // Progress includes both KBTT and One Hotel phases
    expect(progressPhases).toContain('PING');
    expect(progressPhases).toContain('FINISHING');
    expect(progressPhases).toContain('OH_STATUS');
    expect(progressPhases).toContain('OH_FETCH');
    expect(progressPhases).toContain('OH_BATCH');
    expect(progressPhases).toContain('OH_FINISHING');

    // Persisted skip reasons contain NO PII (no booking codes or room numbers)
    const rawSaved = storage.getItem(ONEHOTEL_SKIP_REASONS_STORAGE_KEY);
    expect(rawSaved).toBeTruthy();
    expect(rawSaved).not.toContain('W090001');
    expect(rawSaved).not.toContain('201');
    expect(loadLastOneHotelSkipReasons(storage)).toEqual({
      runId: OH_RUN_UUID,
      counts: { KBTT_CONFLICT: 2, NO_ASSIGNMENT: 1 },
    });
  });

  it('isolates One Hotel NOT_LOGGED_IN failure without failing KBTT', async () => {
    const kbttFinishCalls: Array<{ status: string }> = [];
    const ohFinishCalls: Array<{ status: string; complete?: boolean; error?: string }> = [];
    const storage = createMemoryStorage();

    const bridge = makeMockBridge(
      async () => ({ content: [], totalElements: 0 }),
      { installed: true, version: '1.1.0', loggedIn: true },
      {
        ohLoggedIn: false,
        ohFetchImpl: async () => {
          throw new KbttBridgeError('NOT_LOGGED_IN', 'Chưa đăng nhập One Hotel');
        },
      },
    );

    const api = {
      getStatus: vi.fn(async () => makeStatus({ fetchFrom: '2026-12-17' })),
      startRun: vi.fn(async () => makeRun()),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async (_id, input) => {
        kbttFinishCalls.push(input);
        return makeRun({ status: input.status });
      }),
    };

    const oneHotelApi: OneHotelSyncApiClient = {
      getStatus: vi.fn(async () => makeOhStatus({ syncFrom: '2026-12-17' })),
      startRun: vi.fn(async () => makeOhRun()),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async (_id, input) => {
        ohFinishCalls.push(input);
        return makeOhRun({ status: input.status, error: input.error ?? null });
      }),
    };

    const result = await executeDataSync({
      trigger: 'MANUAL',
      bridge,
      api,
      oneHotelApi,
      todayIso: '2026-12-17',
      lock: createBrowserPortalSyncLock({ storage }),
      storage,
    });

    expect(result.outcome).toBe('COMPLETED');
    if (result.outcome !== 'COMPLETED') throw new Error('Expected COMPLETED');
    expect(result.kbtt.outcome).toBe('SUCCESS');
    expect(result.oneHotel).toEqual({
      outcome: 'NOT_LOGGED_IN',
      errorCode: 'NOT_LOGGED_IN',
      message: 'Chưa đăng nhập One Hotel',
    });
    expect(kbttFinishCalls).toEqual([{ status: 'SUCCESS' }]);
    expect(ohFinishCalls).toEqual([
      { status: 'FAILED', complete: false, error: 'NOT_LOGGED_IN' },
    ]);
  });

  it('still runs One Hotel when KBTT fails or is NOT_LOGGED_IN', async () => {
    const storage = createMemoryStorage();
    const bridge = makeMockBridge(
      async () => ({ content: [], totalElements: 0 }),
      { installed: true, version: '1.1.0', loggedIn: false },
      {
        ohLoggedIn: true,
        ohFetchImpl: async () => ({ bookings: [makeOhBooking(1)] }),
      },
    );

    const api = {
      getStatus: vi.fn(async () => makeStatus()),
      startRun: vi.fn(),
      submitBatch: vi.fn(),
      finishRun: vi.fn(),
    };
    const oneHotelApi: OneHotelSyncApiClient = {
      getStatus: vi.fn(async () => makeOhStatus({ syncFrom: '2026-12-17' })),
      startRun: vi.fn(async () => makeOhRun()),
      submitBatch: vi.fn(async (_id, input) => ({
        received: input.bookings.length,
        created: input.bookings.length,
        updated: 0,
        skipped: [],
      })),
      finishRun: vi.fn(async (_id, input) => makeOhRun({ status: input.status, created: 1, received: 1 })),
    };

    const result = await executeDataSync({
      trigger: 'MANUAL',
      bridge,
      api,
      oneHotelApi,
      todayIso: '2026-12-17',
      lock: createBrowserPortalSyncLock({ storage }),
      storage,
    });

    expect(result.outcome).toBe('COMPLETED');
    if (result.outcome !== 'COMPLETED') throw new Error('Expected COMPLETED');
    expect(result.kbtt.outcome).toBe('NOT_LOGGED_IN');
    expect(result.oneHotel.outcome).toBe('SUCCESS');
    expect(api.startRun).not.toHaveBeenCalled();
    expect(oneHotelApi.finishRun).toHaveBeenCalledWith(OH_RUN_UUID, {
      status: 'SUCCESS',
      complete: true,
    });
  });

  it('does not start One Hotel when user cancels during KBTT', async () => {
    const storage = createMemoryStorage();
    const abortController = new AbortController();

    const bridge = makeMockBridge(
      async () => {
        abortController.abort();
        throw new KbttBridgeError('ABORTED', 'Cancelled');
      },
      { installed: true, version: '1.1.0', loggedIn: true },
    );

    const api = {
      getStatus: vi.fn(async () => makeStatus({ fetchFrom: '2026-12-17' })),
      startRun: vi.fn(async () => makeRun()),
      submitBatch: vi.fn(),
      finishRun: vi.fn(async () => makeRun({ status: 'FAILED', error: 'Cancelled by user' })),
    };
    const oneHotelApi: OneHotelSyncApiClient = {
      getStatus: vi.fn(),
      startRun: vi.fn(),
      submitBatch: vi.fn(),
      finishRun: vi.fn(),
    };

    const result = await executeDataSync({
      trigger: 'MANUAL',
      bridge,
      api,
      oneHotelApi,
      signal: abortController.signal,
      todayIso: '2026-12-17',
      lock: createBrowserPortalSyncLock({ storage }),
      storage,
    });

    expect(result.outcome).toBe('CANCELLED');
    expect(oneHotelApi.getStatus).not.toHaveBeenCalled();
    expect(oneHotelApi.startRun).not.toHaveBeenCalled();
  });
});
