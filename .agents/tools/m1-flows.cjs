const { chromium } = require('D:/IT/JOB/web/tanphuongnam/node_modules/playwright');
const OUT = 'C:/Users/Administratior/AppData/Local/Temp/claude/3f2608205336ba93/14f66e83-e568-4c55-ab85-2bef5ae9d93c/scratchpad';
const BASE = 'http://localhost:3001';
const STEP = process.env.STEP || 'all';
const results = {};
const errors = [];
const net = [];

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: process.env.SW || 'allow' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`[${page.url()}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' || /zod|ZodError|parse/i.test(m.text())) errors.push(`[${page.url()}] console.${m.type()}: ${m.text().slice(0, 600)}`); });
  page.on('response', async (r) => {
    const u = r.url();
    if (u.includes(':4001/')) {
      const line = `${r.request().method()} ${u.replace('http://localhost:4001/api/v1', '')} -> ${r.status()}`;
      if (r.status() >= 400) {
        let body = ''; try { body = (await r.text()).slice(0, 500); } catch {}
        net.push(`FAIL ${line} ${body}`);
        if (r.request().postData()) net.push(`   req: ${r.request().postData().slice(0, 1500)}`);
      } else net.push(line);
    }
  });
  page.on('requestfailed', (r) => net.push(`REQFAILED ${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  const shot = async (n) => { await page.waitForTimeout(800); await page.screenshot({ path: `${OUT}/${n}.png`, fullPage: true }); console.log('shot', n); };
  const step = async (name, fn) => { try { await fn(); results[name] = 'PASS'; } catch (e) { results[name] = 'FAIL: ' + e.message.split('\n')[0].slice(0, 300); await shot(`${name}-FAIL`).catch(() => {}); } console.log(name, results[name]); };

  await step('1-login-board', async () => {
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
    const segs = await page.locator('[data-testid^="board-segment"], [data-segment-id], [data-testid*="segment"]').count();
    console.log('rows', rows, 'segments', segs);
    await shot('01-frontdesk-board');
    if (rows !== 44) throw new Error(`rows=${rows} (expected 44)`);
  });

  let wCode = null;
  await step('2-individual', async () => {
    const row = page.locator('[data-testid^="board-row-"]').nth(5);
    const rowId = await row.getAttribute('data-testid');
    const cells = row.locator('[data-occupied="false"]');
    const n = await cells.count();
    if (n < 6) throw new Error('not enough empty cells in ' + rowId);
    const a = await cells.nth(2).boundingBox(), b = await cells.nth(3).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await page.mouse.up();
    await page.waitForURL(/\/reservations\/new/, { timeout: 10000 });
    console.log('url', page.url(), rowId);
    await page.waitForLoadState('networkidle');
    await shot('02a-individual-prefilled');
    await page.getByTestId('submit-individual-reservation').click();
    await page.getByTestId('add-guest-button').click({ timeout: 5000 }).catch(() => {});
    await page.getByTestId('guest-fullname-0').fill('Le Van Test');
    await page.getByTestId('guest-rep-checkbox-0').click().catch(() => {});
    await shot('02b-individual-guest');
    await page.getByTestId('submit-individual-reservation').click();
    await page.waitForURL(/\/frontdesk$/, { timeout: 15000 });
    const t = await page.getByText(/W\d+/).first().textContent({ timeout: 8000 });
    wCode = (t.match(/W\d+/) || [])[0];
    console.log('toast', t);
    await page.waitForLoadState('networkidle');
    await shot('02c-board-after-individual');
    const has = await row.textContent();
    if (!has.includes('Le Van Test')) throw new Error('board row does not show new booking guest name');
  });

  let bCode = null;
  await step('3-group', async () => {
    await page.goto(`${BASE}/reservations/new?kind=group`, { waitUntil: 'networkidle' });
    await page.getByTestId('group-name-input').fill('Doan Kiem Thu M1');
    await shot('03a-group-info');
    await page.getByTestId('group-tab-rooms').click();
    await page.getByTestId('add-group-line-button').click();
    const line1 = page.getByTestId('group-line-1');
    if (await line1.count()) {
      // try selecting a different room class for line 1
      const cb = line1.getByRole('combobox').first();
      if (await cb.count()) { await cb.click(); await page.getByRole('option').nth(1).click().catch(() => {}); }
    }
    await page.getByTestId('group-line-0').getByRole('button', { name: 'Tăng' }).first().click();
    console.log('total rooms', await page.getByTestId('group-summary-total-rooms').textContent());
    await shot('03b-group-rooms');
    await page.getByTestId('submit-group-reservation').click();
    await page.waitForURL(/\/frontdesk$/, { timeout: 15000 });
    const t = await page.getByText(/B\d+/).first().textContent({ timeout: 8000 });
    bCode = (t.match(/B\d+/) || [])[0];
    console.log('group toast', t);
  });

  await step('3b-group-detail-autoassign', async () => {
    if (!bCode) throw new Error('no group code');
    await page.goto(`${BASE}/reservations`, { waitUntil: 'networkidle' });
    await page.getByTestId('search-code-input').fill(bCode);
    await page.getByTestId('search-submit-button').click();
    await page.waitForLoadState('networkidle');
    await page.getByRole('link', { name: bCode }).first().click();
    await page.waitForURL(/\/reservations\/[^/]+$/, { timeout: 10000 });
    await page.waitForLoadState('networkidle');
    await shot('03c-group-detail');
    await page.getByTestId('detail-tab-assign').click();
    await shot('03d-group-assign-before');
    await page.getByTestId('auto-assign-button').click();
    await page.getByTestId('all-assigned-banner').waitFor({ timeout: 10000 });
    await shot('03e-group-assign-after');
  });

  await step('4a-search-filters', async () => {
    await page.goto(`${BASE}/reservations`, { waitUntil: 'networkidle' });
    await page.getByTestId('search-total-badge').waitFor({ timeout: 10000 });
    console.log('badge', await page.getByTestId('search-total-badge').textContent());
    await shot('04a-search-default');
    await page.getByTestId('search-code-input').fill(wCode || 'W');
    await page.getByTestId('search-submit-button').click();
    await page.waitForLoadState('networkidle');
    console.log('badge after code', await page.getByTestId('search-total-badge').textContent());
    await shot('04b-search-code');
  });

  await step('4b-availability', async () => {
    await page.getByTestId('open-availability-dialog').click();
    await page.getByTestId('availability-dialog').waitFor({ timeout: 10000 });
    await page.waitForLoadState('networkidle');
    await shot('04c-availability-dialog');
    await page.keyboard.press('Escape');
    await page.goto(`${BASE}/availability`, { waitUntil: 'networkidle' });
    await shot('04d-availability-page');
  });

  await step('4c-rates', async () => {
    await page.goto(`${BASE}/rates`, { waitUntil: 'networkidle' });
    const row = page.locator('[data-testid^="rate-row-"]').first();
    await row.waitFor({ timeout: 10000 });
    const code = (await row.getAttribute('data-testid')).replace('rate-row-', '');
    console.log('rate class', code, await page.getByTestId(`rate-vnd-value-${code}`).textContent());
    await shot('04e-rates');
    await page.getByTestId(`edit-rate-${code}`).click();
    await page.getByTestId(`rate-vnd-input-${code}`).fill('1150000');
    await page.getByTestId(`rate-usd-input-${code}`).fill('48.00');
    await page.getByTestId(`save-rate-${code}`).click();
    await page.getByTestId('confirm-rate-dialog').waitFor({ timeout: 5000 });
    await shot('04f-rate-confirm');
    await page.getByTestId('confirm-rate-submit').click();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    const v = await page.getByTestId(`rate-vnd-value-${code}`).textContent();
    console.log('after', v);
    await shot('04g-rate-saved');
    if (!v.includes('1.150.000')) throw new Error('rate not updated: ' + v);
  });

  console.log('\nRESULTS', JSON.stringify(results, null, 1));
  console.log('\nERRORS\n' + errors.join('\n'));
  console.log('\nNET\n' + net.join('\n'));
  await browser.close();
})();
