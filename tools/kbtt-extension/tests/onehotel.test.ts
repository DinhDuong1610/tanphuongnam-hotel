import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { oneHotelOperation } from '../src/onehotel';
import { OneHotelExtResponse, parseRequest } from '../src/protocol';
import type { OneHotelExtRequest } from '../../../packages/contracts/src/onehotel-sync';

const origin = 'http://gialinh.onehotelonline.com';
const request = { type: 'OH_FETCH' as const, dateFrom: '2026-12-17', dateTo: '2027-12-17' };
// Deliberately shuffled headers, synthetic names only.
const headers = ['Tên khách', 'Đặt cọc?', 'RSV', 'Ngày đi', 'Ngày đến', 'S.Phòng', 'S.Đêm', 'Giá phòng', 'Tiền phòng', 'Mã đoàn', 'Ngày tạo', 'Người tạo', 'Công ty', 'Người đặt', 'Trạng thái', 'Tiền tệ', 'Hạng phòng', 'Ghi chú'];
function row(id = 'individual', changes: Record<string, string> = {}) {
  const values: Record<string, string> = { 'Tên khách': 'Khách Giả Lập', 'Đặt cọc?': '<input type="checkbox" checked disabled>', RSV: `W-${id}`, 'Ngày đi': '18/03/2027', 'Ngày đến': '17/12/2026', 'S.Phòng': '1', 'S.Đêm': '91', 'Giá phòng': '463.917', 'Tiền phòng': '42.216.447', 'Ngày tạo': '16/12/2026 10:00:00', 'Trạng thái': 'Đã xếp phòng', 'Tiền tệ': 'VND', ...changes };
  return `<tr reservationid="${id}">${headers.map(h => `<td>${values[h] ?? ''}</td>`).join('')}</tr>`;
}
function history(rows: string) { return `<table id="tb"><thead><tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`; }
function cell(id: string, from: string, nights: number, group = '', room = '101') {
  return `<td id="cell-${id}-${from}" resid="${id}" resgroup="${group}" data-date-string="${from}" data-code="${room}" colspan="${nights}" class="other bg-purple" res-status="2"></td>`;
}
const grid = (cells: string) => JSON.stringify({ lobby: `<table><tbody><tr>${cells}</tr></tbody></table>` });
type Reply = { body?: string; status?: number; url?: string; networkError?: boolean; hang?: boolean };
let browser: Browser;
let page: Page;
beforeAll(async () => { browser = await chromium.launch({ headless: true }); }, 30_000);
afterAll(async () => { await browser?.close(); });
async function run(replies: Reply[], input: OneHotelExtRequest = request, timeout = 60_000) {
  page = await browser.newPage();
  try {
    await page.route('**/*', route => route.fulfill({ body: '<html></html>', contentType: 'text/html' }));
    await page.goto(origin);
    await page.clock.install();
    await page.evaluate(`window.oneHotelOperation = ${oneHotelOperation.toString()}`);
    await page.evaluate(({ replies }) => {
      const calls: { url: string; init: RequestInit; time: number }[] = [];
      Object.assign(window, { calls });
      window.fetch = async (url, init = {}) => {
        calls.push({ url: String(url), init, time: Date.now() });
        const reply = replies.shift();
        if (!reply) throw new Error('Unexpected request');
        if (reply.networkError) throw new Error('Sensitive server detail');
        if (reply.hang) return new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new Error('abort'))));
        return { ok: (reply.status ?? 200) < 400, status: reply.status ?? 200, url: reply.url ?? String(url), text: async () => reply.body ?? '' } as Response;
      };
    }, { replies });
    const pending = page.evaluate(async ({ origin, input, timeout }) => {
      const target = window as unknown as { oneHotelOperation: typeof oneHotelOperation; calls: { url: string; init: RequestInit; time: number }[] };
      const result = await target.oneHotelOperation(origin, input, timeout);
      return { result, calls: target.calls };
    }, { origin, input, timeout });
    // Advance virtual time in steps so asynchronous response bodies can settle.
    for (let i = 0; i < 65; i++) await page.clock.runFor(1000);
    return await pending;
  } finally { await page.close(); }
}
const probe: Reply = { body: '<div id="_Lobby"></div>' };
describe('One Hotel tab operation with synthetic HTML', () => {
  it('parses shuffled headers, normalizes money/dates/nulls and joins groups/individuals across windows', async () => {
    const { result, calls } = await run([probe, { body: history(row() + row('group', { 'Mã đoàn': 'G-FAKE', 'Đặt cọc?': '<span class="fa-check"></span>' })) },
      { body: grid(cell('individual', '17/12/2026', 90) + cell('child', '17/12/2026', 90, 'group', '102') + cell('unrelated', '17/12/2026', 1)) },
      { body: grid(cell('individual', '17/03/2027', 1) + cell('child', '17/03/2027', 1, 'group', '102')) }]);
    expect(OneHotelExtResponse.safeParse(result).success).toBe(true);
    if (!result.ok || !('bookings' in result)) throw new Error('Expected bookings');
    expect(result.bookings).toHaveLength(2);
    expect(result.bookings[0]).toMatchObject({ reservationId: 'individual', code: 'W-individual', createdDate: '2026-12-16', guestName: 'Khách Giả Lập', company: null, rate: 463917, amount: 42216447, arrivalDate: '2026-12-17', departureDate: '2027-03-18', hasDeposit: true });
    expect(result.bookings[0].assignments).toEqual([{ cellId: 'cell-individual-17/12/2026', roomNumber: '101', from: '2026-12-17', nights: 91, statusClass: 'bg-purple', resStatus: '2' }]);
    expect(result.bookings[1]).toMatchObject({ groupCode: 'G-FAKE', hasDeposit: true, assignments: [{ roomNumber: '102', nights: 91 }] });
    expect(calls).toHaveLength(4);
    const search = new URL(calls[1].url);
    expect(Object.fromEntries(search.searchParams)).toEqual({ SBeginDateFrom: '12/17/2026 00:00:00', SBeginDateTo: '12/17/2027 00:00:00', TempIsNotArrangeRoom: 'on', TempIsArrangeRoom: 'on', page: '1', Pagesize: '500' });
    expect(calls[1].init.headers).toEqual({ 'X-Requested-With': 'XMLHttpRequest' });
    expect(Object.fromEntries(new URLSearchParams(String(calls[2].init.body)))).toEqual({ RoomClassID: '', BeginDate: '17/12/2026', DayNumbers: '90', orderRoom: '', orderRoomClass: '' });
    expect(calls[2].init.method).toBe('POST');
    for (let i = 0; i < calls.length; i++) {
      expect(calls[i].init.credentials).toBe('include');
      if (i) expect(calls[i].time - calls[i - 1].time).toBeGreaterThanOrEqual(1000);
    }
  });
  it('continues a 500-row page and stops at a short page; no grid for empty results', async () => {
    const { result, calls } = await run([probe, { body: history(Array.from({ length: 500 }, (_, i) => row(String(i))).join('')) }, { body: history(row('last', { 'Đặt cọc?': '<input type="checkbox">' })) }, { body: grid('') }, { body: grid('') }]);
    if (!result.ok || !('bookings' in result)) throw new Error('Expected bookings');
    expect(result.bookings).toHaveLength(501);
    expect(result.bookings.at(-1)?.hasDeposit).toBe(false);
    expect(new URL(calls[2].url).searchParams.get('page')).toBe('2');
    const empty = await run([probe, { body: history('') }]);
    expect(empty.result).toEqual({ ok: true, bookings: [] });
    expect(empty.calls).toHaveLength(2);
  });
  it('keeps gaps and rooms separate, retaining the first cell metadata', async () => {
    const { result } = await run([probe, { body: history(row('individual', { 'Ngày đi': '25/12/2026' })) }, { body: grid(cell('individual', '17/12/2026', 2) + cell('individual', '20/12/2026', 1) + cell('individual', '17/12/2026', 1, '', '102')) }]);
    if (!result.ok || !('bookings' in result)) throw new Error('Expected bookings');
    expect(result.bookings[0].assignments.map(a => [a.roomNumber, a.nights])).toEqual([['101', 2], ['101', 1], ['102', 1]]);
  });
  it.each([
    [{ body: '<table class="simpletable"></table>' }, true],
    [{ body: '<div id="_Lobby"></div>', url: `${origin}/Account/LoGiN?ReturnUrl=x` }, false],
    [{ body: '<form>Login</form>' }, false],
    [{ status: 401 }, false], [{ status: 403 }, false],
  ] as [Reply, boolean][])('detects login from final URL and lobby markers (%j)', async (reply, loggedIn) => {
    expect((await run([reply], { type: 'OH_PING' })).result).toEqual({ ok: true, loggedIn });
  });
  it.each([
    [[{ body: '<form></form>' }], 'NOT_LOGGED_IN'],
    [[{ status: 500 }], 'PORTAL_ERROR'],
    [[{ networkError: true }], 'PORTAL_ERROR'],
    [[probe, { body: '<table id="tb"></table>' }], 'PARSE_ERROR'],
    [[probe, { body: history(row('bad', { 'Ngày đến': '30/02/2026' })) }], 'PARSE_ERROR'],
    [[probe, { body: history(row('bad', { 'Giá phòng': '12.34' })) }], 'PARSE_ERROR'],
    [[probe, { body: history(row()) }, { body: '{invalid' }], 'PARSE_ERROR'],
    [[probe, { body: history(row()) }, { body: '{"lobby":"<div></div>"}' }], 'PARSE_ERROR'],
    [[{ hang: true }], 'TIMEOUT'],
  ] as [Reply[], string][])('maps failures without exposing HTML or exception details (%j)', async (replies, error) => {
    expect((await run(replies)).result).toEqual({ ok: false, error });
  });
  it('enforces a single deadline across pages and grid windows', async () => {
    expect((await run([probe, { body: history(row()) }], request, 1500)).result).toEqual({ ok: false, error: 'TIMEOUT' });
  });
});
it('validates One Hotel bridge requests using contracts and real calendar dates', () => {
  for (const input of [request, { type: 'OH_PING' }, { type: 'OH_OPEN_LOGIN' }]) expect(parseRequest(input)).toEqual(input);
  for (const input of [{ ...request, dateFrom: '2026-02-30' }, { ...request, dateTo: '2026-01-01' }, { ...request, dateFrom: undefined }]) expect(parseRequest(input)).toBeNull();
});
