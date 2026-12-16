import { buildUrl, FetchQueue, ExtensionRequest, OneHotelExtRequest, OneHotelExtResponse, KbttExtResponse, portalError, parseRequest, parseResponse } from './protocol';
import { oneHotelOperation } from './onehotel';
import { portalOperation } from './portal';

const PORTAL = 'https://tbltkbtt.bocongan.gov.vn';
const PREFIX = 'kbtt-owned-';
const IDLE_MS = 120_000;
export function createWorker(api: typeof chrome, origins: string[], version: string, oneHotelOrigin = 'http://gialinh.onehotelonline.com') {
  const queue = new FetchQueue();
  const busy = new Set<number>();
  const key = (id: number) => `${PREFIX}${id}`;
  async function touch(id: number) {
    const record = await api.storage.session.get(key(id));
    if (!record[key(id)]) return;
    await api.storage.session.set({ [key(id)]: Date.now() });
    await api.alarms.create(key(id), { when: Date.now() + IDLE_MS });
  }
  async function own(tab: chrome.tabs.Tab) {
    if (tab.id === undefined) throw new Error('Missing tab');
    await api.storage.session.set({ [key(tab.id)]: Date.now() });
    await touch(tab.id);
    return tab;
  }
  async function portalTabs() {
    return (await api.tabs.query({ url: `${PORTAL}/*` })).filter(tab => tab.id !== undefined);
  }
  async function waitLoaded(id: number, deadline: number, expectedOrigin = PORTAL) {
    while (Date.now() < deadline) {
      const tab = await api.tabs.get(id);
      const expected = `${expectedOrigin}/`;
      if (tab.status === 'complete' && tab.url?.startsWith(expected)) return;
      // Newly created tabs can expose only pendingUrl until navigation commits.
      if (tab.url && tab.url !== 'about:blank' && !tab.url.startsWith(expected) && !tab.pendingUrl?.startsWith(expected)) throw new Error('Tab navigated away');
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new DOMException('Portal load timeout', 'TimeoutError');
  }
  async function execute(tab: chrome.tabs.Tab, url: string | null, deadline: number): Promise<KbttExtResponse> {
    const id = tab.id!;
    busy.add(id);
    try {
      await touch(id);
      await waitLoaded(id, deadline);
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new DOMException('Portal timeout', 'TimeoutError');
      const results = await api.scripting.executeScript({
        target: { tabId: id, frameIds: [0] }, world: 'ISOLATED',
        func: portalOperation, args: [url, remaining],
      });
      return KbttExtResponse.parse(results[0]?.result);
    } finally {
      busy.delete(id);
      await touch(id);
    }
  }
  async function handleOneHotel(request: OneHotelExtRequest): Promise<OneHotelExtResponse> {
    return queue.run(async () => {
      const deadline = Date.now() + (request.type === 'OH_FETCH' ? 60_000 : 30_000);
      const keepAlive = setInterval(() => { void api.storage.session.get('keepAlive').catch(() => undefined); }, 20_000);
      let id: number | undefined;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        const tabs = (await api.tabs.query({ url: `${oneHotelOrigin}/*` })).filter(tab => tab.id !== undefined);
        let tab: chrome.tabs.Tab | undefined = tabs[0];
        if (request.type === 'OH_OPEN_LOGIN') {
          tab = tab ? await api.tabs.update(tab.id!, { active: true }) : await own(await api.tabs.create({ active: true, url: `${oneHotelOrigin}/vi/LobbyManagement/RoomState` }));
          if (tab?.windowId !== undefined) await api.windows.update(tab.windowId, { focused: true });
          return { ok: true };
        }
        if (!tab) tab = await own(await api.tabs.create({ active: false, url: `${oneHotelOrigin}/vi/LobbyManagement/RoomState` }));
        id = tab.id!;
        busy.add(id);
        await touch(id);
        // Also bound executeScript: a navigating tab can prevent an injected promise from returning.
        return await Promise.race([
          (async () => {
            await waitLoaded(id!, deadline, oneHotelOrigin);
            const remaining = deadline - Date.now();
            if (remaining <= 0) throw new DOMException('One Hotel timeout', 'TimeoutError');
            const results = await api.scripting.executeScript({
              target: { tabId: id!, frameIds: [0] }, world: 'ISOLATED',
              func: oneHotelOperation, args: [oneHotelOrigin, request, remaining],
            });
            return parseResponse(request, results[0]?.result);
          })(),
          new Promise<OneHotelExtResponse>(resolve => { timeout = setTimeout(() => resolve({ ok: false, error: 'TIMEOUT' }), Math.max(0, deadline - Date.now())); }),
        ]);
      } catch (error) { return portalError(error); }
      finally {
        clearInterval(keepAlive);
        clearTimeout(timeout);
        if (id !== undefined) { busy.delete(id); await touch(id); }
      }
    });
  }
  async function handle(request: ExtensionRequest): Promise<KbttExtResponse | OneHotelExtResponse> {
    if (request.type === 'OH_PING' || request.type === 'OH_FETCH' || request.type === 'OH_OPEN_LOGIN') return handleOneHotel(request);
    try {
      if (request.type === 'PING') {
        const deadline = Date.now() + 30_000;
        for (const tab of await portalTabs()) {
          try {
            const result = await execute(tab, null, deadline);
            if (result.ok && 'loggedIn' in result && result.loggedIn) return { ok: true, version, loggedIn: true };
          } catch { /* A closed/navigating tab must not hide another signed-in tab. */ }
        }
        return { ok: true, version, loggedIn: false };
      }
      if (request.type === 'OPEN_LOGIN') {
        const tabs = await portalTabs();
        const tab = tabs.find(t => t.url?.startsWith(`${PORTAL}/auth/login`)) ?? tabs[0];
        const opened = tab
          ? await api.tabs.update(tab.id!, { active: true, url: `${PORTAL}/auth/login` })
          : await own(await api.tabs.create({ active: true, url: `${PORTAL}/auth/login` }));
        if (opened?.id !== undefined) await touch(opened.id);
        if (opened?.windowId !== undefined) await api.windows.update(opened.windowId, { focused: true });
        return { ok: true };
      }
      return await queue.run(async () => {
        // Keep the MV3 worker alive while requests are queued or a portal tab loads.
        const keepAlive = setInterval(() => { void api.storage.session.get('keepAlive').catch(() => undefined); }, 20_000);
        const deadline = Date.now() + 30_000;
        try {
          const tabs = await portalTabs();
          let tab: chrome.tabs.Tab | undefined = tabs[0];
          // Prefer a signed-in tab when several portal tabs are open.
          for (const candidate of tabs) {
            try {
              const ping = await execute(candidate, null, deadline);
              if (ping.ok && 'loggedIn' in ping && ping.loggedIn) { tab = candidate; break; }
            } catch { /* Try remaining tabs. */ }
          }
          if (!tab) tab = await own(await api.tabs.create({ active: false, url: `${PORTAL}/` }));
          return await execute(tab, buildUrl(request), deadline);
        } catch (error) { return portalError(error); }
        finally { clearInterval(keepAlive); }
      });
    } catch (error) { return portalError(error); }
  }
  function authorized(sender: chrome.runtime.MessageSender) {
    if (sender.id !== api.runtime.id) return false;
    if (sender.url === api.runtime.getURL('popup.html')) return true;
    if (!sender.tab) return false;
    try {
      return sender.frameId === 0 && !!sender.url && origins.includes(new URL(sender.url).origin)
        && (!sender.origin || sender.origin === new URL(sender.url).origin);
    } catch { return false; }
  }
  async function cleanup(name: string) {
    if (!name.startsWith(PREFIX)) return;
    const id = Number(name.slice(PREFIX.length));
    const record = await api.storage.session.get(name);
    const lastUsed = record[name];
    if (typeof lastUsed !== 'number') return;
    if (busy.has(id) || Date.now() - lastUsed < IDLE_MS) { await touch(id); return; }
    try {
      const tab = await api.tabs.get(id);
      // Do not close a tab the user has repurposed for another website.
      if (tab.url?.startsWith(`${PORTAL}/`) || tab.url?.startsWith(`${oneHotelOrigin}/`)) await api.tabs.remove(id);
    } catch { /* Tab already closed. */ }
    await api.storage.session.remove(name);
  }
  function register() {
    api.runtime.onMessage.addListener((value: unknown, sender, reply) => {
      if (!authorized(sender)) return false;
      const parsed = parseRequest(value);
      if (!parsed) return false;
      void handle(parsed).then(reply, () => reply({ ok: false, error: 'PORTAL_ERROR' }));
      return true;
    });
    api.alarms.onAlarm.addListener(alarm => { void cleanup(alarm.name).catch(() => undefined); });
    api.tabs.onRemoved.addListener(id => {
      void api.storage.session.remove(key(id));
      void api.alarms.clear(key(id));
    });
    api.tabs.onActivated.addListener(info => { void touch(info.tabId).catch(() => undefined); });
    api.tabs.onUpdated.addListener(id => { void touch(id).catch(() => undefined); });
  }
  return { handle, authorized, cleanup, register };
}
