import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

const screenshotOutDir =
  process.env.SCREENSHOT_OUT_DIR || path.resolve(process.cwd(), 'test-results', 'screenshots');

function trackErrors(page: Page) {
  const unexpectedConsoleErrors: string[] = [];
  const pageErrors: string[] = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (
        text.includes('401 (Unauthorized)') ||
        text.includes('409 (Conflict)')
      ) {
        return;
      }
      unexpectedConsoleErrors.push(text);
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  return { unexpectedConsoleErrors, pageErrors };
}

async function loginAsMinh(page: Page) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.getByLabel(/Tên đăng nhập/).fill('minh');
  await page.getByLabel(/Mật khẩu/).fill('ChangeMe@123');
  await page.getByRole('button', { name: 'Đăng nhập' }).click();
  await expect(page).toHaveURL(/\/frontdesk$/);
  await expect(page.getByTestId('board-grid')).toBeVisible();
}

async function assertStickyActionsVisibleWithoutScroll(
  page: Page,
  locator: Locator,
  viewportWidth: number,
) {
  await expect(locator).toBeVisible();
  const pageOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(pageOverflow).toBe(false);

  const tableScrollLeft = await page.evaluate(() => {
    const table = document.querySelector('table');
    const scroller = table?.parentElement;
    return scroller ? scroller.scrollLeft : 0;
  });
  expect(tableScrollLeft).toBe(0);

  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewportWidth);
}

test.describe('M2 acceptance fixes & FE-09 nits (FE-11)', () => {
  test.setTimeout(90_000);

  test('check-in and check-out sticky-right actions remain visible at 1440px and 1024px without horizontal scroll', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // 1. /check-in at 1440 and 1024
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-in' }).click();
    await expect(page).toHaveURL(/\/check-in$/);
    const firstCheckInBtn = page.getByTestId(/^checkin-row-btn-/).first();
    await assertStickyActionsVisibleWithoutScroll(page, firstCheckInBtn, 1440);
    await assertStickyActionsVisibleWithoutScroll(
      page,
      page.getByTestId(/^checkin-detail-link-/).first(),
      1440,
    );
    await page.screenshot({
      path: path.join(screenshotOutDir, 'checkin-1440.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    await assertStickyActionsVisibleWithoutScroll(page, firstCheckInBtn, 1024);
    await assertStickyActionsVisibleWithoutScroll(
      page,
      page.getByTestId(/^checkin-detail-link-/).first(),
      1024,
    );
    await page.screenshot({
      path: path.join(screenshotOutDir, 'checkin-1024.png'),
      fullPage: true,
    });

    // 2. /check-out at 1440 and 1024
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-out' }).click();
    await expect(page).toHaveURL(/\/check-out$/);
    const firstCheckOutBtn = page.getByTestId(/^checkout-row-btn-/).first();
    const firstCheckOutPayBtn = page.getByTestId(/^checkout-pay-btn-/).first();
    await assertStickyActionsVisibleWithoutScroll(page, firstCheckOutBtn, 1440);
    await assertStickyActionsVisibleWithoutScroll(page, firstCheckOutPayBtn, 1440);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'checkout-1440.png'),
      fullPage: true,
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    await assertStickyActionsVisibleWithoutScroll(page, firstCheckOutBtn, 1024);
    await assertStickyActionsVisibleWithoutScroll(page, firstCheckOutPayBtn, 1024);
    await page.screenshot({
      path: path.join(screenshotOutDir, 'checkout-1024.png'),
      fullPage: true,
    });

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('overpayment carry-over ("Điền đủ"), refund warnings on payment & check-out, and clean print dialog subtitles', async ({
    page,
  }) => {
    const { unexpectedConsoleErrors, pageErrors } = trackErrors(page);
    fs.mkdirSync(screenshotOutDir, { recursive: true });

    await page.setViewportSize({ width: 1440, height: 900 });
    await loginAsMinh(page);

    // Seed repro booking W (checked-in, 2 nights 1.090.000 + 900.000, deposit 500.000, incoming transfer 300.000)
    const seeded = await page.evaluate(async () => {
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const addDays = (iso: string, days: number) => {
        const d = new Date(`${iso}T00:00:00Z`);
        d.setUTCDate(d.getUTCDate() + days);
        return d.toISOString().slice(0, 10);
      };
      const tomorrow = addDays(today, 1);
      const dayAfter = addDays(today, 2);

      const [catRes, availRes] = await Promise.all([
        fetch('/api/v1/catalog'),
        fetch(`/api/v1/availability?from=${today}&to=${dayAfter}`),
      ]);
      const cat = (await catRes.json()) as {
        rooms: Array<{ id: string; roomClassId: string; isVirtual: boolean }>;
        paymentMethods: Array<{ id: string; isDebt: boolean }>;
        priceTypes: Array<{ id: string; isFoc: boolean }>;
      };
      const avail = (await availRes.json()) as {
        freeRooms: Array<{ roomId: string; number: string; roomClassCode: string; floor: number }>;
      };
      const cashMethod = cat.paymentMethods.find((m) => !m.isDebt)!.id;
      const stdPrice = cat.priceTypes.find((p) => !p.isFoc)!.id;
      const freeIds = new Set(avail.freeRooms.map((r) => r.roomId));
      const freeRooms = cat.rooms.filter((r) => !r.isVirtual && freeIds.has(r.id));
      const freeRoom = freeRooms[0]!;
      const freeRoomOverpaid = freeRooms[1]!;

      const resW = await fetch('/api/v1/reservations/individual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookerName: 'Nguyen Van Repro FE11',
          paymentMethodId: cashMethod,
          currency: 'VND',
          exchangeRate: 1,
          confirmed: true,
          checkInNow: true,
          room: {
            roomClassId: freeRoom.roomClassId,
            roomId: freeRoom.id,
            priceTypeId: stdPrice,
            arrivalAt: `${today}T14:00:00+07:00`,
            departureAt: `${dayAfter}T12:00:00+07:00`,
            fixedPrice: true,
            priceVnd: 1_090_000,
            guests: [
              {
                isRepresentative: true,
                guest: {
                  fullName: 'Nguyen Van Repro FE11',
                  gender: 'MALE',
                  isAdult: true,
                  dob: '1990-01-01',
                  nationalityIso3: 'VNM',
                  idType: 'CCCD',
                  idNumber: '048090009999',
                  addressLine: '1 Le Loi',
                  ward: 'Hai Chau 1',
                  province: 'Da Nang',
                },
              },
            ],
          },
        }),
      });
      const bookingW = (await resW.json()) as { id: string; code: string; rooms: Array<{ id: string }> };
      const roomWId = bookingW.rooms[0]!.id;

      await fetch(`/api/v1/reservation-rooms/${roomWId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          priceFromDate: tomorrow,
          fixedPrice: true,
          priceVnd: 900_000,
        }),
      });

      await fetch('/api/v1/deposits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reservationId: bookingW.id,
          reservationRoomId: roomWId,
          currencyCode: 'VND',
          amount: 500_000,
          amountUsd: '0.00',
          exchangeRate: 1,
          paymentMethodId: cashMethod,
        }),
      });

      // Second checked-in booking for verifying negative remaining refund warning on /payments and /check-out
      const resOverpaid = await fetch('/api/v1/reservations/individual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookerName: 'Nguyen Van Overpaid FE11',
          paymentMethodId: cashMethod,
          currency: 'VND',
          exchangeRate: 1,
          confirmed: true,
          checkInNow: true,
          room: {
            roomClassId: freeRoomOverpaid.roomClassId,
            roomId: freeRoomOverpaid.id,
            priceTypeId: stdPrice,
            arrivalAt: `${today}T14:00:00+07:00`,
            departureAt: `${tomorrow}T12:00:00+07:00`,
            fixedPrice: true,
            priceVnd: 500_000,
            guests: [
              {
                isRepresentative: true,
                guest: {
                  fullName: 'Nguyen Van Overpaid FE11',
                  gender: 'MALE',
                  isAdult: true,
                  dob: '1992-02-02',
                  nationalityIso3: 'VNM',
                  idType: 'CCCD',
                  idNumber: '048092009998',
                  addressLine: '2 Le Loi',
                  ward: 'Hai Chau 1',
                  province: 'Da Nang',
                },
              },
            ],
          },
        }),
      });
      const bookingOverpaid = (await resOverpaid.json()) as {
        id: string;
        code: string;
        rooms: Array<{ id: string }>;
      };

      const resSource = await fetch('/api/v1/reservations/individual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookerName: 'Source Transfer FE11',
          paymentMethodId: cashMethod,
          currency: 'VND',
          exchangeRate: 1,
          confirmed: true,
          room: {
            roomClassId: freeRoom.roomClassId,
            priceTypeId: stdPrice,
            arrivalAt: `${today}T14:00:00+07:00`,
            departureAt: `${dayAfter}T12:00:00+07:00`,
            fixedPrice: true,
            priceVnd: 1_000_000,
          },
        }),
      });
      const sourceBooking = (await resSource.json()) as { rooms: Array<{ id: string }> };

      await fetch('/api/v1/payment-transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromReservationRoomId: sourceBooking.rooms[0]!.id,
          toReservationId: bookingW.id,
          amountVnd: 300_000,
        }),
      });

      return {
        reservationId: bookingW.id,
        reservationRoomId: roomWId,
        code: bookingW.code,
        overpaidReservationId: bookingOverpaid.id,
        overpaidRoomId: bookingOverpaid.rooms[0]!.id,
        overpaidCode: bookingOverpaid.code,
      };
    });

    // Navigate via SPA to /check-out -> open Payment Folio for booking W
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-out' }).click();
    await expect(page).toHaveURL(/\/check-out$/);
    await page.getByTestId(`checkout-pay-btn-${seeded.reservationRoomId}`).click();
    await expect(page).toHaveURL(new RegExp(`/payments/${seeded.reservationId}$`));

    // Payment 1: select Night 1 (1.090.000) + apply deposit (500.000) = 590.000 due; pay 100.000 + 20 USD (=600.000)
    const nightBoxes = page.getByTestId(/^folio-night-checkbox-/);
    await expect(nightBoxes).toHaveCount(2);
    await nightBoxes.first().click();
    await page.getByTestId('folio-tab-deposits').click();
    await page.getByTestId(/^apply-deposit-max-/).first().click();
    await expect(page.getByTestId('invoice-total-due')).toHaveText('590.000 ₫');

    await page.getByTestId('folio-tab-charges').click();
    await page.getByTestId('payment-vnd-input-0').fill('100000');
    await page.getByTestId('add-payment-row-btn').click();
    await page.getByRole('combobox', { name: /Tiền tệ #2/ }).click();
    await page.getByRole('option', { name: 'USD' }).click();
    await page.getByTestId('payment-usd-input-1').fill('20');
    await page.getByTestId('submit-invoice-btn').click();
    await expect(page.getByTestId('invoice-created-banner')).toBeVisible();
    await expect(page.getByTestId('folio-remaining-total')).toHaveText('1.190.000 ₫');

    // Payment 2: select Night 2 (900.000) + incoming transfer (300.000) = 1.200.000 gross
    await nightBoxes.nth(1).click();
    await page.getByTestId(/^transfer-checkbox-/).first().click();

    await expect(page.getByTestId('invoice-selected-gross')).toHaveText('1.200.000 ₫');
    await expect(page.getByTestId('invoice-prior-balance-offset')).toHaveText('-10.000 ₫');
    await expect(page.getByTestId('invoice-total-due')).toHaveText('1.190.000 ₫');

    // Clicking "Điền đủ" fills true remainder 1.190.000 (not 1.200.000) and shows 10.000 applied credit
    await page.getByTestId('payment-fill-exact-0').click();
    await expect(page.getByTestId('payment-vnd-input-0')).toHaveValue('1.190.000');
    await expect(page.getByTestId('invoice-applied-credit')).toHaveText('10.000 ₫');
    await expect(page.getByTestId('invoice-balance-delta')).toHaveText('0 ₫');

    await page.screenshot({
      path: path.join(screenshotOutDir, 'fe11-overpayment-carryover.png'),
      fullPage: true,
    });

    // Submit the exact "Điền đủ" amount (1.190.000) -> BE-12 credit consumes 10.000 -> folio becomes 0 ₫, no "Hoàn khách"
    await page.getByTestId('submit-invoice-btn').click();
    await expect(page.getByTestId('invoice-created-banner')).toBeVisible();
    await expect(page.getByTestId('folio-remaining-total')).toHaveText('0 ₫');
    await expect(page.getByTestId('folio-overpayment-warning')).toHaveCount(0);
    await expect(page.getByTestId('folio-header-remaining-badge')).not.toContainText('Hoàn khách');

    // Verify Invoice Print Dialog has no technical GET path and opens new tab cleanly without popup-blocked alert
    await page.getByTestId('print-last-invoice-btn').click();
    const invPrintDialog = page.getByTestId('invoice-print-dialog');
    await expect(invPrintDialog).toBeVisible();
    await expect(invPrintDialog).not.toContainText('GET /');
    const [newTabPage] = await Promise.all([
      page.context().waitForEvent('page'),
      invPrintDialog.getByTestId('invoice-print-dialog-newtab-btn').click(),
    ]);
    await newTabPage.waitForLoadState();
    expect(newTabPage.url()).toContain('blob:');
    await newTabPage.close();
    await expect(invPrintDialog.getByTestId('invoice-print-dialog-popup-blocked')).toHaveCount(0);
    await invPrintDialog.getByTestId('invoice-print-dialog-close').click();
    await expect(invPrintDialog).toBeHidden();

    // Navigate to Reservation Detail via link and check Registration Card Print Dialog has no technical GET path
    await page.getByRole('link', { name: 'Chi tiết đặt phòng' }).click();
    await expect(page).toHaveURL(new RegExp(`/reservations/${seeded.reservationId}$`));
    await page.getByTestId('overview-registration-card-0').click();
    const regDialog = page.getByTestId('registration-card-print-dialog');
    await expect(regDialog).toBeVisible();
    await expect(regDialog).not.toContainText('GET /');
    await regDialog.getByTestId('registration-card-print-dialog-close').click();
    await expect(regDialog).toBeHidden();

    // Navigate via SPA to Check-out -> open separate bookingOverpaid and verify overpayment refund warning on /payments & /check-out
    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-out' }).click();
    await expect(page).toHaveURL(/\/check-out$/);
    await page.getByTestId(`checkout-pay-btn-${seeded.overpaidRoomId}`).click();
    await expect(page).toHaveURL(new RegExp(`/payments/${seeded.overpaidReservationId}$`));

    // Next 16 Activity cache may keep prior /payments/[id] subtree hidden in DOM; target :visible elements
    await expect(page.getByRole('heading', { name: new RegExp(seeded.overpaidCode) })).toBeVisible();
    await page.locator('[data-testid^="folio-night-checkbox-"]:visible').first().click();
    await page.locator('[data-testid="payment-vnd-input-0"]:visible').fill('560000');
    await page.locator('[data-testid="submit-invoice-btn"]:visible').click();
    await expect(page.locator('[data-testid="folio-overpayment-warning"]:visible')).toContainText(
      'Khách đã trả thừa 60.000 ₫ — cần hoàn lại',
    );
    await expect(page.locator('[data-testid="folio-remaining-total"]:visible')).toHaveText(
      '-60.000 ₫',
    );
    await page.screenshot({
      path: path.join(screenshotOutDir, 'fe11-payment-overpaid-warning.png'),
      fullPage: true,
    });

    await page.getByRole('button', { name: 'Quản lý đặt phòng' }).click();
    await page.getByRole('menuitem', { name: 'Check-out' }).click();
    await expect(page).toHaveURL(/\/check-out$/);

    await expect(page.getByTestId('checkout-overpayment-warning')).toContainText(
      'Khách đã trả thừa 60.000 ₫ — cần hoàn lại',
    );
    await expect(page.getByTestId(`checkout-overpaid-hint-${seeded.overpaidRoomId}`)).toContainText(
      'Hoàn khách 60.000 ₫',
    );
    await page.screenshot({
      path: path.join(screenshotOutDir, 'fe11-checkout-overpaid-warning.png'),
      fullPage: true,
    });

    await page.getByTestId(`checkout-row-btn-${seeded.overpaidRoomId}`).click();
    await expect(page.getByTestId('checkout-overpaid-completed-warning')).toContainText(
      'Khách đã trả thừa 60.000 ₫ — cần hoàn lại',
    );
    await expect(page.getByTestId(`checkout-row-btn-${seeded.overpaidRoomId}`)).toHaveCount(0);

    expect(unexpectedConsoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
