import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildUrl, FetchQueue, KbttExtResponse, parseMessage, parseResponse, portalError } from '../src/protocol';
import { portalOperation } from '../src/portal';
import { createWorker } from '../src/worker-core';

const origin = 'http://localhost:3000';
const self = {} as Window;
const request = { type: 'FETCH' as const, kind: 'VN' as const, endpoint: 'history' as const, page: 0, size: 1000, dateFrom: '2026-01-01', dateTo: '2026-12-17' };
beforeEach(() => {
  vi.stubGlobal('location', { origin: 'https://tbltkbtt.bocongan.gov.vn' });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('web bridge', () => {
  function event<T>(data: T) { return { source: self, origin, data }; }
  it('accepts contract messages and preserves request correlation', () => {
    for (const body of [{ type: 'PING' }, request, { type: 'OPEN_LOGIN' }]) {
      expect(parseMessage(event({ ...body, id: 'req-1', source: 'tpn-web' }), self, origin, [origin])).toEqual({ id: 'req-1', request: body });
    }
  });
  it('rejects other windows, origins, sources and malformed requests', () => {
    const good = event({ ...request, source: 'tpn-web', id: '1' });
    for (const bad of [
      { ...good, source: {} }, { ...good, origin: 'https://evil.test' },
      event({ ...good.data, source: 'other' }), event({ ...good.data, id: '' }), event(null),
      event({ ...good.data, page: -1 }), event({ ...good.data, size: 1001 }),
      event({ ...good.data, kind: 'OTHER' }), event({ ...good.data, type: 'DELETE' }),
      event({ ...good.data, dateFrom: undefined }), event({ ...good.data, dateFrom: '2026-02-30' }),
      event({ ...good.data, dateFrom: '2027-01-01' }),
    ]) expect(parseMessage(bad as MessageEvent, self, origin, [origin])).toBeNull();
    expect(parseMessage(good, self, origin, [])).toBeNull();
  });
});

describe('portal endpoints', () => {
  for (const kind of ['VN', 'FOREIGN'] as const) for (const endpoint of ['history', 'current'] as const) {
    it(`${kind} ${endpoint}`, () => {
      const url = new URL(buildUrl({ ...request, kind, endpoint, page: 2, size: 500 }));
      expect(url.origin).toBe('https://api-tbltkbtt.bocongan.gov.vn');
      expect(url.pathname).toBe(`/client-service/${kind === 'VN' ? 'kbtt-vn' : 'kbtt'}/${endpoint === 'history' ? 'ls-khai-bao' : 'get-all-by-cslt'}`);
      expect(Object.fromEntries(url.searchParams)).toEqual(endpoint === 'history'
        ? { typeDate: '3', dateFrom: '2026-01-01 00:00:00', dateTo: '2026-12-17 23:59:59', keyword: '', soPhong: '', page: '2', size: '500' }
        : { search: '', soPhong: '', page: '2', size: '500' });
    });
  }
});

describe('injected portal operation', () => {
  it('does not read storage or fetch after the tab navigates to another origin', async () => {
    vi.stubGlobal('location', { origin: 'https://hotel.test' });
    const fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock);
    expect(await portalOperation(buildUrl(request), 100)).toEqual({ ok: false, error: 'PORTAL_ERROR' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each([200, 204, 401, 403, 500])('PING checks cookie session using notify/count HTTP %s', async status => {
    const json = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue({ status, json });
    vi.stubGlobal('fetch', fetchMock);
    expect(await portalOperation(null, 100)).toEqual({ ok: true, version: '', loggedIn: status === 200 });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://api-tbltkbtt.bocongan.gov.vn/client-service/notify/count', {
      signal: expect.any(AbortSignal), credentials: 'include', redirect: 'error',
    });
    expect(json).not.toHaveBeenCalled();
  });
  it('fetches with browser-managed cookies without reading credentials and strips image/XML fields recursively', async () => {
    const accessCredentials = vi.fn(() => { throw new Error('Credential access forbidden'); });
    vi.stubGlobal('localStorage', new Proxy({}, { get: accessCredentials }));
    vi.stubGlobal('document', new Proxy({}, { get: accessCredentials }));
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ data: { content: [{ id: 'synthetic', hoTen: 'Test Guest', anhCCTruoc: 'fake', anhCCSauFull: 'fake', imageMRZ: 'fake', noiDungXml: 'fake', child: { image: 'fake', keep: 1 }, list: [{ imageFull: 'fake', keep: 2 }] }], totalElements: 1 } }) });
    vi.stubGlobal('fetch', fetchMock);
    const result = await portalOperation(buildUrl(request), 1000);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(buildUrl(request), { signal: expect.any(AbortSignal), credentials: 'include', redirect: 'error' });
    expect(result).toEqual({ ok: true, content: [{ id: 'synthetic', hoTen: 'Test Guest', child: { keep: 1 }, list: [{ keep: 2 }] }], totalElements: 1 });
    expect(accessCredentials).not.toHaveBeenCalled();
    expect(KbttExtResponse.safeParse(result).success).toBe(true);
  });
  it.each([401, 403, 500])('maps HTTP %s without returning portal error bodies', async status => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status }));
    expect(await portalOperation(buildUrl(request), 100)).toEqual(status === 401 || status === 403 ? { ok: false, error: 'NOT_LOGGED_IN' } : { ok: false, error: 'PORTAL_ERROR', message: `HTTP ${status}` });
  });
  it('maps network errors and malformed responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('secret')));
    expect(await portalOperation(buildUrl(request), 100)).toEqual({ ok: false, error: 'PORTAL_ERROR' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ data: { content: [null], totalElements: 1 } }) }));
    expect(await portalOperation(buildUrl(request), 100)).toEqual({ ok: false, error: 'PORTAL_ERROR' });
  });
  it.each([null, buildUrl(request)])('bounds cookie-session requests by the timeout (%s)', async url => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_url: string, options: RequestInit) => new Promise((_resolve, reject) => options.signal!.addEventListener('abort', () => reject(new Error('abort')))));
    const pending = portalOperation(url, 30_000);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await pending).toEqual({ ok: false, error: 'TIMEOUT' });
  });
});

it('serializes FETCHes, waits at least 1 second after completion, recovers after errors', async () => {
  vi.useFakeTimers(); vi.setSystemTime(100_000);
  const queue = new FetchQueue();
  const calls: number[] = [];
  let release!: () => void;
  const first = queue.run(async () => { calls.push(Date.now()); await new Promise<void>(resolve => { release = resolve; }); });
  const second = queue.run(async () => { calls.push(Date.now()); throw new Error('failed'); });
  const rejected = expect(second).rejects.toThrow('failed');
  const third = queue.run(async () => { calls.push(Date.now()); });
  await vi.advanceTimersByTimeAsync(2000);
  expect(calls).toEqual([100_000]);
  release(); await first;
  await vi.advanceTimersByTimeAsync(999); expect(calls).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1); await rejected;
  await vi.advanceTimersByTimeAsync(1000); await third;
  expect(calls).toEqual([100_000, 103_000, 104_000]);
});

function mockChrome() {
  const records: Record<string, unknown> = {};
  const portalTab = { id: 10, windowId: 1, status: 'complete', url: 'https://tbltkbtt.bocongan.gov.vn/' };
  const api = {
    runtime: { id: 'ext-id', getURL: (path: string) => `chrome-extension://ext-id/${path}`, onMessage: { addListener: vi.fn() } },
    tabs: { query: vi.fn().mockResolvedValue([portalTab]), get: vi.fn().mockResolvedValue(portalTab), create: vi.fn().mockResolvedValue(portalTab), update: vi.fn().mockResolvedValue(portalTab), remove: vi.fn().mockResolvedValue(undefined), onRemoved: { addListener: vi.fn() }, onActivated: { addListener: vi.fn() }, onUpdated: { addListener: vi.fn() } },
    windows: { update: vi.fn().mockResolvedValue(undefined) },
    scripting: { executeScript: vi.fn().mockResolvedValue([{ result: { ok: true, version: '', loggedIn: true } }]) },
    storage: { session: {
      get: vi.fn(async (key: string) => ({ [key]: records[key] })),
      set: vi.fn(async (value: Record<string, unknown>) => { Object.assign(records, value); }),
      remove: vi.fn(async (key: string) => { delete records[key]; }),
    } },
    alarms: { create: vi.fn().mockResolvedValue(undefined), clear: vi.fn(), onAlarm: { addListener: vi.fn() } },
  };
  return { api, records, worker: createWorker(api as unknown as typeof chrome, [origin], '0.1.0') };
}
describe('Chrome service worker', () => {
  it('validates runtime sender and ignores untrusted or malformed messages', () => {
    const { api, worker } = mockChrome();
    expect(worker.authorized({ id: 'ext-id', url: `${origin}/sync`, frameId: 0, tab: { id: 2 } as chrome.tabs.Tab })).toBe(true);
    expect(worker.authorized({ id: 'ext-id', url: api.runtime.getURL('popup.html') })).toBe(true);
    expect(worker.authorized({ id: 'ext-id', url: api.runtime.getURL('popup.html'), tab: { id: 3 } as chrome.tabs.Tab })).toBe(true);
    for (const sender of [{ id: 'other' }, { id: 'ext-id', url: 'https://evil.test', frameId: 0, tab: {} }, { id: 'ext-id', url: origin, frameId: 1, tab: {} }, { id: 'ext-id', url: origin, origin: 'null', frameId: 0, tab: {} }]) expect(worker.authorized(sender as chrome.runtime.MessageSender)).toBe(false);
    worker.register();
    const listener = api.runtime.onMessage.addListener.mock.calls[0][0];
    expect(listener({ type: 'DELETE' }, { id: 'ext-id', url: api.runtime.getURL('popup.html') }, vi.fn())).toBe(false);
    expect(listener({ type: 'PING' }, { id: 'untrusted' }, vi.fn())).toBe(false);
  });
  it('PING uses only existing tabs and returns version plus login status', async () => {
    const { api, worker } = mockChrome();
    expect(await worker.handle({ type: 'PING' })).toEqual({ ok: true, version: '0.1.0', loggedIn: true });
    api.tabs.query.mockResolvedValue([]);
    expect(await worker.handle({ type: 'PING' })).toMatchObject({ loggedIn: false });
    expect(api.tabs.create).not.toHaveBeenCalled();
  });
  it.each([200, 401, 403])('PING reports the injected cookie probe HTTP %s with extension version', async status => {
    const { api, worker } = mockChrome();
    const fetchMock = vi.fn().mockResolvedValue({ status });
    vi.stubGlobal('fetch', fetchMock);
    api.scripting.executeScript.mockImplementation(async () => [{ result: await portalOperation(null, 1000) }]);
    expect(await worker.handle({ type: 'PING' })).toEqual({ ok: true, version: '0.1.0', loggedIn: status === 200 });
    expect(fetchMock).toHaveBeenCalledOnce();
    api.tabs.query.mockResolvedValue([]);
    fetchMock.mockClear();
    expect(await worker.handle({ type: 'PING' })).toEqual({ ok: true, version: '0.1.0', loggedIn: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('opens missing portal in background, waits for load, fetches then closes only owned idle tabs', async () => {
    vi.useFakeTimers();
    const { api, worker, records } = mockChrome();
    api.tabs.query.mockResolvedValue([]);
    api.tabs.get.mockResolvedValueOnce({ id: 10, windowId: 1, status: 'loading', url: 'https://tbltkbtt.bocongan.gov.vn/' });
    api.scripting.executeScript.mockResolvedValue([{ result: { ok: true, content: [], totalElements: 0 } }]);
    const pending = worker.handle(request);
    await vi.advanceTimersByTimeAsync(100);
    expect(await pending).toEqual({ ok: true, content: [], totalElements: 0 });
    expect(api.tabs.create).toHaveBeenCalledWith({ active: false, url: 'https://tbltkbtt.bocongan.gov.vn/' });
    expect(api.scripting.executeScript).toHaveBeenCalledWith(expect.objectContaining({ func: portalOperation, world: 'ISOLATED', args: [buildUrl(request), 29_900] }));
    await worker.cleanup('kbtt-owned-99'); expect(api.tabs.remove).not.toHaveBeenCalled();
    await worker.cleanup('kbtt-owned-10'); expect(api.tabs.remove).not.toHaveBeenCalled();
    // A new worker instance must recover ownership from session storage.
    const restarted = createWorker(api as unknown as typeof chrome, [origin], '0.1.0');
    await vi.advanceTimersByTimeAsync(120_000);
    await restarted.cleanup('kbtt-owned-10');
    expect(api.tabs.remove).toHaveBeenCalledWith(10);
    expect(records['kbtt-owned-10']).toBeUndefined();
  });
  it('does not close user-owned or repurposed tabs', async () => {
    const { api, records, worker } = mockChrome();
    await worker.handle({ type: 'PING' });
    await worker.cleanup('kbtt-owned-10'); expect(api.tabs.remove).not.toHaveBeenCalled();
    records['kbtt-owned-10'] = Date.now() - 130_000;
    api.tabs.get.mockResolvedValue({ id: 10, status: 'complete', url: 'https://example.test' });
    await worker.cleanup('kbtt-owned-10'); expect(api.tabs.remove).not.toHaveBeenCalled();
  });
  it('opens login in foreground and focuses its window', async () => {
    const { api, worker } = mockChrome();
    expect(await worker.handle({ type: 'OPEN_LOGIN' })).toEqual({ ok: true });
    expect(api.tabs.update).toHaveBeenCalledWith(10, { active: true, url: 'https://tbltkbtt.bocongan.gov.vn/auth/login' });
    expect(api.windows.update).toHaveBeenCalledWith(1, { focused: true });
  });
  it('maps tab-load timeout and scripting failure without exposing raw exceptions', async () => {
    vi.useFakeTimers();
    const { api, worker } = mockChrome();
    api.tabs.query.mockResolvedValue([]);
    api.tabs.get.mockResolvedValue({ id: 10, status: 'loading', url: 'https://tbltkbtt.bocongan.gov.vn/' });
    const pending = worker.handle(request);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await pending).toEqual({ ok: false, error: 'TIMEOUT' });
    expect(portalError(new Error('sensitive'))).toEqual({ ok: false, error: 'PORTAL_ERROR' });
  });
});

describe('One Hotel worker and bridge responses', () => {
  const ohOrigin = 'http://gialinh.onehotelonline.com';
  const ohRequest = { type: 'OH_FETCH' as const, dateFrom: '2026-12-17', dateTo: '2027-12-17' };
  function setup() {
    const state = mockChrome();
    const tab = { id: 10, windowId: 1, status: 'complete', url: `${ohOrigin}/vi/LobbyManagement/RoomState` };
    state.api.tabs.query.mockResolvedValue([tab]);
    state.api.tabs.get.mockResolvedValue(tab);
    state.api.tabs.create.mockResolvedValue(tab);
    state.api.tabs.update.mockResolvedValue(tab);
    return state;
  }
  it('preserves OH bookings through the bridge and rejects invalid or missing fetch payloads', () => {
    expect(parseResponse(ohRequest, { ok: true, bookings: [] })).toEqual({ ok: true, bookings: [] });
    for (const value of [{ ok: true }, { ok: true, bookings: [{}] }, { ok: true, content: [], totalElements: 0 }]) {
      expect(parseResponse(ohRequest, value)).toEqual({ ok: false, error: 'PARSE_ERROR' });
    }
    expect(parseResponse({ type: 'OH_PING' }, { ok: true })).toEqual({ ok: false, error: 'PARSE_ERROR' });
    const event = { source: self, origin, data: { source: 'tpn-web', id: 'oh-1', ...ohRequest } };
    expect(parseMessage(event, self, origin, [origin])).toEqual({ id: 'oh-1', request: ohRequest });
  });
  it('creates an inactive missing tab and injects the OH operation with a 60-second budget', async () => {
    const { api, worker } = setup();
    api.tabs.query.mockResolvedValue([]);
    api.tabs.get.mockResolvedValueOnce({ id: 10, windowId: 1, status: 'loading', url: '', pendingUrl: `${ohOrigin}/vi/LobbyManagement/RoomState` });
    api.scripting.executeScript.mockResolvedValue([{ result: { ok: true, bookings: [] } }]);
    expect(await worker.handle(ohRequest)).toEqual({ ok: true, bookings: [] });
    expect(api.tabs.create).toHaveBeenCalledWith({ active: false, url: `${ohOrigin}/vi/LobbyManagement/RoomState` });
    expect(api.scripting.executeScript).toHaveBeenCalledWith(expect.objectContaining({ world: 'ISOLATED', target: { tabId: 10, frameIds: [0] }, args: [ohOrigin, ohRequest, expect.any(Number)] }));
  });
  it('focuses an existing One Hotel login tab without discarding its navigation', async () => {
    const { api, worker } = setup();
    expect(await worker.handle({ type: 'OH_OPEN_LOGIN' })).toEqual({ ok: true });
    expect(api.tabs.update).toHaveBeenCalledWith(10, { active: true });
    expect(api.windows.update).toHaveBeenCalledWith(1, { focused: true });
    expect(api.tabs.create).not.toHaveBeenCalled();
  });
  it('opens a foreground One Hotel tab if none exists', async () => {
    const { api, worker } = setup();
    api.tabs.query.mockResolvedValue([]);
    expect(await worker.handle({ type: 'OH_OPEN_LOGIN' })).toEqual({ ok: true });
    expect(api.tabs.create).toHaveBeenCalledWith({ active: true, url: `${ohOrigin}/vi/LobbyManagement/RoomState` });
  });
  it('bounds a stalled injection and lets the shared queue recover', async () => {
    vi.useFakeTimers();
    const { api, worker } = setup();
    api.scripting.executeScript.mockImplementationOnce(() => new Promise(() => undefined));
    const pending = worker.handle(ohRequest);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await pending).toEqual({ ok: false, error: 'TIMEOUT' });
    const next = worker.handle({ type: 'OH_PING' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(await next).toEqual({ ok: true, loggedIn: true });
  });
  it('rejects an invalid injected fetch response', async () => {
    const { api, worker } = setup();
    expect(await worker.handle(ohRequest)).toEqual({ ok: false, error: 'PARSE_ERROR' });
    api.scripting.executeScript.mockClear();
    api.tabs.get.mockResolvedValue({ id: 10, status: 'complete', url: 'https://other.test/' });
    expect(await worker.handle({ type: 'OH_PING' })).toEqual({ ok: false, error: 'PORTAL_ERROR' });
    expect(api.scripting.executeScript).not.toHaveBeenCalled();
  });
});
