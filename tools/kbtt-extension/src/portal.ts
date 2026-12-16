import type { KbttExtResponse } from './protocol';

/** Self-contained: Chrome serializes this function; never return the JWT or raw errors. */
export async function portalOperation(url: string | null, timeoutMs: number): Promise<KbttExtResponse> {
  // Recheck after injection: the tab can navigate between tabs.get and executeScript.
  if (location.origin !== 'https://tbltkbtt.bocongan.gov.vn') return { ok: false, error: 'PORTAL_ERROR' };
  function validJwt(value: string): boolean {
    try {
      const parts = value.split('.');
      if (parts.length !== 3) return false;
      const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const { exp } = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, '=')));
      return typeof exp === 'number' && Number.isFinite(exp) && exp * 1000 > Date.now();
    } catch { return false; }
  }
  function findJwt(value: unknown, depth = 0): string | null {
    if (depth > 4) return null;
    if (typeof value === 'string') {
      const token = value.replace(/^Bearer\s+/i, '');
      if (validJwt(token)) return token;
      try { return findJwt(JSON.parse(value), depth + 1); } catch { return null; }
    }
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        if (/refresh|id[_-]?token/i.test(key)) continue;
        const found = findJwt(child, depth + 1);
        if (found) return found;
      }
    }
    return null;
  }
  function stripImages(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(stripImages);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).filter(([key]) => !/^(anhCC|image)|^noiDungXml$/i.test(key)).map(([key, child]) => [key, stripImages(child)]));
    }
    return value;
  }
  let token: string | null = null;
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (!key || /refresh|id[_-]?token/i.test(key)) continue;
      token = findJwt(localStorage.getItem(key));
      if (token) break;
    }
  } catch { /* Unavailable storage is equivalent to no session. */ }
  if (url === null) return { ok: true, version: '', loggedIn: !!token };
  if (!token) return { ok: false, error: 'NOT_LOGGED_IN' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal, credentials: 'omit', redirect: 'error' });
    if (response.status === 401) return { ok: false, error: 'NOT_LOGGED_IN' };
    if (!response.ok) return { ok: false, error: 'PORTAL_ERROR', message: `HTTP ${response.status}` };
    const body = await response.json();
    if (!Array.isArray(body?.data?.content) || !Number.isSafeInteger(body?.data?.totalElements) || body.data.totalElements < 0 || body.data.content.some((row: unknown) => !row || typeof row !== 'object' || Array.isArray(row))) {
      return { ok: false, error: 'PORTAL_ERROR' };
    }
    return { ok: true, content: stripImages(body.data.content) as Record<string, unknown>[], totalElements: body.data.totalElements };
  } catch { return { ok: false, error: controller.signal.aborted ? 'TIMEOUT' : 'PORTAL_ERROR' }; }
  finally { clearTimeout(timer); }
}
