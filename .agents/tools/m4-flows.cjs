// M4 acceptance flows (real API + Postgres, no MSW, feature flags OFF).
// Full flow: forced password change -> booking -> auto-assign -> check-in -> deposit -> VND+USD overpay (credit #45)
// -> pay rest with deposit + credit -> check-out -> housekeeping -> reports; overpaid checkout warning (#43);
// flags-off 404; tablet/phone screenshots; PWA installability; board load timing.
// Env: BASE (default http://localhost:3002), API (default http://localhost:4001/api/v1), OUT, USER (default duong), ONLY.
const { chromium } = require('D:/IT/JOB/web/tanphuongnam/node_modules/playwright');
const fs = require('fs');
const OUT = process.env.OUT || 'D:/IT/JOB/web/tanphuongnam/docs/reports/M4';
const BASE = process.env.BASE || 'http://localhost:3002';
const API = process.env.API || 'http://localhost:4001/api/v1';
const USER = process.env.USER_NAME || 'duong';
const NEWPW = 'NewPass@2026';
const results = {};
const errors = [];
const net = [];
const S = {};
const vnDate = (o = 0) => { const d = new Date(Date.now() + 7 * 3600e3); d.setUTCDate(d.getUTCDate() + o); return d.toISOString().slice(0, 10); };

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(`[${page.url()}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${page.url()}] console.error: ${m.text().slice(0, 300)}`); });
  page.on('response', async (r) => {
    const u = r.url();
    if (u.startsWith(API) && r.status() >= 400) { let b = ''; try { b = (await r.text()).slice(0, 200); } catch {} net.push(`FAIL ${r.request().method()} ${u.replace(API, '')} -> ${r.status()} ${b}`); }
  });
  const shot = async (n, o = {}) => { await page.waitForTimeout(o.wait ?? 700); await page.screenshot({ path: `${OUT}/${n}.png`, fullPage: o.full ?? false }); console.log('shot', n); };
  const step = async (name, fn) => { try { await fn(); results[name] = 'PASS'; } catch (e) { results[name] = 'FAIL: ' + e.message.split('\n')[0].slice(0, 300); await shot(`zz-${name}-FAIL`).catch(() => {}); } console.log(name, results[name]); };
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const run = async (n, fn) => { if (!only || only.includes(n)) await step(n, fn); };
  const api = async (method, path, data) => {
    const r = await page.request.fetch(`${API}${path}`, { method, data, headers: { origin: BASE } });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    return { status: r.status(), body: j ?? t };
  };
  const today = vnDate(0), d1 = vnDate(1), d2 = vnDate(2);

  const createIndividual = async (to, name) => {
    await page.goto(`${BASE}/reservations/new?kind=individual&from=${today}&to=${to}`, { waitUntil: 'networkidle' });
    await page.getByTestId('tab-guests').click();
    await page.getByTestId('add-guest-button').click({ timeout: 3000 }).catch(() => {});
    await page.getByTestId('guest-fullname-0').fill(name);
    const rep = page.getByTestId('guest-rep-checkbox-0');
    if ((await rep.getAttribute('data-state').catch(() => null)) !== 'checked') await rep.click().catch(() => {});
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/reservations/individual') && r.request().method() === 'POST', { timeout: 15000 }),
      page.getByTestId('submit-individual-reservation').click(),
    ]);
    if (resp.status() !== 201) throw new Error('create reservation ' + resp.status() + ' ' + (await resp.text()).slice(0, 200));
    const j = await resp.json();
    return { id: j.id, code: j.code };
  };
  const assignConfirmCheckin = async (id) => {
    await page.goto(`${BASE}/reservations/${id}`, { waitUntil: 'networkidle' });
    await page.getByTestId('detail-tab-assign').click();
    await page.getByTestId('auto-assign-button').click();
    await page.getByTestId('all-assigned-banner').waitFor({ timeout: 10000 });
    if (await page.getByTestId('detail-confirm-button').count()) { await page.getByTestId('detail-confirm-button').click(); await page.waitForTimeout(1200); }
    const r = await api('GET', `/reservations/${id}`);
    const room = r.body.rooms[0];
    return { rid: room.id, number: String(room.roomNumber ?? room.room?.number) };
  };

  // 1. Login + forced password change (fresh account from seed)
  await run('login-forced-change', async () => {
    await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
    await shot('01-dang-nhap');
    await page.fill('#login-username', USER);
    await page.fill('#login-password', 'ChangeMe@123');
    await page.click('button[type=submit]');
    await page.waitForURL((u) => /change-password|frontdesk/.test(String(u)), { timeout: 15000 });
    if (!page.url().includes('change-password')) throw new Error('not forced to change password: ' + page.url());
    // try to escape to frontdesk -> must bounce back
    await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    S.bounced = page.url().includes('change-password');
    await shot('02-bat-buoc-doi-mat-khau');
    await page.fill('#current-password', 'ChangeMe@123');
    await page.fill('#new-password', NEWPW);
    await page.fill('#confirm-password', NEWPW);
    await page.click('button[type=submit]');
    await page.waitForURL((u) => !String(u).includes('change-password'), { timeout: 15000 });
    console.log('bounced back to change-password when skipping:', S.bounced);
    if (!S.bounced) throw new Error('could navigate away without changing password');
  });

  // 2. Frontdesk board + load timing
  await run('frontdesk-timing', async () => {
    const times = [];
    for (let i = 0; i < 4; i++) {
      const t0 = Date.now();
      await page.goto(`${BASE}/frontdesk`, { waitUntil: 'domcontentloaded' });
      await page.getByTestId('board-grid').first().waitFor({ timeout: 20000 });
      await page.locator('[data-testid^="board-cell-"], [data-testid^="board-row-"]').first().waitFor({ timeout: 20000 }).catch(() => {});
      times.push(Date.now() - t0);
    }
    S.boardTimes = times; console.log('frontdesk load ms', times.join(','));
    await shot('03-tien-sanh-1440');
  });

  // 3. Booking -> assign -> check-in
  await run('booking-assign-checkin', async () => {
    const r = await createIndividual(d2, 'Pham Van Nghiem Thu M4');
    S.A = r; console.log('A', r.code);
    await page.goto(`${BASE}/reservations/${r.id}`, { waitUntil: 'networkidle' });
    await shot('04-dat-phong-moi-chua-gan');
    const a = await assignConfirmCheckin(r.id); Object.assign(S.A, a);
    await shot('05-gan-phong-tu-dong');
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-checkin-0').click();
    if (await page.getByTestId('dirty-room-warning-dialog').isVisible({ timeout: 1500 }).catch(() => false)) await page.getByTestId('dirty-warning-confirm').click();
    await page.getByTestId('room-status-badge-0').filter({ hasText: 'Đang ở' }).waitFor({ timeout: 10000 });
    await shot('06-nhan-phong-xong');
    console.log('A room', a.number);
  });

  // 4. Deposit 500k
  await run('deposit', async () => {
    await page.goto(`${BASE}/payments/${S.A.id}`, { waitUntil: 'networkidle' });
    await page.getByTestId('folio-collect-deposit-btn').click();
    const dlg = page.getByTestId('collect-deposit-dialog');
    await dlg.waitFor();
    await dlg.getByTestId('collect-deposit-amount-vnd').fill('500000');
    await dlg.getByTestId('collect-deposit-submit').click();
    await dlg.waitFor({ state: 'hidden', timeout: 10000 });
    await page.getByTestId('folio-tab-deposits').click();
    const t = await page.locator('[data-testid^="folio-deposit-row-"]').first().textContent();
    if (!t.includes('500.000')) throw new Error('deposit row ' + t);
    await shot('07-thu-coc-500k');
  });

  // 5. Payment 1: night 1 = 1.090.000; pay 1.000.000 VND + 20 USD (=500.000) -> overpay 410.000 => credit #45
  await run('payment-vnd-usd-overpay', async () => {
    await page.getByTestId('folio-tab-charges').click();
    const nights = page.locator('[data-testid^="folio-night-checkbox-"]');
    await nights.first().click();
    S.night1Due = (await page.getByTestId('invoice-total-due').textContent()).trim();
    await page.getByTestId('payment-vnd-input-0').fill('1000000');
    await page.getByTestId('add-payment-row-btn').click();
    await page.getByRole('combobox', { name: 'Tiền tệ #2' }).click();
    await page.getByRole('option', { name: 'USD' }).click();
    await page.getByTestId('payment-usd-input-1').fill('20');
    await page.waitForTimeout(600);
    S.conv = (await page.getByTestId('payment-usd-converted-1').textContent()).trim();
    S.paid1 = (await page.getByTestId('invoice-payments-total').textContent()).trim();
    console.log('due', S.night1Due, 'usd->', S.conv, 'paid', S.paid1);
    await shot('08-thanh-toan-vnd-usd-tra-thua', { full: true });
    await page.getByTestId('submit-invoice-btn').click();
    await page.getByTestId('invoice-created-banner').waitFor({ timeout: 10000 });
    await nights.first().waitFor({ state: 'attached' });
    await page.waitForFunction(() => document.querySelector('[data-testid^="folio-night-checkbox-"]')?.hasAttribute('disabled'), null, { timeout: 10000 }).catch(() => {});
    if (!S.paid1.includes('1.500.000')) throw new Error('paid total ' + S.paid1);
  });

  // 6. Payment 2: night 2 - deposit 500k - credit 410k = 180.000
  await run('payment-credit-deposit', async () => {
    await page.locator('[data-testid^="folio-night-checkbox-"]:not(:disabled)').first().click();
    await page.getByTestId('folio-tab-deposits').click();
    await page.locator('[data-testid^="apply-deposit-max-"]').first().click();
    await page.getByTestId('folio-tab-charges').click();
    await page.waitForTimeout(600);
    S.credit = (await page.getByTestId('invoice-prior-balance-offset').textContent().catch(() => '?')).trim();
    S.due2 = (await page.getByTestId('invoice-total-due').textContent()).trim();
    console.log('credit', S.credit, 'due2', S.due2);
    await shot('09-thanh-toan-tru-coc-va-tin-dung', { full: true });
    if (!S.credit.includes('410.000') || !S.due2.includes('180.000')) throw new Error(`credit ${S.credit} due ${S.due2}`);
    await page.getByTestId('payment-fill-exact-0').click();
    await page.getByTestId('submit-invoice-btn').click();
    await page.getByTestId('folio-header-remaining-badge').filter({ hasText: '0 ₫' }).waitFor({ timeout: 10000 });
    await page.getByTestId('folio-tab-invoices').click().catch(() => {});
    await shot('10-da-thanh-toan-du');
  });

  // 7. Check-out
  await run('checkout', async () => {
    await page.goto(`${BASE}/reservations/${S.A.id}`, { waitUntil: 'networkidle' });
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-checkout-0').click();
    await page.getByTestId('room-status-badge-0').filter({ hasText: 'Đã trả phòng' }).waitFor({ timeout: 10000 });
    await shot('11-tra-phong-xong');
  });

  // 8. Housekeeping: room dirty after checkout -> clean
  await run('housekeeping', async () => {
    await page.goto(`${BASE}/housekeeping`, { waitUntil: 'networkidle' });
    const btn = page.getByTestId(`hk-quick-clean-${S.A.number}`);
    await btn.waitFor({ timeout: 10000 });
    await shot('12-buong-phong-phong-ban');
    await btn.click();
    await btn.waitFor({ state: 'hidden', timeout: 10000 });
    await shot('13-buong-phong-da-don');
  });

  // 9. Overpaid checkout warning (#43): 1 night, pay 1.500.000 for 1.090.000
  await run('overpaid-checkout', async () => {
    const r = await createIndividual(d1, 'Tran Thi Tra Thua');
    S.B = r; Object.assign(S.B, await assignConfirmCheckin(r.id));
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-checkin-0').click();
    if (await page.getByTestId('dirty-room-warning-dialog').isVisible({ timeout: 1500 }).catch(() => false)) await page.getByTestId('dirty-warning-confirm').click();
    await page.getByTestId('room-status-badge-0').filter({ hasText: 'Đang ở' }).waitFor({ timeout: 10000 });
    await page.goto(`${BASE}/payments/${r.id}`, { waitUntil: 'networkidle' });
    await page.getByTestId('folio-tab-charges').click();
    await page.locator('[data-testid^="folio-night-checkbox-"]').first().click();
    await page.getByTestId('payment-vnd-input-0').fill('1500000');
    await page.getByTestId('submit-invoice-btn').click();
    await page.getByTestId('invoice-created-banner').waitFor({ timeout: 10000 });
    await page.getByTestId('folio-overpayment-warning').waitFor({ timeout: 10000 });
    S.folioWarn = (await page.getByTestId('folio-overpayment-warning').textContent()).replace(/\s+/g, ' ').trim();
    await shot('14-folio-canh-bao-tra-thua');
    await page.goto(`${BASE}/check-out`, { waitUntil: 'networkidle' });
    await page.getByTestId('checkout-overpayment-warning').waitFor({ timeout: 10000 });
    S.coWarn = (await page.getByTestId('checkout-overpayment-warning').textContent()).replace(/\s+/g, ' ').trim();
    await shot('15-tra-phong-canh-bao-hoan-tien');
    await page.getByTestId(`checkout-row-btn-${S.B.rid}`).click();
    await page.waitForTimeout(2500);
    const st = await api('GET', `/reservations/${r.id}`);
    S.Bstatus = st.body.rooms[0].status;
    await page.getByTestId('checkout-overpaid-completed-warning').waitFor({ timeout: 8000 }).catch(() => {});
    await shot('16-tra-phong-xong-nhac-hoan-tien');
    console.log('folio warn:', S.folioWarn, '| checkout warn:', S.coWarn, '| status', S.Bstatus);
    if (S.Bstatus !== 'CHECKED_OUT') throw new Error('overpaid checkout not allowed: ' + S.Bstatus);
  });

  // 10. Reports with today's data
  await run('reports', async () => {
    await page.goto(`${BASE}/reports/cashier?date=${today}`, { waitUntil: 'networkidle' });
    await page.getByTestId('cashier-report-body').waitFor({ timeout: 15000 });
    const pay = await page.getByTestId('cashier-section-payments').textContent();
    if (!pay.includes(S.A.code) || !pay.includes('20.00')) throw new Error('cashier missing A/USD');
    await shot('17-bao-cao-thu-ngan', { full: true });
    const t0 = Date.now();
    await page.goto(`${BASE}/reports/stay-list?from=${vnDate(-30)}&to=${d2}`, { waitUntil: 'networkidle' });
    S.stayListMs = Date.now() - t0;
    await shot('18-bao-cao-danh-sach-dat-phong', { full: false });
    await page.goto(`${BASE}/reports/occupancy?from=${today}&to=${today}`, { waitUntil: 'networkidle' });
    await shot('19-bao-cao-cong-suat');
    // export every report (API) Excel + PDF
    const slugs = ['cashier', 'room-status-daily', 'monthly-bookings-by-company', 'front-desk-room-revenue', 'daily-revenue', 'stay-list', 'guests-in-house', 'occupancy', 'company-debt'];
    S.exports = [];
    for (const s of slugs) {
      for (const fmt of ['xlsx', 'pdf']) {
        const q = s === 'cashier' ? `date=${today}` : s === 'monthly-bookings-by-company' ? `month=${today.slice(0, 7)}` : s === 'occupancy' ? `from=${today}&to=${d2}&groupBy=day` : `from=${today}&to=${d2}`;
        const r = await page.request.fetch(`${API}/reports/${s}?${q}&format=${fmt}`, { headers: { origin: BASE } });
        S.exports.push(`${s}.${fmt}:${r.status()}:${(await r.body()).length}`);
      }
    }
    console.log('exports', S.exports.join(' '));
  });

  // 11. Flags off: /invoices, /residence -> 404 ; /dev/ui in production
  await run('flags-off', async () => {
    for (const [p, n] of [['/invoices', '20-hoa-don-404'], ['/residence', '21-khai-bao-luu-tru-404']]) {
      const resp = await page.goto(`${BASE}${p}`, { waitUntil: 'networkidle' });
      const body = await page.locator('body').textContent();
      console.log(p, 'http', resp.status(), /404|không tìm thấy|Không tìm thấy/i.test(body) ? 'shows 404' : 'NO 404 TEXT');
      await shot(n);
      if (!/404|không tìm thấy/i.test(body)) throw new Error(p + ' not 404');
    }
    const resp = await page.goto(`${BASE}/dev/ui`, { waitUntil: 'networkidle' });
    S.devUi = `${resp.status()} ${(await page.title())}`;
    console.log('/dev/ui', S.devUi);
  });

  // 12. Tablet 1024x768
  await run('tablet', async () => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
    await shot('30-tablet-tien-sanh');
    await page.goto(`${BASE}/check-in`, { waitUntil: 'networkidle' });
    await shot('31-tablet-nhan-phong');
    await page.goto(`${BASE}/reservations/new?kind=individual&from=${today}&to=${d1}`, { waitUntil: 'networkidle' });
    await page.getByTestId('tab-guests').click();
    await page.getByTestId('guest-fullname-0').fill('Nhap Khach Tablet').catch(() => {});
    await shot('32-tablet-nhap-khach');
    await page.goto(`${BASE}/housekeeping`, { waitUntil: 'networkidle' });
    await shot('33-tablet-buong-phong');
    S.tabletOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  });

  // 13. Phone 390x844
  await run('phone', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
    await shot('40-dien-thoai-tien-sanh');
    await page.getByTestId('mobile-menu-trigger').click();
    await shot('41-dien-thoai-menu');
    await page.keyboard.press('Escape');
    await page.goto(`${BASE}/check-out`, { waitUntil: 'networkidle' });
    await shot('42-dien-thoai-tra-phong');
    await page.goto(`${BASE}/reports/cashier?date=${today}`, { waitUntil: 'networkidle' });
    await shot('43-dien-thoai-bao-cao-thu-ngan');
    S.phoneOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  // 14. PWA: manifest + service worker + installability
  await run('pwa', async () => {
    await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
    const m = await (await page.request.get(`${BASE}/manifest.webmanifest`)).json();
    S.manifest = { name: m.name, short_name: m.short_name, display: m.display, start_url: m.start_url, icons: (m.icons || []).map((i) => i.sizes + (i.purpose ? '/' + i.purpose : '')).join(',') };
    S.sw = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return r ? { scope: r.scope, active: !!r.active } : null; });
    const cdp = await ctx.newCDPSession(page);
    const inst = await cdp.send('Page.getInstallabilityErrors').catch((e) => ({ err: e.message }));
    S.installErrors = inst.installabilityErrors ?? inst;
    console.log('manifest', JSON.stringify(S.manifest), 'sw', JSON.stringify(S.sw), 'installErrors', JSON.stringify(S.installErrors));
    if (!S.sw) throw new Error('no service worker');
  });

  console.log('\n=== RESULTS ===\n' + JSON.stringify(results, null, 1));
  console.log('=== STATE ===\n' + JSON.stringify(S, null, 1));
  console.log('=== NET FAIL ===\n' + net.join('\n'));
  console.log('=== CONSOLE/PAGE ERRORS ===\n' + errors.slice(0, 30).join('\n'));
  await browser.close();
})();
