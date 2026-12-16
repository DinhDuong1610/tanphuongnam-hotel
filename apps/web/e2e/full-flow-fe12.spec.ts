import { expect, test, type Page } from '@playwright/test';

function getTodayHotelIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDaysToIso(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return dt.toISOString().slice(0, 10);
}

function isoToDisplay(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

function trackErrors(page: Page) {
  const unexpectedConsoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (text.includes('401 (Unauthorized)')) return;
      unexpectedConsoleErrors.push(text);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return { unexpectedConsoleErrors, pageErrors };
}

test.describe('FE-12 Full Hotel End-to-End Flow (MSW)', () => {
  test.setTimeout(180_000);

  test('completes login -> create individual booking -> assign room -> check-in -> deposit -> VND+USD payment & credit #45 -> check-out -> housekeeping clean -> cashier report', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    const todayIso = getTodayHotelIso();
    const departureIso = addDaysToIso(todayIso, 2);

    // 1. Login
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/login', { waitUntil: 'networkidle' });
    await page.getByLabel(/Tên đăng nhập/).fill('minh');
    await page.getByLabel(/Mật khẩu/).fill('ChangeMe@123');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page).toHaveURL(/\/frontdesk$/);
    await expect(page.getByTestId('board-grid')).toBeVisible();

    // 2. Create unassigned 2-night individual booking (starts today Asia/Ho_Chi_Minh)
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Tạo đặt phòng lẻ' }).click();
    await expect(page).toHaveURL(/\/reservations\/new\?kind=individual/);

    const arrivalInput = page.locator('#res-arrival-date');
    await arrivalInput.fill(isoToDisplay(todayIso));
    await arrivalInput.press('Tab');

    const departureInput = page.locator('#res-departure-date');
    await departureInput.fill(isoToDisplay(departureIso));
    await departureInput.press('Tab');

    await expect(page.getByTestId('stay-nights-badge')).toContainText('2 đêm');

    // Confirm guest tab has a representative guest with full F12 profile
    await page.getByTestId('tab-guests').click();
    await page.getByTestId('guest-search-input').fill('Nguyễn Văn An');
    const firstPickBtn = page.locator('[data-testid^="pick-guest-"]').first();
    await expect(firstPickBtn).toBeVisible();
    await firstPickBtn.click();

    const repCheckbox = page.getByTestId('guest-rep-checkbox-0');
    await expect(repCheckbox).toBeVisible();
    if ((await repCheckbox.getAttribute('data-state')) !== 'checked') {
      await repCheckbox.click();
    }

    const [createResResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/reservations/individual') &&
          res.request().method() === 'POST',
      ),
      page.getByTestId('submit-individual-reservation').click(),
    ]);
    expect(createResResponse.status()).toBe(201);
    const createdReservation = (await createResResponse.json()) as {
      id: string;
      code: string;
      rooms: Array<{ totalVnd: number }>;
    };
    const reservationId = createdReservation.id;
    const reservationCode = createdReservation.code;
    expect(reservationCode).toMatch(/^W/);

    await expect(page).toHaveURL(/\/frontdesk$/);

    // Open newly created unassigned booking via Frontdesk Unassigned Drawer
    await page.getByTestId('unassigned-trigger').click();
    const drawerBody = page.getByTestId('unassigned-drawer-body');
    await expect(drawerBody).toBeVisible();
    const unassignedCard = drawerBody.getByTestId(`unassigned-item-${reservationCode}`);
    await expect(unassignedCard).toBeVisible();
    await unassignedCard.locator('a').first().click();

    await expect(page).toHaveURL(new RegExp(`/reservations/${reservationId}`));

    // 3. Assign room on Assign tab
    await page.getByTestId('detail-tab-assign').click();
    await page.getByTestId('auto-assign-button').click();
    await expect(page.getByTestId('all-assigned-banner')).toBeVisible();

    const assignRow = page.locator('[data-testid^="assign-row-"]').first();
    const assignedRoomNumber = (await assignRow.locator('td').nth(3).innerText()).trim();
    expect(assignedRoomNumber).toMatch(/^\d{3,4}$/);

    // Confirm TENTATIVE reservation -> Check-in on Stay tab
    await page.getByTestId('detail-confirm-button').click();
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-checkin-0').click();
    await expect(page.getByTestId('room-status-badge-0')).toContainText('Đang ở');

    // 5. Open Folio -> Collect Deposit (500.000 VND)
    await page.getByTestId('detail-payment-button').click();
    await expect(page).toHaveURL(new RegExp(`/payments/${reservationId}$`));
    await expect(page.getByTestId('folio-room-card-0')).toBeVisible();

    await page.getByTestId('folio-collect-deposit-btn').click();
    const depositDialog = page.getByTestId('collect-deposit-dialog');
    await expect(depositDialog).toBeVisible();
    await depositDialog.getByTestId('collect-deposit-amount-vnd').fill('500000');
    await depositDialog.getByTestId('collect-deposit-submit').click();
    await expect(depositDialog).toBeHidden();

    await page.getByTestId('folio-tab-deposits').click();
    await expect(page.locator('[data-testid^="folio-deposit-row-"]').first()).toContainText(
      '500.000',
    );

    // 6. Payment 1 (Night 1): Mixed VND (1.000.000) + USD (20 USD = 500.000 VND) => 1.500.000 VND
    //    Overpays 1.090.000 Night 1 by 410.000 VND -> creates credit #45 carry-over
    await page.getByTestId('folio-tab-charges').click();
    const nightCheckboxes = page.locator('[data-testid^="folio-night-checkbox-"]');
    await nightCheckboxes.first().click();
    await expect(page.getByTestId('invoice-total-due')).toContainText('1.090.000');

    await page.getByTestId('payment-vnd-input-0').fill('1000000');
    await page.getByTestId('add-payment-row-btn').click();
    await page.getByRole('combobox', { name: 'Tiền tệ #2' }).click();
    await page.getByRole('option', { name: 'USD' }).click();
    await page.getByTestId('payment-usd-input-1').fill('20');
    await expect(page.getByTestId('payment-usd-converted-1')).toContainText('500.000');
    await expect(page.getByTestId('invoice-payments-total')).toContainText('1.500.000');

    await page.getByTestId('submit-invoice-btn').click();
    await expect(page.getByTestId('invoice-created-banner')).toBeVisible();
    // Wait for the folio refetch to lock Night 1 before selecting Night 2 (avoids a race on cold dev builds)
    await expect(nightCheckboxes.first()).toBeDisabled();

    // Select Night 2 first so deposit max calculation knows selected charge total (1.090.000),
    // then apply the 500.000 VND deposit + verify Credit Rule #45 (410.000 VND prior credit)
    await page.locator('[data-testid^="folio-night-checkbox-"]:not(:disabled)').first().click();
    await page.getByTestId('folio-tab-deposits').click();
    await page.locator('[data-testid^="apply-deposit-max-"]').first().click();

    await page.getByTestId('folio-tab-charges').click();
    await expect(page.getByTestId('invoice-prior-balance-offset')).toContainText('410.000');
    await expect(page.getByTestId('invoice-total-due')).toContainText('180.000');

    await page.getByTestId('payment-fill-exact-0').click();
    await page.getByTestId('submit-invoice-btn').click();
    await expect(page.getByTestId('folio-header-remaining-badge')).toContainText('0 ₫');

    // 7. Check-out
    await page.getByRole('link', { name: 'Chi tiết đặt phòng' }).click();
    await expect(page).toHaveURL(new RegExp(`/reservations/${reservationId}`));
    await page.getByTestId('detail-tab-stay').click();
    await page.getByTestId('room-checkout-0').click();
    await expect(page.getByTestId('room-status-badge-0')).toContainText('Đã trả phòng');

    // 8. Housekeeping cleans the checked-out room
    await page.getByRole('button', { name: 'Quản lý khách sạn' }).click();
    await page.getByRole('menuitem', { name: 'Buồng phòng' }).click();
    await expect(page).toHaveURL(/\/housekeeping$/);
    const quickCleanBtn = page.getByTestId(`hk-quick-clean-${assignedRoomNumber}`);
    await expect(quickCleanBtn).toBeVisible();
    await quickCleanBtn.click();
    await expect(quickCleanBtn).toBeHidden();

    // 9. Cashier Report shows the booking payments (including USD) and deposit
    await page.getByRole('link', { name: 'Báo cáo' }).click();
    await expect(page).toHaveURL(/\/reports$/);
    await page.getByTestId('report-card-cashier').click();
    await expect(page).toHaveURL(/\/reports\/cashier/);
    await expect(page.getByTestId('cashier-report-body')).toBeVisible();

    const paymentsSection = page.getByTestId('cashier-section-payments');
    await expect(paymentsSection).toContainText(reservationCode);
    await expect(paymentsSection).toContainText('20.00');
    await expect(page.getByTestId('cashier-section-deposits')).toContainText(reservationCode);

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
