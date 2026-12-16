import { z } from 'zod';
import { KbttExtRequest, KbttExtResponse } from '../../../packages/contracts/src/portal-sync';
export { KbttExtRequest, KbttExtResponse };
export const Envelope = z.object({ source: z.literal('tpn-web'), id: z.string().min(1).max(128) });
export function parseRequest(value: unknown): KbttExtRequest | null {
  const parsed = KbttExtRequest.safeParse(value);
  if (!parsed.success) return null;
  if (parsed.data.type === 'FETCH' && parsed.data.endpoint === 'history') {
    const { dateFrom, dateTo } = parsed.data;
    const validDate = (date?: string) => !!date && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
    if (!validDate(dateFrom) || !validDate(dateTo) || dateFrom! > dateTo!) return null;
  }
  return parsed.data;
}
export function parseMessage(event: Pick<MessageEvent, 'source' | 'origin' | 'data'>, self: Window, origin: string, allowed: string[]) {
  if (event.source !== self || event.origin !== origin || !allowed.includes(origin)) return null;
  const envelope = Envelope.safeParse(event.data);
  const request = parseRequest(event.data);
  if (!envelope.success || !request) return null;
  return { id: envelope.data.id, request };
}
export function buildUrl(request: Extract<KbttExtRequest, { type: 'FETCH' }>) {
  const base = `https://api-tbltkbtt.bocongan.gov.vn/client-service/${request.kind === 'VN' ? 'kbtt-vn' : 'kbtt'}`;
  const params = new URLSearchParams();
  if (request.endpoint === 'history') {
    if (!request.dateFrom || !request.dateTo) throw new Error('History dates required');
    params.set('typeDate', '3');
    params.set('dateFrom', `${request.dateFrom} 00:00:00`);
    params.set('dateTo', `${request.dateTo} 23:59:59`);
    params.set('keyword', '');
  } else params.set('search', '');
  params.set('soPhong', '');
  params.set('page', String(request.page));
  params.set('size', String(request.size));
  return `${base}/${request.endpoint === 'history' ? 'ls-khai-bao' : 'get-all-by-cslt'}?${params}`;
}
export function portalError(error: unknown): KbttExtResponse {
  return { ok: false, error: error instanceof Error && error.name === 'TimeoutError' ? 'TIMEOUT' : 'PORTAL_ERROR' };
}
export class FetchQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private finishedAt = 0;
  run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      const delay = this.finishedAt + 1000 - Date.now();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      try { return await operation(); }
      finally { this.finishedAt = Date.now(); }
    });
    this.tail = result.catch(() => undefined);
    return result;
  }
}
