import type { OneHotelBooking, OneHotelExtRequest, OneHotelExtResponse } from '../../../packages/contracts/src/onehotel-sync';

/** Self-contained because executeScript serializes the function without its module scope. */
export async function oneHotelOperation(origin: string, request: OneHotelExtRequest, timeoutMs: number): Promise<OneHotelExtResponse> {
  if (location.origin !== origin) return { ok: false, error: 'PORTAL_ERROR' };
  const controller = new AbortController();
  const deadline = Date.now() + timeoutMs;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let lastFinished = 0;
  const fail = (code: string): never => { throw new Error(code); };
  const text = (element: Element | undefined | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const nullable = (value: string) => value || null;
  function date(value: string): string {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s.*)?$/.exec(value);
    if (!match) return fail('PARSE_ERROR');
    const iso = `${match[3]}-${match[2]}-${match[1]}`;
    if (Number.isNaN(Date.parse(iso)) || new Date(iso).toISOString().slice(0, 10) !== iso) return fail('PARSE_ERROR');
    return iso;
  }
  function integer(value: string): number {
    if (!/^\d+(?:\.\d{3})*$/.test(value)) return fail('PARSE_ERROR');
    const result = Number(value.replace(/\./g, ''));
    return Number.isSafeInteger(result) ? result : fail('PARSE_ERROR');
  }
  const addDays = (value: string, days: number) => new Date(Date.parse(value) + days * 86400000).toISOString().slice(0, 10);
  const display = (value: string) => value.split('-').reverse().join('/');
  const documentFrom = (html: string) => new DOMParser().parseFromString(html, 'text/html');
  const loginUrl = (url: string) => /login/i.test(url);
  async function get(path: string, init: RequestInit = {}) {
    const delay = lastFinished ? Math.max(0, lastFinished + 1000 - Date.now()) : 0;
    if (Date.now() + delay >= deadline || controller.signal.aborted) return fail('TIMEOUT');
    if (delay) await new Promise<void>(resolve => setTimeout(resolve, delay));
    if (controller.signal.aborted) return fail('TIMEOUT');
    const response = await fetch(`${origin}${path}`, { ...init, credentials: 'include', signal: controller.signal });
    if (response.status === 401 || response.status === 403 || loginUrl(response.url)) return fail('NOT_LOGGED_IN');
    if (!response.ok) return fail('PORTAL_ERROR');
    const body = await response.text();
    lastFinished = Date.now();
    return body;
  }
  function parseHistory(html: string): OneHotelBooking[] {
    const doc = documentFrom(html);
    const table = doc.querySelector('#tb');
    const headers = Array.from(table?.querySelectorAll('thead th') ?? []).map(h => text(h).toLocaleLowerCase('vi'));
    const required = ['RSV', 'Mã đoàn', 'Ngày tạo', 'Người tạo', 'Công ty', 'Tên khách', 'Người đặt', 'Ngày đến', 'Ngày đi', 'S.Phòng', 'S.Đêm', 'Giá phòng', 'Tiền phòng', 'Trạng thái', 'Đặt cọc?', 'Tiền tệ', 'Hạng phòng', 'Ghi chú'];
    if (!table || required.some(h => !headers.includes(h.toLocaleLowerCase('vi')))) return fail('PARSE_ERROR');
    return Array.from(table.querySelectorAll('tbody tr[reservationid]')).map(row => {
      const cells = Array.from(row.children);
      const cell = (header: string) => cells[headers.indexOf(header.toLocaleLowerCase('vi'))];
      const value = (header: string) => text(cell(header));
      if (cells.length < headers.length) return fail('PARSE_ERROR');
      const deposit = cell('Đặt cọc?');
      const checkbox = deposit?.querySelector('input[type="checkbox"]');
      const hasDeposit = checkbox ? checkbox.hasAttribute('checked') : !!deposit?.querySelector('.glyphicon-ok, .fa-check, .icon-ok, [data-checked="true"]') || /^(có|yes|true|1|✓|✔)$/i.test(text(deposit));
      return {
        reservationId: row.getAttribute('reservationid') || fail('PARSE_ERROR'),
        code: value('RSV') || fail('PARSE_ERROR'), groupCode: nullable(value('Mã đoàn')),
        createdDate: value('Ngày tạo') ? date(value('Ngày tạo')) : null,
        createdBy: nullable(value('Người tạo')), company: nullable(value('Công ty')),
        guestName: nullable(value('Tên khách')), bookerName: nullable(value('Người đặt')),
        arrivalDate: date(value('Ngày đến')), departureDate: date(value('Ngày đi')),
        roomCount: integer(value('S.Phòng')), nights: integer(value('S.Đêm')),
        rate: value('Giá phòng') ? integer(value('Giá phòng')) : null,
        amount: value('Tiền phòng') ? integer(value('Tiền phòng')) : null,
        status: value('Trạng thái'), hasDeposit, currency: value('Tiền tệ'),
        roomClassName: nullable(value('Hạng phòng')), note: nullable(value('Ghi chú')), assignments: [],
      };
    });
  }
  try {
    const probe = await get('/vi/LobbyManagement/RoomState');
    const loggedIn = !!documentFrom(probe).querySelector('#_Lobby, .simpletable, #simpletable, simpletable');
    if (request.type === 'OH_PING') return { ok: true, loggedIn };
    if (!loggedIn) return { ok: false, error: 'NOT_LOGGED_IN' };
    if (request.type !== 'OH_FETCH') return { ok: true };
    const bookings = new Map<string, OneHotelBooking>();
    const xhr = { 'X-Requested-With': 'XMLHttpRequest' };
    const searchDate = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)} 00:00:00`;
    for (let page = 1; ; page++) {
      const params = new URLSearchParams({ SBeginDateFrom: searchDate(request.dateFrom), SBeginDateTo: searchDate(request.dateTo), TempIsNotArrangeRoom: 'on', TempIsArrangeRoom: 'on', page: String(page), Pagesize: '500' });
      const rows = parseHistory(await get(`/vi/LobbyManagement/BookingHistory?${params}`, { headers: xhr }));
      for (const booking of rows) bookings.set(booking.reservationId, booking);
      if (rows.length < 500) break;
    }
    const maxDeparture = [...bookings.values()].reduce((max, booking) => booking.departureDate > max ? booking.departureDate : max, request.dateFrom);
    for (let from = request.dateFrom; from < maxDeparture; from = addDays(from, 90)) {
      const body = new URLSearchParams({ RoomClassID: '', BeginDate: display(from), DayNumbers: '90', orderRoom: '', orderRoomClass: '' }).toString();
      let grid: unknown;
      try { grid = JSON.parse(await get('/vi/LobbyManagement/RoomState', { method: 'POST', headers: { ...xhr, 'Content-Type': 'application/x-www-form-urlencoded' }, body })); }
      catch (error) { if (error instanceof SyntaxError) return fail('PARSE_ERROR'); throw error; }
      if (!grid || typeof grid !== 'object' || !('lobby' in grid) || typeof grid.lobby !== 'string') return fail('PARSE_ERROR');
      const doc = documentFrom(grid.lobby);
      if (!doc.querySelector('table, #_Lobby')) return fail('PARSE_ERROR');
      for (const cell of Array.from(doc.querySelectorAll('td[resid]'))) {
        const booking = bookings.get(cell.getAttribute('resgroup') ?? '') ?? bookings.get(cell.getAttribute('resid') ?? '');
        if (!booking) continue;
        const assignment = {
          cellId: cell.id || cell.getAttribute('resid') || fail('PARSE_ERROR'),
          roomNumber: cell.getAttribute('data-code')?.trim() || fail('PARSE_ERROR'),
          from: date(cell.getAttribute('data-date-string') ?? ''),
          nights: integer(cell.getAttribute('colspan') ?? '1'),
          statusClass: Array.from(cell.classList).find(name => name.startsWith('bg-')) ?? '',
          resStatus: nullable(cell.getAttribute('res-status')?.trim() ?? ''),
        };
        if (assignment.nights < 1) return fail('PARSE_ERROR');
        booking.assignments.push(assignment);
      }
    }
    for (const booking of bookings.values()) {
      booking.assignments.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber) || a.from.localeCompare(b.from));
      const merged: OneHotelBooking['assignments'] = [];
      for (const assignment of booking.assignments) {
        const previous = merged.at(-1);
        if (previous && previous.roomNumber === assignment.roomNumber && addDays(previous.from, previous.nights) === assignment.from) previous.nights += assignment.nights;
        else merged.push(assignment);
      }
      booking.assignments = merged;
    }
    if (controller.signal.aborted || Date.now() >= deadline) return { ok: false, error: 'TIMEOUT' };
    return { ok: true, bookings: [...bookings.values()] };
  } catch (error) {
    if (controller.signal.aborted || Date.now() >= deadline) return { ok: false, error: 'TIMEOUT' };
    const code = error instanceof Error ? error.message : '';
    if (code === 'NOT_LOGGED_IN' && request.type === 'OH_PING') return { ok: true, loggedIn: false };
    return { ok: false, error: code === 'PARSE_ERROR' || code === 'NOT_LOGGED_IN' || code === 'TIMEOUT' ? code : 'PORTAL_ERROR' };
  } finally { clearTimeout(timer); }
}
