// M4 acceptance: security + simple performance probes against a running API (no browser).
// Env: API (default http://localhost:4001/api/v1), ORIGIN (default http://localhost:3002), PW (minh's password), PERF_ONLY=1 (skip security).
const API = process.env.API || 'http://localhost:4001/api/v1';
const ORIGIN = process.env.ORIGIN || 'http://localhost:3002';
const vnDate = (o = 0) => { const d = new Date(Date.now() + 7 * 3600e3); d.setUTCDate(d.getUTCDate() + o); return d.toISOString().slice(0, 10); };
const out = {};
const req = async (method, path, { cookie, body, origin = ORIGIN, headers = {} } = {}) => {
  const r = await fetch(API + path, { method, headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...(cookie ? { cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
  return { status: r.status, body: j ?? t, headers: r.headers };
};
const login = async (username, password) => {
  const r = await req('POST', '/auth/login', { body: { username, password } });
  const sc = r.headers.get('set-cookie') || '';
  return { ...r, cookie: sc.split(';')[0] };
};

(async () => {
  const today = vnDate(0), d2 = vnDate(2);
  const routes = ['/auth/me', '/frontdesk/board?from=' + today + '&days=14', '/catalog', '/reservations', '/stays?mode=arrivals&date=' + today,
    '/availability?from=' + today + '&to=' + d2, '/guests?q=a', '/deposits', '/payment-vouchers', '/invoices', '/housekeeping/board',
    '/room-classes', '/debts', '/reports/cashier?date=' + today, '/reports/stay-list?from=' + today + '&to=' + d2, '/residence-declarations?date=' + today + '&direction=ARRIVAL'];
  const minh = await login('minh', process.env.PW || 'NewPass@2026');
  if (minh.status !== 200 && minh.status !== 201) throw new Error('minh login ' + minh.status + JSON.stringify(minh.body));
  if (!process.env.PERF_ONLY) {
    // 1. auth required
    out.noToken = [];
    for (const p of routes) out.noToken.push(`${p.split('?')[0]}:${(await req('GET', p)).status}`);
    for (const [m, p] of [['POST', '/reservations/individual'], ['POST', '/invoices'], ['POST', '/deposits'], ['POST', '/payment-vouchers'], ['POST', '/rooms/hk-status']])
      out.noToken.push(`${m} ${p}:${(await req(m, p, { body: {} })).status}`);
    out.badCookie = (await req('GET', '/reservations', { cookie: 'tpn_session=forged' })).status;
    // 2. CSRF/Origin: mutation with foreign origin rejected
    out.foreignOriginPost = (await req('POST', '/payment-vouchers', { cookie: minh.cookie, origin: 'https://evil.example', body: {} })).status;
    out.noOriginPost = (await req('POST', '/payment-vouchers', { cookie: minh.cookie, origin: null, body: {} })).status;
    // 3. CORS headers
    const pre = await fetch(API + '/reservations', { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'GET' } });
    out.corsEvil = { status: pre.status, acao: pre.headers.get('access-control-allow-origin') };
    const pre2 = await fetch(API + '/reservations', { method: 'OPTIONS', headers: { origin: ORIGIN, 'access-control-request-method': 'GET' } });
    out.corsOwn = { status: pre2.status, acao: pre2.headers.get('access-control-allow-origin'), creds: pre2.headers.get('access-control-allow-credentials') };
    // security headers
    const h = (await req('GET', '/health')).headers;
    out.secHeaders = ['x-content-type-options', 'x-frame-options', 'strict-transport-security', 'content-security-policy', 'x-powered-by'].map((k) => `${k}=${h.get(k) ?? '-'}`);
    // cookie flags
    out.cookieFlags = (minh.headers.get('set-cookie') || '').replace(/tpn_session=[^;]+/, 'tpn_session=***');
    // 4. forced password change enforced server-side? (huyen still has temp password)
    const hu = await login('huyen', 'ChangeMe@123');
    out.tempUserLogin = hu.status + ' mustChangePassword=' + JSON.stringify(hu.body?.user?.mustChangePassword ?? hu.body?.mustChangePassword);
    out.tempUserApi = { reservations: (await req('GET', '/reservations', { cookie: hu.cookie })).status, board: (await req('GET', '/frontdesk/board?from=' + today + '&days=14', { cookie: hu.cookie })).status };
    // 5. lockout: 5 wrong passwords for 'hoa', then the correct one must fail
    out.lockout = [];
    for (let i = 0; i < 5; i++) out.lockout.push((await login('hoa', 'Wrong@' + i)).status);
    const after = await login('hoa', 'ChangeMe@123');
    out.lockout.push('correct-after-5:' + after.status + ' ' + JSON.stringify(after.body).slice(0, 160));
    // 6. login rate limit (10/min/IP): already 8 logins this minute -> 3 more
    out.rateLimit = [];
    for (let i = 0; i < 3; i++) out.rateLimit.push((await login('nobody', 'x')).status);
  }
  // 7. performance (warm 2, measure 20, p95) on the M4 DB
  const resv = await req('GET', '/reservations?pageSize=1', { cookie: minh.cookie });
  const rid = resv.body?.items?.[0]?.id ?? resv.body?.data?.[0]?.id;
  const cases = [
    ['board-14d', `/frontdesk/board?from=${today}&days=14`], ['board-31d', `/frontdesk/board?from=${today}&days=31`],
    ['availability', `/availability?from=${today}&to=${d2}`], ['guest-search', '/guests?q=Nguyen'],
    ['reservations-search', '/reservations'], ['stay-list', `/stays?mode=arrivals&date=${today}`],
    ['housekeeping-board', '/housekeeping/board'], ...(rid ? [['folio', `/reservations/${rid}/folio`]] : []),
    ['report-stay-list', `/reports/stay-list?from=${vnDate(-30)}&to=${d2}`], ['report-cashier', `/reports/cashier?date=${today}`],
    ['report-occupancy', `/reports/occupancy?from=${vnDate(-30)}&to=${d2}&groupBy=day`],
  ];
  out.perf = [];
  for (const [name, p] of cases) {
    const s = [];
    for (let i = 0; i < 22; i++) { const t0 = performance.now(); const r = await fetch(API + p, { headers: { cookie: minh.cookie } }); await r.text(); if (!r.ok) { s.push(NaN); break; } if (i >= 2) s.push(performance.now() - t0); }
    s.sort((a, b) => a - b);
    out.perf.push(`${name}: p50=${s[Math.floor(s.length / 2)]?.toFixed(0)}ms p95=${s[Math.ceil(s.length * 0.95) - 1]?.toFixed(0)}ms n=${s.length}`);
  }
  console.log(JSON.stringify(out, null, 1));
})().catch((e) => { console.error(e); process.exit(1); });
