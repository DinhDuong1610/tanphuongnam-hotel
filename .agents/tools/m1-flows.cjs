// M1 acceptance flows (real API, no MSW). Screenshots -> docs/reports/M1/<nn>-<name>.png
// Env: BASE (default http://localhost:3001), API (default http://localhost:4001/api/v1),
//      SW (service workers: allow|block, default allow), PW (login password), OUT (screenshot dir).
const { chromium } = require('D:/IT/JOB/web/tanphuongnam/node_modules/playwright');
const OUT = process.env.OUT || 'D:/IT/JOB/web/tanphuongnam/docs/reports/M1';
const BASE = process.env.BASE || 'http://localhost:3001';
const API = process.env.API || 'http://localhost:4001/api/v1';
const results = {};
const errors = [];
const net = [];
let lastIndividualBody = null;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: process.env.SW || 'allow', locale: 'vi-VN' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${page.url()}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || /zod|ZodError/i.test(m.text())) errors.push(`[${page.url()}] console.${m.type()}: ${m.text().slice(0, 400)}`); });
  page.on('response', async (r) => {
    const u = r.url();
    if (u.startsWith(API)) {
      const line = `${r.request().method()} ${u.replace(API, '')} -> ${r.status()}`;
      if (u.endsWith('/reservations/individual') && r.status() < 300 && !lastIndividualBody) lastIndividualBody = r.request().postData();
      if (r.status() >= 400) {
        let body = ''; try { body = (await r.text()).slice(0, 400); } catch {}
        net.push(`FAIL ${line} ${body}`);
      } else if (r.request().method() !== 'GET') net.push(line);
    }
  });
  const shot = async (n, opts = {}) => { await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}/${n}.png`, fullPage: opts.full ?? false }); console.log('shot', n); };
  const step = async (name, fn) => { try { await fn(); results[name] = 'PASS'; } catch (e) { results[name] = 'FAIL: ' + e.message.split('\n')[0].slice(0, 300); await shot(`zz-${name}-FAIL`).catch(() => {}); } console.log(name, results[name]); };
  const openByCode = async (code) => {
    await page.goto(`${BASE}/reservations`, { waitUntil: 'networkidle' });
    await page.getByTestId('search-code-input').fill(code);
    await page.getByTestId('search-submit-button').click();
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: code }).first().click();
    await page.waitForURL(/\/reservations\/[0-9a-f-]{36}/, { timeout: 10000 });
    await page.waitForLoadState('networkidle');
  };

  await step('login-board', async () => {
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
    await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
    await page.getByTestId('board-grid').waitFor({ timeout: 15000 });
    const rows = await page.locator('[data-testid^="board-row-"]').count();
    console.log('rows', rows);
    await shot('01-tien-sanh-so-do');
    if (rows !== 44) throw new Error(`rows=${rows} (expected 44)`);
    await page.setViewportSize({ width: 1024, height: 768 });
    await shot('02-tien-sanh-tablet');
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  let wCode = null; let newUrl = null;
  await step('individual-create', async () => {
    const row = page.locator('[data-testid^="board-row-"]').nth(5);
    const cells = row.locator('[data-occupied="false"]');
    if ((await cells.count()) < 6) throw new Error('not enough empty cells');
    const a = await cells.nth(2).boundingBox(), b = await cells.nth(3).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await page.mouse.up();
    await page.waitForURL(/\/reservations\/new/, { timeout: 10000 });
    newUrl = page.url(); console.log('url', newUrl);
    await page.waitForLoadState('networkidle');
    await shot('03-dat-le-keo-o-trong');
    await page.getByTestId('submit-individual-reservation').click();
    await page.getByTestId('add-guest-button').click({ timeout: 5000 }).catch(() => {});
    await page.getByTestId('guest-fullname-0').fill('Le Van Test');
    await page.getByTestId('guest-rep-checkbox-0').click().catch(() => {});
    await shot('04-dat-le-nhap-khach');
    await page.getByTestId('submit-individual-reservation').click();
    await page.waitForURL(/\/frontdesk$/, { timeout: 15000 });
    const t = await page.getByText(/W\d{6}/).first().textContent({ timeout: 8000 });
    wCode = (t.match(/W\d{6}/) || [])[0]; console.log('toast', t);
    await page.waitForLoadState('networkidle');
    await shot('05-tien-sanh-sau-dat-le');
    if (!(await row.textContent()).includes('Le Van Test')) throw new Error('board row does not show guest');
  });

  await step('overlap-blocked', async () => {
    if (!newUrl || !lastIndividualBody) throw new Error('no prefilled url / captured body');
    // (a) open the form on the room+dates just booked -> form warns and clears the room (cannot pick an occupied room)
    await page.goto(newUrl, { waitUntil: 'networkidle' });
    await page.getByTestId('prefill-room-warning').waitFor({ timeout: 10000 });
    console.log('prefill warning:', await page.getByTestId('prefill-room-warning').textContent());
    await shot('06-chan-trung-phong-canh-bao-phong-da-dat');
    // (b) race: form open on a FREE period of the same room, someone else books it first -> submit must get 409 + Vietnamese message
    const u = new URL(newUrl);
    const shift = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    const from = u.searchParams.get('from'), to = u.searchParams.get('to');
    const from2 = shift(from, 5), to2 = shift(to, 5);
    u.searchParams.set('from', from2); u.searchParams.set('to', to2);
    await page.goto(u.toString(), { waitUntil: 'networkidle' });
    await page.getByTestId('submit-individual-reservation').click();
    await page.getByTestId('add-guest-button').click({ timeout: 5000 }).catch(() => {});
    await page.getByTestId('guest-fullname-0').fill('Khach Trung Phong');
    await page.getByTestId('guest-rep-checkbox-0').click().catch(() => {});
    const body = lastIndividualBody.split(from).join(from2).split(to).join(to2).replace('Le Van Test', 'Khach Dat Truoc');
    const res = await page.request.post(`${API}/reservations/individual`, { data: JSON.parse(body), headers: { origin: BASE } });
    console.log('competing booking status', res.status());
    if (res.status() !== 201) throw new Error('competing booking failed: ' + (await res.text()).slice(0, 200));
    await page.getByTestId('submit-individual-reservation').click();
    await page.getByTestId('reservation-submit-error').waitFor({ timeout: 10000 });
    const msg = await page.getByTestId('reservation-submit-error').textContent();
    console.log('overlap ui msg:', msg);
    await shot('06b-chan-trung-phong-loi-409');
    if (page.url().endsWith('/frontdesk')) throw new Error('duplicate booking was ACCEPTED');
    // (c) API with explicit occupied room
    const res2 = await page.request.post(`${API}/reservations/individual`, { data: JSON.parse(lastIndividualBody), headers: { origin: BASE } });
    console.log('API overlap status', res2.status(), (await res2.text()).slice(0, 200));
    if (res2.status() !== 409) throw new Error('API did not return 409');
  });

  await step('guest-search-lookup', async () => {
    await page.goto(`${BASE}/reservations/new`, { waitUntil: 'networkidle' });
    await page.getByTestId('tab-guests').click();
    await page.getByTestId('guest-search-input').fill('Le Van');
    await page.getByTestId('guest-search-results').getByText('Le Van Test').first().waitFor({ timeout: 10000 });
    await shot('07-tim-ho-so-khach-cu');
    await page.locator('[data-testid^="pick-guest-"]').first().click();
    await page.waitForTimeout(500);
    const v = await page.getByTestId('guest-fullname-0').inputValue().catch(() => '');
    console.log('picked guest name', v);
    await shot('08-chon-ho-so-khach-cu');
    if (!v.includes('Le Van Test')) throw new Error('picked guest not filled: ' + v);
  });

  await step('individual-edit', async () => {
    if (!wCode) throw new Error('no W code');
    await openByCode(wCode);
    await shot('09-chi-tiet-dat-le');
    await page.fill('#det-booker-name', 'Nguyen Thi Dat Phong');
    await page.fill('#det-booker-phone', '0909123456');
    await page.fill('#det-note', 'Khach yeu cau phong tang cao (sua kiem thu M1)');
    await page.getByRole('button', { name: /Lưu/ }).first().click();
    await page.waitForTimeout(1500);
    await shot('10-sua-dat-le-luu-thong-tin');
    await page.getByTestId('detail-tab-guests').click();
    await page.getByTestId('add-guest-button').click();
    const last = (await page.locator('[data-testid^="guest-row-"]').count()) - 1;
    await page.getByTestId(`guest-fullname-${last}`).fill('Tran Thi Khach Hai');
    await page.getByTestId('detail-save-guests').click();
    await page.waitForTimeout(1500);
    await shot('11-sua-dat-le-them-khach');
    await page.reload({ waitUntil: 'networkidle' });
    if ((await page.locator('#det-note').inputValue()) !== 'Khach yeu cau phong tang cao (sua kiem thu M1)') throw new Error('note not persisted');
  });

  await step('noshow-revert', async () => {
    await page.getByTestId('detail-tab-stay').click();
    if (!(await page.getByTestId('room-noshow-0').count())) {
      await page.getByTestId('detail-confirm-button').click();
      await page.waitForTimeout(1500);
    }
    await page.getByTestId('room-noshow-0').click({ timeout: 8000 });
    await page.waitForTimeout(1500);
    console.log('badge after noshow', await page.getByTestId('room-status-badge-0').textContent());
    await shot('12-danh-dau-no-show');
    await page.getByRole('button', { name: /Hoàn tác No-show/ }).click();
    await page.waitForTimeout(1500);
    console.log('badge after revert', await page.getByTestId('room-status-badge-0').textContent());
    await shot('13-hoan-tac-no-show');
  });

  let bCode = null;
  await step('group-create', async () => {
    await page.goto(`${BASE}/reservations/new?kind=group`, { waitUntil: 'networkidle' });
    await page.getByTestId('group-name-input').fill('Doan Kiem Thu M1');
    await shot('14-dat-doan-thong-tin');
    await page.getByTestId('group-tab-rooms').click();
    await page.getByTestId('add-group-line-button').click();
    const line1 = page.getByTestId('group-line-1');
    if (await line1.count()) {
      const cb = line1.getByRole('combobox').first();
      if (await cb.count()) { await cb.click(); await page.getByRole('option').nth(1).click().catch(() => {}); }
    }
    await page.getByTestId('group-line-0').getByRole('button', { name: 'Tăng' }).first().click();
    console.log('total rooms', await page.getByTestId('group-summary-total-rooms').textContent());
    await shot('15-dat-doan-chon-hang-phong');
    await page.getByTestId('submit-group-reservation').click();
    await page.waitForURL(/\/frontdesk$/, { timeout: 15000 });
    const t = await page.getByText(/B\d{6}/).first().textContent({ timeout: 8000 });
    bCode = (t.match(/B\d{6}/) || [])[0]; console.log('group toast', t);
  });

  await step('group-assign', async () => {
    if (!bCode) throw new Error('no group code');
    await openByCode(bCode);
    await shot('16-chi-tiet-doan');
    await page.getByTestId('detail-tab-assign').click();
    await shot('17-gan-phong-truoc');
    await page.getByTestId('auto-assign-button').click();
    await page.getByTestId('all-assigned-banner').waitFor({ timeout: 10000 });
    await shot('18-gan-phong-tu-dong');
  });

  await step('search-availability', async () => {
    await page.goto(`${BASE}/reservations`, { waitUntil: 'networkidle' });
    await page.getByTestId('search-total-badge').waitFor({ timeout: 10000 });
    console.log('badge', await page.getByTestId('search-total-badge').textContent());
    await shot('19-tim-kiem-dat-phong');
    await page.getByTestId('search-code-input').fill(bCode || 'B');
    await page.getByTestId('search-submit-button').click();
    await page.waitForLoadState('networkidle');
    console.log('badge after code', await page.getByTestId('search-total-badge').textContent());
    await shot('20-tim-kiem-theo-ma');
    await page.goto(`${BASE}/availability`, { waitUntil: 'networkidle' });
    await shot('21-tim-phong-trong');
  });

  await step('group-cancel', async () => {
    if (!bCode) throw new Error('no group code');
    await openByCode(bCode);
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-cancel-0').click();
    await page.fill('#cancel-room-reason', 'Khach giam 1 phong');
    await shot('22-huy-phong-hoi-xac-nhan');
    await page.getByTestId('confirm-cancel-room').click();
    await page.waitForTimeout(1500);
    console.log('badge room0 after cancel', await page.getByTestId('room-status-badge-0').textContent());
    await shot('23-huy-mot-phong-cua-doan');
    await page.getByTestId('detail-cancel-button').click();
    await page.fill('#cancel-res-reason', 'Doan huy tour');
    await page.getByTestId('confirm-cancel-reservation').click();
    await page.waitForTimeout(1500);
    await shot('24-huy-ca-doan');
    await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
    await shot('25-tien-sanh-sau-huy-doan');
  });

  await step('rates', async () => {
    await page.goto(`${BASE}/rates`, { waitUntil: 'networkidle' });
    const row = page.locator('[data-testid^="rate-row-"]').first();
    await row.waitFor({ timeout: 10000 });
    const code = (await row.getAttribute('data-testid')).replace('rate-row-', '');
    await shot('26-gia-hang-phong');
    await page.getByTestId(`edit-rate-${code}`).click();
    await page.getByTestId(`rate-vnd-input-${code}`).fill('1150000');
    await page.getByTestId(`rate-usd-input-${code}`).fill('48.00');
    await page.getByTestId(`save-rate-${code}`).click();
    await page.getByTestId('confirm-rate-dialog').waitFor({ timeout: 5000 });
    await shot('27-sua-gia-hoi-xac-nhan');
    await page.getByTestId('confirm-rate-submit').click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    const v = await page.getByTestId(`rate-vnd-value-${code}`).textContent();
    await shot('28-sua-gia-da-luu');
    if (!v.includes('1.150.000')) throw new Error('rate not updated: ' + v);
  });

  const sw = await page.evaluate(async () => (navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : -1));
  console.log('service worker registrations', sw);
  console.log('\nRESULTS', JSON.stringify(results, null, 1));
  console.log('\nERRORS\n' + errors.join('\n'));
  console.log('\nNET\n' + net.join('\n'));
  await browser.close();
})();
