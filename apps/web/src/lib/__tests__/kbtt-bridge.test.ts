import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  KBTT_EXT_SOURCE,
  KBTT_WEB_SOURCE,
  KbttBridgeError,
  createKbttBridge,
} from '@/lib/kbtt-bridge';

function dispatchExtMessage(
  data: unknown,
  options: { origin?: string; source?: Window | null } = {},
) {
  const event = new MessageEvent('message', {
    data,
    origin: options.origin ?? window.location.origin,
    source: options.source === undefined ? window : options.source,
  });
  window.dispatchEvent(event);
}

describe('kbtt-bridge', () => {
  const activeListeners: Array<(e: MessageEvent) => void> = [];

  const addTrackedListener = (fn: (e: MessageEvent) => void) => {
    activeListeners.push(fn);
    window.addEventListener('message', fn);
  };

  afterEach(() => {
    while (activeListeners.length > 0) {
      const fn = activeListeners.pop()!;
      window.removeEventListener('message', fn);
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends PING with matching id and resolves with version + loggedIn', async () => {
    const bridge = createKbttBridge();
    const posted: Array<Record<string, unknown>> = [];

    addTrackedListener((event: MessageEvent) => {
      const msg = event.data as Record<string, unknown>;
      if (msg?.source === KBTT_WEB_SOURCE && msg.type === 'PING') {
        posted.push(msg);
        dispatchExtMessage({
          source: KBTT_EXT_SOURCE,
          id: msg.id,
          ok: true,
          version: '1.0.4',
          loggedIn: true,
        });
      }
    });

    const res = await bridge.ping();
    expect(res).toEqual({ version: '1.0.4', loggedIn: true });
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ source: KBTT_WEB_SOURCE, type: 'PING' });

    bridge.destroy();
  });

  it('times out PING after 2s and FETCH after 60s', async () => {
    vi.useFakeTimers();
    const bridge = createKbttBridge();

    const pingPromise = bridge.ping();
    const pingAssertion = expect(pingPromise).rejects.toMatchObject({
      name: 'KbttBridgeError',
      code: 'TIMEOUT',
    });
    await vi.advanceTimersByTimeAsync(2_000);
    await pingAssertion;

    const fetchPromise = bridge.fetch({
      kind: 'VN',
      endpoint: 'history',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-17',
      page: 0,
      size: 500,
    });
    const fetchAssertion = expect(fetchPromise).rejects.toMatchObject({
      name: 'KbttBridgeError',
      code: 'TIMEOUT',
    });
    await vi.advanceTimersByTimeAsync(59_000);
    await vi.advanceTimersByTimeAsync(1_000);
    await fetchAssertion;

    bridge.destroy();
  });

  it('matches concurrent requests by id even when replies arrive out of order', async () => {
    vi.useFakeTimers();
    const bridge = createKbttBridge();
    const captured: Array<{ id: string; kind: string }> = [];

    addTrackedListener((event: MessageEvent) => {
      const msg = event.data as Record<string, unknown>;
      if (msg?.source === KBTT_WEB_SOURCE && msg.type === 'FETCH') {
        captured.push({ id: String(msg.id), kind: String(msg.kind) });
      }
    });

    const pVn = bridge.fetch({
      kind: 'VN',
      endpoint: 'current',
      page: 0,
      size: 500,
    });
    const pForeign = bridge.fetch({
      kind: 'FOREIGN',
      endpoint: 'current',
      page: 0,
      size: 500,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(captured).toHaveLength(2);

    // Reply to second request first
    dispatchExtMessage({
      source: KBTT_EXT_SOURCE,
      id: captured[1]!.id,
      ok: true,
      content: [{ id: 'f1', hoTen: 'John' }],
      totalElements: 1,
    });
    // Reply to first request second
    dispatchExtMessage({
      source: KBTT_EXT_SOURCE,
      id: captured[0]!.id,
      ok: true,
      content: [{ id: 'v1', hoTen: 'Nguyen An' }],
      totalElements: 1,
    });

    const [resVn, resForeign] = await Promise.all([pVn, pForeign]);
    expect(resVn.content[0]).toMatchObject({ id: 'v1' });
    expect(resForeign.content[0]).toMatchObject({ id: 'f1' });

    bridge.destroy();
  });

  it('ignores foreign sources, foreign origins, foreign windows, and mismatched ids', async () => {
    vi.useFakeTimers();
    const bridge = createKbttBridge({ pingTimeoutMs: 500 });
    const reqIds: string[] = [];

    addTrackedListener((event: MessageEvent) => {
      const msg = event.data as Record<string, unknown>;
      if (msg?.source === KBTT_WEB_SOURCE && msg.type === 'PING') {
        reqIds.push(String(msg.id));
      }
    });

    const pingPromise = bridge.ping();
    await vi.advanceTimersByTimeAsync(0);
    const id = reqIds[0]!;

    // Foreign source
    dispatchExtMessage({ source: 'other-extension', id, ok: true, version: '9.9.9', loggedIn: true });
    // Foreign origin
    dispatchExtMessage(
      { source: KBTT_EXT_SOURCE, id, ok: true, version: '9.9.9', loggedIn: true },
      { origin: 'https://evil.example.com' },
    );
    // Foreign event.source window
    dispatchExtMessage(
      { source: KBTT_EXT_SOURCE, id, ok: true, version: '9.9.9', loggedIn: true },
      { source: {} as Window },
    );
    // Wrong id
    dispatchExtMessage({
      source: KBTT_EXT_SOURCE,
      id: 'wrong-id',
      ok: true,
      version: '9.9.9',
      loggedIn: true,
    });

    const assertion = expect(pingPromise).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
    await vi.advanceTimersByTimeAsync(500);
    await assertion;

    bridge.destroy();
  });

  it('validates replies with KbttExtResponse and maps error codes', async () => {
    const bridge = createKbttBridge();

    const respondOnce = (payload: Record<string, unknown>) => {
      const listener = (event: MessageEvent) => {
        const msg = event.data as Record<string, unknown>;
        if (msg?.source === KBTT_WEB_SOURCE) {
          window.removeEventListener('message', listener);
          dispatchExtMessage({ source: KBTT_EXT_SOURCE, id: msg.id, ...payload });
        }
      };
      addTrackedListener(listener);
    };

    // Malformed PING missing loggedIn must fail validation instead of matching { ok: true }
    respondOnce({ ok: true, version: '1.0.0' });
    await expect(bridge.ping()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });

    // Malformed FETCH missing content
    respondOnce({ ok: true });
    await expect(
      bridge.fetch({ kind: 'VN', endpoint: 'current', page: 0, size: 500 }),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });

    // Error response NOT_LOGGED_IN
    respondOnce({ ok: false, error: 'NOT_LOGGED_IN', message: 'Chưa đăng nhập' });
    await expect(
      bridge.fetch({ kind: 'VN', endpoint: 'current', page: 0, size: 500 }),
    ).rejects.toEqual(new KbttBridgeError('NOT_LOGGED_IN', 'Chưa đăng nhập'));

    // OPEN_LOGIN success
    respondOnce({ ok: true });
    await expect(bridge.openLogin()).resolves.toBeUndefined();

    bridge.destroy();
  });

  it('detects extension via READY broadcast and handles probe + abort signal', async () => {
    vi.useFakeTimers();
    const bridge = createKbttBridge({ pingTimeoutMs: 200 });
    const readyCallback = vi.fn();
    bridge.subscribeReady(readyCallback);

    // Without READY and without PING reply -> not installed
    const probeMissingPromise = bridge.probe();
    await vi.advanceTimersByTimeAsync(200);
    expect(await probeMissingPromise).toEqual({
      installed: false,
      version: null,
      loggedIn: false,
    });

    // Emit READY
    dispatchExtMessage({
      source: KBTT_EXT_SOURCE,
      type: 'READY',
      version: '1.2.3',
    });
    expect(readyCallback).toHaveBeenCalledWith('1.2.3');
    expect(bridge.isDetected()).toBe(true);
    expect(bridge.getReadyVersion()).toBe('1.2.3');

    // Abort mid-fetch
    const abortController = new AbortController();
    const fetchPromise = bridge.fetch(
      { kind: 'FOREIGN', endpoint: 'current', page: 0, size: 500 },
      abortController.signal,
    );
    abortController.abort();
    await expect(fetchPromise).rejects.toMatchObject({ code: 'ABORTED' });

    bridge.destroy();
  });
});
