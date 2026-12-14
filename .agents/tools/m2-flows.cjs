// M2 acceptance flows (real API, no MSW). Screenshots -> docs/reports/M2/<nn>-<name>.png
// Flow: đặt phòng -> nhận phòng -> thu cọc -> thanh toán (VND + USD, trừ cọc) -> trả phòng -> buồng phòng; + đoàn, khôi phục,
// chuyển phòng, đổi giá từ ngày X, chuyển thanh toán, phiếu chi, bản in.
// Env: BASE (default http://localhost:3001), API (default http://localhost:4001/api/v1), PW, OUT, ONLY (comma list of steps).
const { chromium } = require('D:/IT/JOB/web/tanphuongnam/node_modules/playwright');
const OUT = process.env.OUT || 'D:/IT/JOB/web/tanphuongnam/docs/reports/M2';
const BASE = process.env.BASE || 'http://localhost:3001';
const API = process.env.API || 'http://localhost:4001/api/v1';
const results = {};
const errors = [];
const net = [];
const S = {}; // shared state

const vnDate = (offset = 0) => {
  const d = new Date(Date.now() + 7 * 3600e3);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

(async () => {
  require('fs').mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'vi-VN' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(`[${page.url()}] pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${page.url()}] console.${m.type()}: ${m.text().slice(0, 300)}`); });
  page.on('response', async (r) => {
    const u = r.url();
    if (u.startsWith(API)) {
      const line = `${r.request().method()} ${u.replace(API, '')} -> ${r.status()}`;
      if (r.status() >= 400) {
        let body = ''; try { body = (await r.text()).slice(0, 300); } catch {}
        net.push(`FAIL ${line} ${body}`);
      } else if (r.request().method() !== 'GET') net.push(line);
    }
  });
  const shot = async (n, opts = {}) => { await page.waitForTimeout(opts.wait ?? 800); await page.screenshot({ path: `${OUT}/${n}.png`, fullPage: opts.full ?? false }); console.log('shot', n); };
  const step = async (name, fn) => { try { await fn(); results[name] = 'PASS'; } catch (e) { results[name] = 'FAIL: ' + e.message.split('\n')[0].slice(0, 300); await shot(`zz-${name}-FAIL`).catch(() => {}); } console.log(name, results[name]); };
  const api = async (method, path, data) => {
    const r = await page.request.fetch(`${API}${path}`, { method, data, headers: { origin: BASE } });
    const txt = await r.text();
    let j = null; try { j = JSON.parse(txt); } catch {}
    return { status: r.status(), body: j ?? txt };
  };
  const pick = async (comboSel, optionText) => {
    await page.locator(comboSel).first().click();
    const opts = page.getByRole('option');
    if (optionText) await opts.filter({ hasText: optionText }).first().click();
    else await opts.first().click();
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
  const fillGuest = async (rid, name, idn) => {
    const r = await api('PATCH', `/reservation-rooms/${rid}`, { guests: [{ isRepresentative: true, guest: {
      fullName: name, gender: 'MALE', dob: '1985-05-20', nationalityIso3: 'VNM', idType: 'CCCD', idNumber: idn,
      phone: '0909000111', addressLine: '12 Nguyen Hue', ward: 'Phuong Ben Nghe', province: 'TP Ho Chi Minh' } }] });
    if (r.status >= 300) throw new Error('fill guest failed ' + r.status + ' ' + JSON.stringify(r.body).slice(0, 200));
  };
  const toast = async (re) => { try { return await page.getByText(re).first().textContent({ timeout: 8000 }); } catch { return null; } };

  const today = vnDate(0), d1 = vnDate(1), d2 = vnDate(2);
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
    console.log('free rooms', S.free.length, S.free.slice(0, 5).map((r) => r.number + '/' + r.roomClassCode).join(' '));
  });

  // ---------- 1. Đặt phòng lẻ (hôm nay -> +2) ----------
  await run('book-individual', async () => {
    const room = S.free[0]; S.roomW = room;
    await page.goto(`${BASE}/reservations/new?roomId=${room.roomId}&from=${today}&to=${d2}`, { waitUntil: 'networkidle' });
    await page.getByTestId('submit-individual-reservation').click();
    await page.getByTestId('add-guest-button').click({ timeout: 5000 }).catch(() => {});
    await page.getByTestId('guest-fullname-0').fill('Nguyen Van Nghiem Thu');
    await page.getByTestId('guest-rep-checkbox-0').click().catch(() => {});
    await page.getByTestId('submit-individual-reservation').click();
    await page.waitForURL(/\/frontdesk$/, { timeout: 15000 });
    const t = await toast(/W\d{6}/);
    S.wCode = (t.match(/W\d{6}/) || [])[0];
    console.log('W', S.wCode, 'room', room.number);
    S.wId = await openByCode(S.wCode);
    await page.getByTestId('detail-tab-stay').click();
    if (await page.getByTestId('detail-confirm-button').count()) { await page.getByTestId('detail-confirm-button').click(); await page.waitForTimeout(1500); }
    await shot('01-dat-phong-le-chi-tiet');
  });

  // ---------- 2. Đặt phòng đoàn 2 phòng + tự gán ----------
  await run('book-group', async () => {
    await page.goto(`${BASE}/reservations/new?kind=group&from=${today}&to=${d2}`, { waitUntil: 'networkidle' });
    await page.getByTestId('group-name-input').fill('Doan Nghiem Thu M2');
    await page.getByTestId('group-tab-rooms').click();
    await page.getByTestId('group-line-0').getByRole('button', { name: 'Tăng' }).first().click();
    console.log('total rooms', await page.getByTestId('group-summary-total-rooms').textContent());
    await page.getByTestId('submit-group-reservation').click();
    await page.waitForURL(/\/frontdesk$/, { timeout: 15000 });
    const t = await toast(/B\d{6}/);
    S.bCode = (t.match(/B\d{6}/) || [])[0];
    S.bId = await openByCode(S.bCode);
    await page.getByTestId('detail-tab-assign').click();
    await page.getByTestId('auto-assign-button').click();
    await page.getByTestId('all-assigned-banner').waitFor({ timeout: 10000 });
    await page.getByTestId('detail-tab-stay').click();
    if (await page.getByTestId('detail-confirm-button').count()) { await page.getByTestId('detail-confirm-button').click(); await page.waitForTimeout(1500); }
    // group guests: representative per room needed for check-in
    const res = await api('GET', `/reservations/${S.bId}`);
    S.bRooms = res.body.rooms.map((r) => ({ id: r.id, number: r.roomNumber ?? r.room?.number }));
    console.log('B', S.bCode, JSON.stringify(S.bRooms));
    await shot('02-dat-doan-chi-tiet');
  });

  // ---------- 3. Thu cọc + in phiếu cọc ----------
  await run('deposit', async () => {
    await page.goto(`${BASE}/payments/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('folio-tab-deposits').click();
    await page.getByTestId('folio-collect-deposit-btn').click();
    await page.getByTestId('collect-deposit-dialog').waitFor();
    await page.getByTestId('collect-deposit-amount-vnd').fill('500000');
    await page.getByTestId('collect-deposit-note').fill('Coc nghiem thu M2').catch(() => {});
    await shot('03-thu-coc-form');
    await page.getByTestId('collect-deposit-submit').click();
    await page.getByTestId('collect-deposit-dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForLoadState('networkidle');
    const row = page.locator('[data-testid^="folio-deposit-row-"]').first();
    await row.waitFor({ timeout: 10000 });
    S.depCode = (await row.getAttribute('data-testid')).replace('folio-deposit-row-', '');
    console.log('deposit', S.depCode);
    await shot('04-thu-coc-da-luu');
    await page.getByTestId(`print-deposit-${S.depCode}`).click();
    await page.waitForTimeout(2500);
    await shot('05-in-phieu-coc', { wait: 1500 });
    await page.keyboard.press('Escape');
    await page.goto(`${BASE}/deposits`, { waitUntil: 'networkidle' });
    await shot('06-danh-sach-dat-coc');
  });

  // ---------- 4. Nhận phòng: lẻ ----------
  await run('checkin-single', async () => {
    await page.goto(`${BASE}/check-in`, { waitUntil: 'networkidle' });
    await page.getByTestId('checkin-count-badge').waitFor({ timeout: 10000 });
    console.log('checkin count', await page.getByTestId('checkin-count-badge').textContent());
    await shot('07-danh-sach-nhan-phong');
    await page.setViewportSize({ width: 1024, height: 768 });
    await shot('07b-danh-sach-nhan-phong-tablet');
    await page.setViewportSize({ width: 1440, height: 900 });
    const res = await api('GET', `/reservations/${S.wId}`);
    S.wRid = res.body.rooms[0].id;
    // (a) guest profile missing residence-declaration fields -> check-in blocked with field list
    await page.getByTestId(`checkin-row-btn-${S.wRid}`).click();
    await page.waitForTimeout(2000);
    await shot('08a-checkin-thieu-thong-tin-khach');
    // (b) complete guest profiles (W + group rooms), then check in
    await fillGuest(S.wRid, 'Nguyen Van Nghiem Thu', '079085000001');
    for (const [i, r] of (S.bRooms || []).entries()) await fillGuest(r.id, `Tran Khach Doan ${i + 1}`, `07908500010${i}`);
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId(`checkin-row-btn-${S.wRid}`).click();
    if (await page.getByTestId('dirty-room-warning-dialog').isVisible({ timeout: 2000 }).catch(() => false)) {
      await shot('08b-canh-bao-phong-ban');
      await page.getByTestId('dirty-warning-confirm').click();
    }
    await page.waitForTimeout(2000);
    await page.waitForLoadState('networkidle');
    const st = await api('GET', `/reservations/${S.wId}`);
    console.log('W status', st.body.rooms[0].status);
    await shot('08-nhan-phong-le-xong');
    if (st.body.rooms[0].status !== 'IN_HOUSE') throw new Error('not in house: ' + st.body.rooms[0].status);
  });

  // ---------- 5. Nhận phòng đoàn (chọn nhiều phòng) ----------
  await run('checkin-group', async () => {
    await page.goto(`${BASE}/check-in`, { waitUntil: 'networkidle' });
    await page.getByTestId('checkin-group-filter').fill(S.bCode).catch(() => {});
    await page.getByTestId('checkin-apply-filter').click().catch(() => {});
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(800);
    const boxes = page.locator('tbody').getByRole('checkbox');
    const n = await boxes.count();
    console.log('group rows checkboxes', n);
    for (let i = 0; i < n; i++) await boxes.nth(i).click();
    await shot('09-nhan-phong-doan-chon-nhieu');
    await page.getByTestId('bulk-checkin-submit').click();
    if (await page.getByTestId('dirty-room-warning-dialog').isVisible({ timeout: 2000 }).catch(() => false)) await page.getByTestId('dirty-warning-confirm').click();
    await page.waitForTimeout(2500);
    await shot('10-nhan-phong-doan-ket-qua');
    const st = await api('GET', `/reservations/${S.bId}`);
    const sts = st.body.rooms.map((r) => r.status); console.log('B statuses', sts.join(','));
    if (!sts.every((s) => s === 'IN_HOUSE')) throw new Error('group not all in house: ' + sts.join(','));
  });

  // ---------- 6. Khôi phục check-in (hoàn tác) rồi nhận lại ----------
  await run('revert-checkin', async () => {
    await page.goto(`${BASE}/reservations/${S.bId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-revert-checkin-1').click();
    await page.getByTestId('stay-restore-confirm-dialog').waitFor();
    await shot('11-khoi-phuc-checkin-hoi');
    await page.getByTestId('stay-restore-confirm').click();
    await page.waitForTimeout(2000);
    await shot('12-khoi-phuc-checkin-xong');
    const st = await api('GET', `/reservations/${S.bId}`);
    console.log('after revert', st.body.rooms.map((r) => r.status).join(','));
    if (!st.body.rooms.some((r) => r.status === 'CONFIRMED')) throw new Error('revert not applied');
    await page.getByTestId('room-checkin-1').click();
    if (await page.getByTestId('dirty-room-warning-dialog').isVisible({ timeout: 2000 }).catch(() => false)) await page.getByTestId('dirty-warning-confirm').click();
    await page.waitForTimeout(2000);
    const st2 = await api('GET', `/reservations/${S.bId}`);
    console.log('after re-checkin', st2.body.rooms.map((r) => r.status).join(','));
  });

  // ---------- 7. Phiếu đăng ký (in) ----------
  await run('registration-card', async () => {
    await page.goto(`${BASE}/reservations/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-registration-card-0').click();
    await page.getByTestId('registration-card-print-dialog').waitFor();
    await page.waitForTimeout(2500);
    await shot('13-in-phieu-dang-ky');
    await page.keyboard.press('Escape');
  });

  // ---------- 8. Chuyển phòng ----------
  await run('move-room', async () => {
    await page.goto(`${BASE}/reservations/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-move-0').click();
    await page.getByTestId('move-room-dialog').waitFor();
    await pick('#move-target-room');
    await page.getByTestId('move-reason-input').fill('Khach doi phong yen tinh hon');
    await shot('14-chuyen-phong-form');
    await page.getByTestId('move-room-submit').click();
    await page.getByTestId('move-room-dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForTimeout(1500);
    await shot('15-chuyen-phong-xong');
    const st = await api('GET', `/reservations/${S.wId}`);
    S.wRoomAfterMove = st.body.rooms[0].roomNumber ?? st.body.rooms[0].room?.number;
    console.log('moved', S.roomW.number, '->', S.wRoomAfterMove);
    if (String(S.wRoomAfterMove) === String(S.roomW.number)) throw new Error('room unchanged');
  });

  // ---------- 9. Đổi giá từ ngày X ----------
  await run('reprice', async () => {
    await page.goto(`${BASE}/reservations/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-reprice-0').click();
    await page.getByTestId('reprice-from-date-dialog').waitFor();
    await page.getByTestId(`reprice-night-pill-${d1}`).click().catch(() => console.log('no pill for', d1));
    await page.getByTestId('reprice-vnd-input').fill('900000');
    await page.waitForTimeout(800);
    console.log('old', await page.getByTestId('reprice-old-total').textContent().catch(() => '?'), 'new', await page.getByTestId('reprice-new-total').textContent().catch(() => '?'));
    await shot('16-doi-gia-tu-ngay-x');
    await page.getByTestId('reprice-submit').click();
    await page.getByTestId('reprice-from-date-dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForTimeout(1500);
    await shot('17-doi-gia-xong');
  });

  // ---------- 10. Chuyển thanh toán (phòng đoàn -> bill đặt lẻ W) ----------
  await run('payment-transfer', async () => {
    await page.goto(`${BASE}/payments/${S.bId}`, { waitUntil: 'networkidle' });
    await shot('18-thanh-toan-doan');
    await page.getByTestId('folio-open-transfer-btn').click();
    await page.getByTestId('payment-transfer-dialog').waitFor();
    await page.getByTestId('transfer-target-search').fill(S.wCode);
    await page.waitForTimeout(1500);
    await pick('#tr-target-select');
    await page.getByTestId('transfer-amount-input').fill('300000');
    await shot('19-chuyen-thanh-toan-form');
    await page.getByTestId('transfer-submit-btn').click();
    await page.getByTestId('payment-transfer-dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForTimeout(1500);
    await shot('20-chuyen-thanh-toan-xong');
  });

  // ---------- 11. Chặn trả phòng khi còn nợ ----------
  await run('checkout-blocked', async () => {
    await page.goto(`${BASE}/check-out`, { waitUntil: 'networkidle' });
    await page.getByTestId('checkout-count-badge').waitFor({ timeout: 10000 });
    await shot('21-danh-sach-tra-phong');
    await page.getByTestId(`checkout-row-btn-${S.wRid}`).click();
    await page.waitForTimeout(2500);
    await shot('22-tra-phong-bi-chan-con-no');
    const st = await api('GET', `/reservations/${S.wId}`);
    console.log('W status after blocked checkout', st.body.rooms[0].status);
    if (st.body.rooms[0].status === 'CHECKED_OUT') throw new Error('checkout allowed with debt');
  });

  // ---------- 12. Thanh toán lần 1 (VND + USD, trừ cọc) ----------
  await run('payment-1', async () => {
    await page.goto(`${BASE}/payments/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('folio-tab-charges').click();
    await page.waitForTimeout(800);
    await shot('23-thanh-toan-folio');
    // payment 1: first night only + deduct deposit
    const nightBoxes = page.locator('[data-testid^="folio-night-checkbox-"]');
    console.log('night checkboxes', await nightBoxes.count());
    await nightBoxes.first().click();
    await page.getByTestId('folio-tab-deposits').click();
    await page.locator('[data-testid^="apply-deposit-max-"]').first().click();
    await page.waitForTimeout(500);
    await page.getByTestId('folio-tab-charges').click();
    // row 0: VND 1,000,000
    await page.getByTestId('payment-vnd-input-0').fill('100000');
    // row 1: USD 20.00
    await page.getByTestId('add-payment-row-btn').click();
    { const combos = page.getByTestId('payment-row-1').getByRole('combobox');
      await combos.nth(1).click(); await page.getByRole('option', { name: 'USD' }).click(); }
    await page.getByTestId('payment-usd-input-1').fill('20');
    await page.waitForTimeout(800);
    console.log('applied dep', await page.getByTestId('invoice-applied-deposits').textContent().catch(() => '?'),
      'due', await page.getByTestId('invoice-total-due').textContent().catch(() => '?'),
      'paid', await page.getByTestId('invoice-payments-total').textContent().catch(() => '?'),
      'delta', await page.getByTestId('invoice-balance-delta').textContent().catch(() => '?'));
    await shot('24-thanh-toan-vnd-usd-tru-coc', { full: true });
    await page.getByTestId('submit-invoice-btn').click();
    await page.getByTestId('invoice-created-banner').waitFor({ timeout: 10000 });
    console.log('banner', await page.getByTestId('invoice-created-banner').textContent());
    await shot('25-thanh-toan-lan-1-xong');
  });

  // ---------- 13. Thanh toán lần 2 (phần còn lại) + in hóa đơn ----------
  await run('payment-2', async () => {
    await page.goto(`${BASE}/payments/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('folio-tab-charges').click();
    await page.waitForTimeout(800);
    console.log('remaining before pay2', await page.getByTestId('folio-remaining-total').textContent().catch(() => '?'));
    const nb = page.locator('[data-testid^="folio-night-checkbox-"]');
    for (let i = 0; i < await nb.count(); i++) { if (!(await nb.nth(i).isDisabled()) && !(await nb.nth(i).isChecked().catch(() => false))) await nb.nth(i).click(); }
    const tb = page.locator('[data-testid^="transfer-checkbox-"]');
    for (let i = 0; i < await tb.count(); i++) { if (!(await tb.nth(i).isDisabled())) await tb.nth(i).click(); }
    await page.waitForTimeout(500);
    await shot('25b-thanh-toan-lan-2-chon-dem-con-lai', { full: true });
    await page.getByTestId('payment-fill-exact-0').click();
    await page.waitForTimeout(500);
    console.log('due', await page.getByTestId('invoice-total-due').textContent().catch(() => '?'), 'delta', await page.getByTestId('invoice-balance-delta').textContent().catch(() => '?'));
    await page.getByTestId('submit-invoice-btn').click();
    await page.getByTestId('invoice-created-banner').waitFor({ timeout: 10000 });
    await page.waitForTimeout(1000);
    console.log('remaining after pay2', await page.getByTestId('folio-remaining-total').textContent().catch(() => '?'));
    await page.getByTestId('folio-tab-invoices').click();
    await page.waitForTimeout(800);
    await shot('26-lich-su-thanh-toan-nhieu-lan');
    const inv = page.locator('[data-testid^="folio-invoice-row-"]');
    console.log('invoices', await inv.count());
    S.invCode = (await inv.first().getAttribute('data-testid')).replace('folio-invoice-row-', '');
    await page.getByTestId(`print-invoice-${S.invCode}`).click();
    await page.waitForTimeout(3000);
    await shot('27-in-hoa-don', { wait: 1500 });
    await page.keyboard.press('Escape');
  });

  // ---------- 14. Trả phòng ----------
  await run('checkout', async () => {
    await page.goto(`${BASE}/check-out`, { waitUntil: 'networkidle' });
    await page.getByTestId(`checkout-row-btn-${S.wRid}`).click();
    await page.waitForTimeout(2500);
    await shot('28-tra-phong-xong');
    const st = await api('GET', `/reservations/${S.wId}`);
    console.log('W status after checkout', st.body.rooms[0].status);
    if (st.body.rooms[0].status !== 'CHECKED_OUT') throw new Error('not checked out: ' + st.body.rooms[0].status);
  });

  // ---------- 15. Khôi phục check-out ----------
  await run('restore-checkout', async () => {
    await page.goto(`${BASE}/reservations/${S.wId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-restore-checkin-0').click();
    await page.getByTestId('stay-restore-confirm-dialog').waitFor();
    await page.getByTestId('stay-restore-confirm').click();
    await page.waitForTimeout(2000);
    const st = await api('GET', `/reservations/${S.wId}`);
    console.log('after restore checkout', st.body.rooms[0].status);
    await shot('29-khoi-phuc-checkout');
    if (st.body.rooms[0].status !== 'IN_HOUSE') throw new Error('restore failed: ' + st.body.rooms[0].status);
    await page.getByTestId('room-checkout-0').click();
    await page.waitForTimeout(2000);
    const st2 = await api('GET', `/reservations/${S.wId}`);
    console.log('re-checkout', st2.body.rooms[0].status);
  });

  // ---------- 16. Buồng phòng ----------
  await run('housekeeping', async () => {
    await page.goto(`${BASE}/housekeeping`, { waitUntil: 'networkidle' });
    const num = S.wRoomAfterMove;
    const badge = page.getByTestId(`hk-room-badge-${num}`);
    await badge.waitFor({ timeout: 10000 });
    console.log('hk badge before', await badge.textContent());
    await page.getByTestId(`hk-room-card-${num}`).scrollIntoViewIfNeeded();
    await shot('30-buong-phong-phong-ban');
    await page.getByTestId(`hk-quick-clean-${num}`).click();
    await page.waitForTimeout(2000);
    console.log('hk badge after', await badge.textContent());
    await shot('31-buong-phong-lam-sach');
    await page.setViewportSize({ width: 1024, height: 768 });
    await shot('31b-buong-phong-tablet');
    await page.setViewportSize({ width: 1440, height: 900 });
  });

  await run('housekeeping-bulk', async () => {
    await page.goto(`${BASE}/housekeeping`, { waitUntil: 'networkidle' });
    const floorBtn = page.locator('[data-testid^="clean-floor-btn-"]:not([disabled])').first();
    console.log('enabled clean-floor buttons', await page.locator('[data-testid^="clean-floor-btn-"]:not([disabled])').count());
    await floorBtn.scrollIntoViewIfNeeded();
    await floorBtn.click();
    await page.getByTestId('clean-floor-dialog').waitFor();
    await shot('32-lam-sach-ca-tang');
    await page.getByTestId('clean-floor-confirm-btn').click();
    await page.waitForTimeout(1500);
    // set status for a room: repair
    const ids = await page.locator('[data-testid^="hk-room-card-"]').evaluateAll((els) => els.map((e) => e.dataset.testid.replace('hk-room-card-', '')));
    const lastNum = ids.filter((n) => !/^900/.test(n)).pop();
    await page.getByTestId(`hk-room-card-${lastNum}`).scrollIntoViewIfNeeded();
    await page.getByTestId(`hk-edit-status-${lastNum}`).click();
    await page.getByTestId('hk-room-status-dialog').waitFor();
    await page.getByTestId('hk-status-option-REPAIR').click().catch(async () => { await page.locator('[data-testid^="hk-status-option-"]').nth(4).click(); });
    await page.getByTestId('hk-status-note-input').fill('Hong dieu hoa');
    await shot('33-dat-trang-thai-sua-chua');
    await page.getByTestId('hk-status-submit-btn').click();
    await page.waitForTimeout(1500);
    S.repairRoom = lastNum;
    console.log('repair room', lastNum, await page.getByTestId(`hk-room-badge-${lastNum}`).textContent());
    await shot('34-buong-phong-sau-cap-nhat', { full: true });
  });

  // ---------- 17. Phiếu chi ----------
  await run('voucher', async () => {
    await page.goto(`${BASE}/vouchers`, { waitUntil: 'networkidle' });
    await page.getByTestId('vouchers-create-btn').click();
    await page.getByTestId('voucher-form-dialog').waitFor();
    await page.getByTestId('voucher-receiver-input').fill('Cong ty Dien Lanh ABC');
    await page.getByTestId('voucher-address-input').fill('12 Le Loi, Q1').catch(() => {});
    await page.getByTestId('voucher-amount-input').fill('750000');
    await pick('#v-method').catch(() => {});
    await pick('#v-reason');
    await page.getByTestId('voucher-note-input').fill('Sua dieu hoa phong').catch(() => {});
    await shot('35-phieu-chi-form');
    await page.getByTestId('voucher-form-submit').click();
    await page.getByTestId('voucher-form-dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    await shot('36-phieu-chi-danh-sach');
    const pr = page.locator('[data-testid^="voucher-print-"]').first();
    await pr.click();
    await page.waitForTimeout(2500);
    await shot('37-in-phieu-chi', { wait: 1500 });
    await page.keyboard.press('Escape');
  });

  // ---------- 18. Danh sách hóa đơn ----------
  await run('invoices-list', async () => {
    await page.goto(`${BASE}/invoices`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1000);
    await shot('38-danh-sach-thanh-toan');
    await page.goto(`${BASE}/frontdesk`, { waitUntil: 'networkidle' });
    await page.getByTestId('board-grid').waitFor({ timeout: 15000 });
    await shot('39-tien-sanh-sau-m2');
  });

  // ---------- 19. API: không đặt được phòng sửa chữa (BR-07) ----------
  await run('repair-room-not-bookable', async () => {
    if (!S.repairRoom) throw new Error('no repair room');
    const av = await api('GET', `/availability?from=${vnDate(5)}&to=${vnDate(6)}`);
    const inFree = av.body.freeRooms.some((r) => String(r.number) === String(S.repairRoom));
    console.log('repair room in availability free list?', inFree);
    if (inFree) throw new Error('repair room still listed as free');
  });

  // ---------- 20. Hoàn cọc / hủy cọc / lập và hủy hóa đơn (đoàn) ----------
  await run('deposit-refund-cancel', async () => {
    if (!S.bId) { S.bCode = process.env.BCODE || 'B000002'; S.bId = await openByCode(S.bCode); }
    await page.goto(`${BASE}/payments/${S.bId}`, { waitUntil: 'networkidle' });
    for (const amt of ['1000000', '400000']) {
      await page.getByTestId('folio-tab-deposits').click();
      await page.getByTestId('folio-collect-deposit-btn').click();
      await page.getByTestId('collect-deposit-amount-vnd').fill(amt);
      await page.getByTestId('collect-deposit-submit').click();
      await page.getByTestId('collect-deposit-dialog').waitFor({ state: 'hidden', timeout: 10000 });
      await page.waitForTimeout(1000);
    }
    const codes = await page.locator('[data-testid^="folio-deposit-row-"]').evaluateAll((els) => els.map((e) => e.dataset.testid.replace('folio-deposit-row-', '')));
    console.log('group deposits', codes.join(','));
    await page.getByTestId(`refund-deposit-${codes[0]}`).click();
    await page.getByTestId('refund-deposit-dialog').waitFor();
    await page.getByTestId('refund-deposit-amount-vnd').fill('200000');
    await shot('40-hoan-coc-form');
    await page.getByTestId('refund-deposit-submit').click();
    await page.getByTestId('refund-deposit-dialog').waitFor({ state: 'hidden', timeout: 10000 });
    await page.waitForTimeout(1000);
    await page.getByTestId(`cancel-deposit-${codes[1]}`).click();
    await page.getByTestId('cancel-deposit-dialog-reason').fill('Thu nham phieu coc');
    await page.getByTestId('cancel-deposit-dialog-confirm').click();
    await page.waitForTimeout(1500);
    await shot('41-hoan-coc-huy-coc-xong');
  });

  await run('invoice-cancel', async () => {
    await page.goto(`${BASE}/payments/${S.bId}`, { waitUntil: 'networkidle' });
    await page.getByTestId('folio-tab-charges').click();
    await page.locator('[data-testid^="folio-night-checkbox-"]').first().click();
    await page.getByTestId('payment-fill-exact-0').click();
    await page.getByTestId('submit-invoice-btn').click();
    await page.getByTestId('invoice-created-banner').waitFor({ timeout: 10000 });
    const t = await page.getByTestId('invoice-created-banner').textContent();
    const code = (t.match(/P\d{6}/) || [])[0];
    console.log('group invoice', code);
    await page.getByTestId('folio-tab-invoices').click();
    await page.getByTestId(`cancel-invoice-${code}`).click();
    await page.getByTestId('cancel-invoice-dialog-reason').fill('Sai thong tin xuat hoa don');
    await shot('42-huy-hoa-don-hoi');
    await page.getByTestId('cancel-invoice-dialog-confirm').click();
    await page.waitForTimeout(1500);
    await shot('43-huy-hoa-don-xong');
    await page.getByTestId('folio-tab-charges').click();
    await page.waitForTimeout(500);
    const freed = await page.locator('[data-testid^="folio-night-checkbox-"]').first().isDisabled();
    console.log('night re-opened after cancel?', !freed);
  });

  console.log('\nSTATE', JSON.stringify(S, (k, v) => (k === 'free' ? undefined : v)));
  console.log('\nRESULTS', JSON.stringify(results, null, 1));
  console.log('\nERRORS\n' + errors.join('\n'));
  console.log('\nNET\n' + net.join('\n'));
  await browser.close();
})();
