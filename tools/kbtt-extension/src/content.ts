import { KbttExtResponse, parseMessage } from './protocol';
if (__WEB_ORIGINS__.includes(location.origin) && window === window.top) {
  window.addEventListener('message', async event => {
    const parsed = parseMessage(event, window, location.origin, __WEB_ORIGINS__);
    if (!parsed) return;
    let response: KbttExtResponse;
    try { response = KbttExtResponse.parse(await chrome.runtime.sendMessage(parsed.request)); }
    catch { response = { ok: false, error: 'PORTAL_ERROR' }; }
    window.postMessage({ source: 'tpn-kbtt-ext', id: parsed.id, ...response }, location.origin);
  });
  window.postMessage({ source: 'tpn-kbtt-ext', type: 'READY', version: __VERSION__ }, location.origin);
}
