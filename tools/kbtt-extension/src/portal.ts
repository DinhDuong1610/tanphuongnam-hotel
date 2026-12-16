import type { KbttExtResponse } from './protocol';

/** Self-contained: Chrome serializes this function; cookies stay browser-managed. */
export async function portalOperation(url: string | null, timeoutMs: number): Promise<KbttExtResponse> {
  // Recheck after injection: the tab can navigate between tabs.get and executeScript.
  if (location.origin !== 'https://tbltkbtt.bocongan.gov.vn') return { ok: false, error: 'PORTAL_ERROR' };
  function stripImages(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(stripImages);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).filter(([key]) => !/^(anhCC|image)|^noiDungXml$/i.test(key)).map(([key, child]) => [key, stripImages(child)]));
    }
    return value;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url ?? 'https://api-tbltkbtt.bocongan.gov.vn/client-service/notify/count', { signal: controller.signal, credentials: 'include', redirect: 'error' });
    if (url === null) return { ok: true, version: '', loggedIn: response.status === 200 };
    if (response.status === 401 || response.status === 403) return { ok: false, error: 'NOT_LOGGED_IN' };
    if (!response.ok) return { ok: false, error: 'PORTAL_ERROR', message: `HTTP ${response.status}` };
    const body = await response.json();
    if (!Array.isArray(body?.data?.content) || !Number.isSafeInteger(body?.data?.totalElements) || body.data.totalElements < 0 || body.data.content.some((row: unknown) => !row || typeof row !== 'object' || Array.isArray(row))) {
      return { ok: false, error: 'PORTAL_ERROR' };
    }
    return { ok: true, content: stripImages(body.data.content) as Record<string, unknown>[], totalElements: body.data.totalElements };
  } catch { return { ok: false, error: controller.signal.aborted ? 'TIMEOUT' : 'PORTAL_ERROR' }; }
  finally { clearTimeout(timer); }
}
