// M3 acceptance flows (real API, no MSW). Screenshots -> docs/reports/M3/<nn>-<name>.png
// Scope (DECISIONS #46): 9 reports F16 (web + filters + header + subtotals, Excel, PDF, In A4);
// residence + invoices hidden by feature flags; check-in needs only a representative guest full name (BE-14).
// Data spot-check: booking -> check-in -> deposit -> pay 100.000 VND + 20 USD (+ rest) -> voucher 50.000 -> report deltas.
// Env: BASE (default http://localhost:3001), API (default http://localhost:4001/api/v1), PW, OUT, DL (download dir), ONLY.
const { chromium } = require('D:/IT/JOB/web/tanphuongnam/node_modules/playwright');
const fs = require('fs');
const OUT = process.env.OUT || 'D:/IT/JOB/web/tanphuongnam/docs/reports/M3';
const DL = process.env.DL || require('os').tmpdir() + '/tpn-m3-dl';
const BASE = process.env.BASE || 'http://localhost:3001';
const API = process.env.API || 'http://localhost:4001/api/v1';
const results = {};
const errors = [];
const net = [];
const S = {}; // shared state
const facts = {}; // numbers for the report

const vnDate = (offset = 0) => {
  const d = new Date(Date.now() + 7 * 3600e3);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const SLUGS = ['cashier', 'room-status-daily', 'monthly-bookings-by-company', 'front-desk-room-revenue', 'daily-revenue',
  'stay-list', 'guests-in-house', 'occupancy', 'company-debt'];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(DL, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN', acceptDownloads: true });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  let expect404 = false;
  page.on('pageerror', (e) => errors.push(`[${page.url()}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !(expect404 && /404/.test(m.text()))) errors.push(`[${page.url()}] console.error: ${m.text().slice(0, 300)}`); });
  page.on('response', async (r) => {
    const u = r.url();
    if (u.startsWith(API)) {
      const line = `${r.request().method()} ${u.replace(API, '')} -> ${r.status()}`;
      if (r.status() >= 400) {
        let body = ''; try { body = (await r.text()).slice(0, 300); } catch {}
        net.push(`FAIL ${line} ${body}`);
      } else if (r.request().method() !== 'GET' || /reports/.test(u)) net.push(line);
    }
  });
  const shot = async (n, opts = {}) => { await page.waitForTimeout(opts.wait ?? 800); await page.screenshot({ path: `${OUT}/${n}.png`, fullPage: opts.full ?? false }); console.log('shot', n); };
  const step = async (name, fn) => { try { await fn(); results[name] = 'PASS'; } catch (e) { results[name] = 'FAIL: ' + e.message.split('\n')[0].slice(0, 300); await shot(`zz-${name}-FAIL`).catch(() => {}); } console.log(name, results[name]); };
  const api = async (method, path, data) => {
    const r = await page.request.fetch(`${API}${path}`, { method, data, headers: { origin: BASE } });
    const ct = r.headers()['content-type'] || '';
    if (!/json/.test(ct) && method === 'GET') { const b = await r.body(); return { status: r.status(), ct, buf: b, headers: r.headers() }; }
    const txt = await r.text();
    let j = null; try { j = JSON.parse(txt); } catch {}
    return { status: r.status(), ct, body: j ?? txt };
  };
  const report = async (slug, q) => {
    const r = await api('GET', `/reports/${slug}?${new URLSearchParams(q)}`);
    if (r.status !== 200) throw new Error(`report ${slug} ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
    return r.body;
  };
  const openByCode = async (code) => {
    await page.goto(`${BASE}/reservations`, { waitUntil: 'networkidle' });
    await page.getByTestId('search-code-input').fill(code);
    await page.getByTestId('search-submit-button').click();
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: code }).first().click();
    await page.waitForURL(/\/reservations\/[0-9a-f-]{36}/, { timeout: 10000 });
    await page.waitForLoadState('networkidle');
    return page.url().match(/reservations\/([0-9a-f-]{36})/)[1];
  };
  const toast = async (re) => { try { return await page.getByText(re).first().textContent({ timeout: 8000 }); } catch { return null; } };
  const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

  const today = vnDate(0), d2 = vnDate(2), weekAgo = vnDate(-6), month = today.slice(0, 7);
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const run = async (name, fn) => { if (!only || only.includes(name)) await step(name, fn); };

  await run('login', async () => {
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await page.fill('#login-username', 'minh');
    await page.fill('#login-password', process.env.PW || 'ChangeMe@123');
    await page.click('button[type=submit]');
    await page.waitForURL((u) => /change-password|frontdesk/.test(String(u)), { timeout: 15000 });
    if (page.url().includes('change-password')) {
      await page.fill('#current-password', 'ChangeMe@123');
      await page.fill('#new-password', 'NewPass@2026');
      await page.fill('#confirm-password', 'NewPass@2026');
      await page.click('button[type=submit]');
      await page.waitForURL((u) => !String(u).includes('change-password'), { timeout: 15000 });
    }
    const av = await api('GET', `/availability?from=${today}&to=${d2}`);
    S.free = av.body.freeRooms.filter((r) => !/^900/.test(r.number));
    console.log('free rooms', S.free.length);
  });

  // ---------- baseline numbers before our transactions ----------
  await run('baseline', async () => {
    S.base = {
      cashier: await report('cashier', { date: today }),
      occ: await report('occupancy', { from: today, to: today }),
    };
    facts.baseCashier = S.base.cashier.totals;
    facts.baseOcc = S.base.occ.totals;
    console.log('baseline cashier', JSON.stringify(S.base.cashier.totals), 'occ', JSON.stringify(S.base.occ.totals));
  });

  // ---------- feature flags: residence + invoices hidden ----------
  await run('flags-hidden', async () => {
    await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
    const nav = page.getByRole('navigation');
    const resLinks = await nav.getByRole('link', { name: 'Khai báo lưu trú' }).count();
    await nav.getByRole('button', { name: 'Quản lý thanh toán' }).click();
    await page.waitForTimeout(500);
    const invItems = await page.getByRole('menuitem', { name: 'Danh sách thanh toán' }).count();
    const depItems = await page.getByRole('menuitem', { name: 'Đặt cọc' }).count();
    await shot('01-menu-khong-co-luu-tru-hoa-don');
    await page.keyboard.press('Escape');
    facts.flags = { residenceNavLinks: resLinks, invoiceMenuItems: invItems, depositMenuItems: depItems };
    expect404 = true;
    const r1 = await page.goto(`${BASE}/residence`, { waitUntil: 'networkidle' });
    const h1 = await page.getByRole('heading', { name: '404' }).count();
    await shot('02-residence-404');
    const r2 = await page.goto(`${BASE}/invoices`, { waitUntil: 'networkidle' });
    const h2 = await page.getByRole('heading', { name: '404' }).count();
    await shot('03-invoices-404');
    expect404 = false;
    facts.flags.residenceStatus = r1.status(); facts.flags.invoicesStatus = r2.status();
    console.log('flags', JSON.stringify(facts.flags));
    assert(resLinks === 0 && invItems === 0 && depItems > 0 && h1 > 0 && h2 > 0, 'flags not hidden');
  });

  // ---------- booking with only representative full name ----------
  await run('book', async () => {
    const room = S.free[0]; S.room = room;
    await page.goto(`${BASE}/reservations/new?roomId=${room.roomId}&from=${today}&to=${d2}`, { waitUntil: 'networkidle' });
    await page.getByTestId('submit-individual-reservation').click();
    await page.getByTestId('add-guest-button').click({ timeout: 5000 }).catch(() => {});
    await page.getByTestId('guest-fullname-0').fill('Le Thi Bao Cao');
    await page.getByTestId('guest-rep-checkbox-0').click().catch(() => {});
    await page.getByTestId('submit-individual-reservation').click();
    await page.waitForURL(/\/frontdesk$/, { timeout: 15000 });
    const t = await toast(/W\d{6}/);
    S.wCode = (t.match(/W\d{6}/) || [])[0];
    S.wId = await openByCode(S.wCode);
    await page.getByTestId('detail-tab-stay').click();
    if (await page.getByTestId('detail-confirm-button').count()) { await page.getByTestId('detail-confirm-button').click(); await page.waitForTimeout(1500); }
    const res = await api('GET', `/reservations/${S.wId}`);
    S.rid = res.body.rooms[0].id;
    facts.booking = { code: S.wCode, room: room.number, from: today, to: d2, status: res.body.rooms[0].status };
    console.log('booking', JSON.stringify(facts.booking));
  });

  // ---------- BE-14: check-in with only full name ----------
  await run('checkin-name-only', async () => {
    await page.goto(`${BASE}/check-in`, { waitUntil: 'networkidle' });
    await page.getByTestId(`checkin-row-btn-${S.rid}`).waitFor({ timeout: 10000 });
    await shot('04-checkin-danh-sach');
    await page.getByTestId(`checkin-row-btn-${S.rid}`).click();
    if (await page.getByTestId('dirty-room-warning-dialog').isVisible({ timeout: 2000 }).catch(() => false)) await page.getByTestId('dirty-warning-confirm').click();
    await page.waitForTimeout(2500);
    await page.waitForLoadState('networkidle');
    const st = await api('GET', `/reservations/${S.wId}`);
    facts.checkinStatus = st.body.rooms[0].status;
    await shot('05-checkin-chi-ho-ten-thanh-cong');
    assert(st.body.rooms[0].status === 'IN_HOUSE', 'not in house: ' + st.body.rooms[0].status);
  });

  // ---------- deposit 200.000 ----------
  await run('deposit', async () => {
    await page.goto(`${BASE}/payments/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('folio-tab-deposits').click();
    await page.getByTestId('folio-collect-deposit-btn').click();
    await page.getByTestId('collect-deposit-dialog').waitFor();
    await page.getByTestId('collect-deposit-amount-vnd').fill('200000');
    await page.getByTestId('collect-deposit-submit').click();
    await page.getByTestId('collect-deposit-dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForLoadState('networkidle');
  });

  // ---------- payment 100.000 VND + 20 USD (+ remainder) with flags off ----------
  await run('payment', async () => {
    await page.goto(`${BASE}/payments/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('folio-tab-charges').click();
    await page.waitForTimeout(800);
    facts.paymentUi = {
      receiptTypeSelect: await page.locator('#inv-receipt-type').count(),
      taxCode: await page.getByTestId('invoice-tax-code').count(),
      address: await page.getByTestId('invoice-address').count(),
      hidePriceOption: await page.getByText('Ẩn đơn giá phòng').count(),
      vatText: await page.getByText(/VAT|MST|Mã số thuế/).count(),
    };
    await page.locator('[data-testid^="folio-night-checkbox-"]').first().click();
    await page.getByTestId('payment-vnd-input-0').fill('100000');
    await page.getByTestId('add-payment-row-btn').click();
    { const combos = page.getByTestId('payment-row-1').getByRole('combobox');
      await combos.nth(1).click(); await page.getByRole('option', { name: 'USD' }).click(); }
    await page.getByTestId('payment-usd-input-1').fill('20');
    await page.waitForTimeout(600);
    facts.paymentBefore = {
      due: await page.getByTestId('invoice-total-due').textContent().catch(() => '?'),
      paid: await page.getByTestId('invoice-payments-total').textContent().catch(() => '?'),
      delta: await page.getByTestId('invoice-balance-delta').textContent().catch(() => '?'),
    };
    // remainder in a 3rd VND row (so the night is fully paid)
    await page.getByTestId('add-payment-row-btn').click();
    await page.getByTestId('payment-fill-exact-2').click();
    await page.waitForTimeout(600);
    facts.paymentRow2 = await page.getByTestId('payment-vnd-input-2').inputValue().catch(() => '?');
    facts.paymentAfterFill = {
      due: await page.getByTestId('invoice-total-due').textContent().catch(() => '?'),
      paid: await page.getByTestId('invoice-payments-total').textContent().catch(() => '?'),
    };
    await shot('06-thanh-toan-vnd-usd-khong-vat', { full: true });
    await page.getByTestId('submit-invoice-btn').click();
    await page.getByTestId('invoice-created-banner').waitFor({ timeout: 10000 });
    facts.paymentBanner = await page.getByTestId('invoice-created-banner').textContent();
    facts.printLastInvoiceBtn = await page.getByTestId('print-last-invoice-btn').count();
    await page.getByTestId('folio-tab-invoices').click();
    await page.waitForTimeout(800);
    facts.printInvoiceBtns = await page.locator('[data-testid^="print-invoice-"]').count();
    await shot('07-thanh-toan-xong-khong-in-hoa-don');
    console.log('payment', JSON.stringify({ ui: facts.paymentUi, b: facts.paymentBefore, row2: facts.paymentRow2, a: facts.paymentAfterFill, banner: facts.paymentBanner, pl: facts.printLastInvoiceBtn, pi: facts.printInvoiceBtns }));
  });

  // ---------- voucher 50.000 ----------
  await run('voucher', async () => {
    await page.goto(`${BASE}/vouchers`, { waitUntil: 'networkidle' });
    await page.getByTestId('vouchers-create-btn').click();
    await page.getByTestId('voucher-form-dialog').waitFor();
    await page.getByTestId('voucher-receiver-input').fill('Cua hang Van phong pham');
    await page.getByTestId('voucher-amount-input').fill('50000');
    await page.locator('#v-reason').first().click(); await page.getByRole('option').first().click();
    await page.getByTestId('voucher-form-submit').click();
    await page.getByTestId('voucher-form-dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForLoadState('networkidle');
  });

  // ---------- reports index ----------
  await run('reports-index', async () => {
    await page.goto(`${BASE}/reports`, { waitUntil: 'networkidle' });
    const n = await page.locator('[data-testid^="report-card-"]').filter({ hasNot: page.locator('xx') }).count();
    facts.reportCards = await page.locator('a[data-testid^="report-card-"]').count();
    await shot('10-bao-cao-danh-sach', { full: true });
    assert(facts.reportCards === 9, 'report cards ' + facts.reportCards + '/' + n);
  });

  // ---------- cashier report: numbers ----------
  await run('cashier-numbers', async () => {
    const c = await report('cashier', { date: today });
    const b = S.base.cashier.totals;
    const mine = c.rows.filter((r) => r.bookingCode === S.wCode);
    facts.cashierRowsMine = mine.map((r) => ({ section: r.section, method: r.methodName, cur: r.currencyCode, usd: r.amountUsd, vnd: r.amountVnd, paid: r.paidVnd, dep: r.depositVnd, total: r.totalVnd, code: r.code }));
    facts.cashier = c.totals;
    facts.cashierDelta = { payments: c.totals.paymentsVnd - b.paymentsVnd, deposits: c.totals.depositsVnd - b.depositsVnd, vouchers: c.totals.vouchersVnd - b.vouchersVnd, grand: c.totals.grandTotalVnd - b.grandTotalVnd };
    // group consistency
    const bySection = {};
    for (const g of c.groups) bySection[g.section] = (bySection[g.section] || 0) + g.amountVnd;
    const rowSum = {};
    for (const r of c.rows) rowSum[r.section] = (rowSum[r.section] || 0) + r.amountVnd;
    facts.cashierGroups = c.groups.map((g) => `${g.section}/${g.methodName}: ${g.amountVnd} VND, ${g.amountUsd} USD`);
    facts.cashierConsistency = { bySection, rowSum, grandCheck: c.totals.paymentsVnd + c.totals.depositsVnd - c.totals.vouchersVnd === c.totals.grandTotalVnd };
    console.log('cashier', JSON.stringify({ mine: facts.cashierRowsMine, delta: facts.cashierDelta, totals: c.totals, cons: facts.cashierConsistency, groups: facts.cashierGroups }));
    S.cashier = c;
  });

  // ---------- each report on web (screenshot) + API xlsx/pdf ----------
  const qFor = (slug) => slug === 'cashier' ? { date: today } : slug === 'monthly-bookings-by-company' ? { month } :
    slug === 'room-status-daily' ? { from: today, to: d2 } : slug === 'occupancy' ? { from: weekAgo, to: d2, groupBy: 'day' } : { from: weekAgo, to: d2 };
  for (const [i, slug] of SLUGS.entries()) {
    await run(`web-${slug}`, async () => {
      const q = qFor(slug);
      await page.goto(`${BASE}/reports/${slug}?${new URLSearchParams(q)}`, { waitUntil: 'networkidle' });
      await page.getByTestId('report-header-card').waitFor();
      await page.waitForTimeout(1200);
      const err = await page.getByTestId('report-load-error').count();
      const title = await page.getByTestId('report-header-title').textContent().catch(() => '');
      const period = await page.getByTestId('report-header-period').textContent().catch(() => '');
      facts[`web-${slug}`] = { title, period, loadError: err };
      await shot(`${String(11 + i).padStart(2, '0')}-bc-${slug}`, { full: true });
      assert(!err, 'load error');
      const j = await report(slug, q);
      facts[`api-${slug}`] = { rows: j.rows.length, totals: j.totals, header: { hotelName: j.header.hotelName, address: j.header.address, title: j.header.title } };
      for (const fmt of ['xlsx', 'pdf']) {
        const r = await api('GET', `/reports/${slug}?${new URLSearchParams({ ...q, format: fmt })}`);
        const size = r.buf ? r.buf.length : 0;
        const ok = r.status === 200 && size > 0 && (fmt === 'xlsx' ? /spreadsheetml/.test(r.ct) : /pdf/.test(r.ct));
        facts[`${fmt}-${slug}`] = { status: r.status, ct: r.ct, size, disp: r.headers?.['content-disposition'], ok };
        if (r.buf) fs.writeFileSync(`${DL}/${slug}.${fmt}`, r.buf);
        assert(ok, `${fmt} export failed ${r.status} ${r.ct}`);
      }
    });
  }

  // ---------- filters on web: guests-in-house by name, occupancy by month, company filter ----------
  await run('web-filters', async () => {
    await page.goto(`${BASE}/reports/guests-in-house?from=${weekAgo}&to=${d2}`, { waitUntil: 'networkidle' });
    await page.getByTestId('report-filter-name').fill('Bao Cao');
    await page.getByTestId('report-apply-filters-btn').click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);
    facts.filterUrl = page.url().replace(BASE, '');
    facts.filterGuestRows = await page.getByText('Le Thi Bao Cao').count();
    await shot('20-bc-khach-luu-tru-loc-ten', { full: true });
    await page.goto(`${BASE}/reports/occupancy?from=${weekAgo}&to=${d2}`, { waitUntil: 'networkidle' });
    await page.getByTestId('report-groupby-month').click();
    await page.getByTestId('report-apply-filters-btn').click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1200);
    await shot('21-bc-cong-suat-theo-thang', { full: true });
    assert(facts.filterGuestRows > 0, 'guest name filter shows no row');
  });

  // ---------- consistency with created data ----------
  await run('consistency', async () => {
    const occ = await report('occupancy', { from: today, to: today });
    const b = S.base.occ.totals, a = occ.totals;
    facts.occToday = { before: b, after: a };
    const fd = await report('front-desk-room-revenue', { from: today, to: today });
    const myFd = fd.rows.filter((r) => r.bookingCode === S.wCode);
    facts.myFrontDesk = myFd.map((r) => ({ date: r.date, sell: r.sellingRateVnd, rack: r.rackRateVnd, ratio: r.rateRatio, room: r.room }));
    const dr = await report('daily-revenue', { from: today, to: d2 });
    facts.myDailyRevenue = dr.rows.filter((r) => r.bookingCode === S.wCode).map((r) => ({ date: r.date, source: r.source, room: r.roomRevenueVnd, total: r.totalVnd }));
    const sl = await report('stay-list', { from: today, to: d2 });
    facts.myStay = sl.rows.filter((r) => r.bookingCode === S.wCode).map((r) => ({ total: r.totalVnd, paid: r.paidVnd, dep: r.depositVnd, rem: r.remainingVnd, guests: r.guests, status: r.status }));
    const gh = await report('guests-in-house', { from: weekAgo, to: d2, name: 'Bao Cao' });
    facts.myGuests = gh.rows.map((r) => `${r.guestName}/${r.room}/${r.status}`);
    const rs = await report('room-status-daily', { from: today, to: today });
    facts.roomStatusToday = rs.totals;
    const mb = await report('monthly-bookings-by-company', { month });
    facts.myMonthly = mb.rows.filter((r) => r.bookingCode === S.wCode).map((r) => ({ company: r.companyName, nights: r.roomNights, kind: r.kind }));
    facts.monthlyTotals = mb.totals;
    // checks
    const occDelta = a.occupiedRoomNights - b.occupiedRoomNights;
    const revDelta = a.roomRevenueVnd - b.roomRevenueVnd;
    const adrOk = a.adrVnd === Math.floor(a.roomRevenueVnd / (a.occupiedRoomNights || 1));
    const revparOk = a.revparVnd === Math.floor(a.roomRevenueVnd / (a.sellableRoomNights || 1));
    const occOk = Math.abs(a.occupancy - a.occupiedRoomNights / a.sellableRoomNights) < 1e-9;
    const occRow = occ.rows[0];
    const inHouseVsOcc = { roomStatusInHouse: rs.totals.inHouse, occupied: a.occupiedRoomNights };
    facts.occChecks = { occDelta, revDelta, nightPrice: myFd[0]?.sellingRateVnd, adrOk, revparOk, occOk, inHouseVsOcc, rowEqTotal: occRow && occRow.occupiedRoomNights === a.occupiedRoomNights };
    console.log('consistency', JSON.stringify(facts, null, 0).slice(0, 3000));
    assert(occDelta === 1, 'occupied delta ' + occDelta);
    assert(adrOk && revparOk && occOk, 'metric formula mismatch');
  });

  // ---------- export buttons on web (download events) + In A4 ----------
  await run('web-export', async () => {
    await page.goto(`${BASE}/reports/cashier?date=${today}`, { waitUntil: 'networkidle' });
    await page.getByTestId('report-header-card').waitFor();
    await page.waitForTimeout(1000);
    for (const fmt of ['xlsx', 'pdf']) {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByTestId(`report-export-${fmt}-btn`).click()]);
      const p = `${DL}/web-cashier.${fmt}`;
      await dl.saveAs(p);
      facts[`webdl-${fmt}`] = { filename: dl.suggestedFilename(), size: fs.statSync(p).size };
      await page.waitForTimeout(800);
      if (fmt === 'xlsx') await shot('22-xuat-excel-thong-bao');
    }
    await page.getByTestId('report-print-a4-btn').click();
    await page.waitForTimeout(6000);
    facts.printPreviewIframes = await page.locator('iframe').count();
    await shot('23-in-a4-xem-truoc', { wait: 1500 });
    await page.keyboard.press('Escape');
    console.log('webexport', JSON.stringify({ x: facts['webdl-xlsx'], p: facts['webdl-pdf'], iframes: facts.printPreviewIframes }));
  });

  // ---------- read files: xlsx via exceljs, pdf page count ----------
  await run('read-files', async () => {
    const ExcelJS = require('D:/IT/JOB/web/tanphuongnam/node_modules/exceljs');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(`${DL}/web-cashier.xlsx`);
    const ws = wb.worksheets[0];
    const lines = [];
    ws.eachRow((row, n) => { lines.push(`${n}: ${row.values.slice(1).map((v) => (v && typeof v === 'object' ? (v.result ?? v.text ?? JSON.stringify(v)) : v)).join(' | ')}`); });
    facts.xlsx = { sheets: wb.worksheets.map((w) => w.name), rowCount: ws.rowCount, sample: lines.slice(0, 12).concat(['...']).concat(lines.slice(-6)) };
    const pdf = fs.readFileSync(`${DL}/web-cashier.pdf`);
    const head = pdf.slice(0, 5).toString();
    const m = pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || [];
    const cnt = pdf.toString('latin1').match(/\/Count\s+(\d+)/);
    facts.pdf = { head, size: pdf.length, pageObjs: m.length, count: cnt && cnt[1] };
    // also occupancy xlsx
    const wb2 = new ExcelJS.Workbook();
    await wb2.xlsx.readFile(`${DL}/occupancy.xlsx`);
    const l2 = []; wb2.worksheets[0].eachRow((row, n) => l2.push(`${n}: ${row.values.slice(1).map((v) => (v && typeof v === 'object' ? (v.result ?? JSON.stringify(v)) : v)).join(' | ')}`));
    facts.xlsxOcc = l2.slice(0, 6).concat(l2.slice(-2));
    console.log('xlsx', JSON.stringify(facts.xlsx, null, 1));
    console.log('xlsxOcc', JSON.stringify(facts.xlsxOcc, null, 1));
    console.log('pdf', JSON.stringify(facts.pdf));
  });

  // ---------- tablet ----------
  await run('tablet', async () => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${BASE}/reports/cashier?date=${today}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    facts.tabletOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    await shot('24-bc-thu-ngan-tablet');
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  fs.writeFileSync(`${DL}/facts.json`, JSON.stringify(facts, null, 2));
  console.log('\n===== RESULTS =====');
  for (const [k, v] of Object.entries(results)) console.log(k.padEnd(40), v);
  console.log('\n===== NET =====\n' + net.join('\n'));
  console.log('\n===== ERRORS =====\n' + errors.join('\n'));
  await browser.close();
})();
