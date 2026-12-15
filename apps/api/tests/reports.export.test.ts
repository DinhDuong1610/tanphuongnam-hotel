import { mkdir, writeFile, access } from "node:fs/promises";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { chromium } from "playwright";
import { describe, expect, it } from "vitest";
import {
  CashierReportResponse,
  DailyRevenueReportResponse,
  MonthlyBookingsByCompanyReportResponse,
} from "@tpn/contracts";
import {
  excel,
  formatPeriod,
  pdf,
  reportHtml,
} from "../src/reports/reports.export";
import { sourceTotals, WALK_IN } from "../src/reports/reports.service";

const header = (from: string, to: string, title: string) => ({
  hotelName: "TAN PHUONG NAM HOTEL",
  address: "494A Đường 2/9, Đà Nẵng",
  title,
  period: { from, to },
  generatedAt: "2026-12-15T10:00:00.000Z",
  generatedByName: "Thu ngân A",
});
const transfer = "11111111-1111-4111-8111-111111111111";
const cash = "22222222-2222-4222-8222-222222222222";
const doc = {
  bookingCode: "W032128",
  coBill: "P022554",
  code: "P022554",
  staffName: "Thu ngân A",
  rooms: "201",
  guestName: "Le Thi Bao Cao",
  companyName: "WALKIN",
  arrivalDate: "2026-12-15",
  departureDate: "2026-12-17",
  documentDate: "2026-12-15T08:00:00.000Z",
  totalVnd: 0,
  depositVnd: 0,
  refundVnd: 0,
  refundDate: null,
  status: "PAID",
};
// M3 run: 100k cash + 20 USD × 25,000 + 490k transfer, 200k deposit, 50k voucher.
const cashier = CashierReportResponse.parse({
  header: header("2026-12-15", "2026-12-15", "Báo cáo thu ngân"),
  rows: [
    {
      ...doc,
      section: "payments",
      methodId: transfer,
      methodName: "Chuyển khoản",
      totalVnd: 1090000,
      paidVnd: 490000,
      amountVnd: 490000,
      currencyCode: "VND",
      amountUsd: "0.00",
    },
    {
      ...doc,
      section: "payments",
      methodId: transfer,
      methodName: "Chuyển khoản",
      paidVnd: 500000,
      amountVnd: 500000,
      currencyCode: "USD",
      amountUsd: "20.00",
    },
    {
      ...doc,
      section: "payments",
      methodId: cash,
      methodName: "Tiền mặt",
      paidVnd: 100000,
      amountVnd: 100000,
      currencyCode: "VND",
      amountUsd: "0.00",
    },
    {
      ...doc,
      section: "deposits",
      methodId: cash,
      methodName: "Tiền mặt",
      code: "C000001",
      coBill: "",
      depositVnd: 200000,
      paidVnd: 0,
      amountVnd: 200000,
      currencyCode: "VND",
      amountUsd: "0.00",
      status: "ACTIVE",
    },
    {
      ...doc,
      section: "vouchers",
      methodId: cash,
      methodName: "Tiền mặt",
      code: "002663",
      bookingCode: "",
      coBill: "",
      guestName: "Nhà cung cấp",
      documentDate: "2026-12-15",
      paidVnd: 50000,
      amountVnd: 50000,
      currencyCode: "VND",
      amountUsd: "0.00",
      status: "ACTIVE",
    },
  ],
  groups: [
    {
      section: "payments",
      methodId: transfer,
      methodName: "Chuyển khoản",
      amountVnd: 990000,
      amountUsd: "20.00",
      totalVnd: 1090000,
      depositVnd: 0,
      paidVnd: 990000,
      refundVnd: 0,
    },
    {
      section: "payments",
      methodId: cash,
      methodName: "Tiền mặt",
      amountVnd: 100000,
      amountUsd: "0.00",
      totalVnd: 0,
      depositVnd: 0,
      paidVnd: 100000,
      refundVnd: 0,
    },
    {
      section: "deposits",
      methodId: cash,
      methodName: "Tiền mặt",
      amountVnd: 200000,
      amountUsd: "0.00",
      totalVnd: 0,
      depositVnd: 200000,
      paidVnd: 0,
      refundVnd: 0,
    },
    {
      section: "vouchers",
      methodId: cash,
      methodName: "Tiền mặt",
      amountVnd: 50000,
      amountUsd: "0.00",
      totalVnd: 0,
      depositVnd: 0,
      paidVnd: 50000,
      refundVnd: 0,
    },
  ],
  totals: {
    paymentsVnd: 1090000,
    depositsVnd: 200000,
    vouchersVnd: 50000,
    refundsVnd: 0,
    grandTotalVnd: 1240000,
  },
});
const stay = {
  reservationRoomId: "33333333-3333-4333-8333-333333333333",
  companyName: "",
  guestName: "Khách",
  arrivalAt: "2026-12-14T07:00:00.000Z",
  departureAt: "2026-12-16T05:00:00.000Z",
  status: "IN_HOUSE",
};
const revenueRows = [
  ["2026-12-14", "AGODA", "A1", "101", 600000],
  ["2026-12-14", WALK_IN, "W1", "201", 1090000],
  ["2026-12-15", "AGODA", "A1", "101", 650000],
  ["2026-12-15", "AGODA", "A2", "102", 400000],
  ["2026-12-15", WALK_IN, "W1", "201", 1090000],
] as const;
const rows = revenueRows.map(([date, source, bookingCode, room, vnd]) => ({
  ...stay,
  date,
  source,
  bookingCode,
  room,
  roomRevenueVnd: vnd,
  totalVnd: vnd,
}));
const dailyRevenue = DailyRevenueReportResponse.parse({
  header: header("2026-12-14", "2026-12-15", "Doanh thu hằng ngày"),
  rows,
  totals: { roomNights: 5, roomRevenueVnd: 3830000 },
  sources: sourceTotals(rows),
});
const sheetText = async (buffer: Buffer) => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(
    buffer as unknown as Parameters<typeof book.xlsx.load>[0],
  );
  return book.worksheets[0]!;
};
/** Table cells of the first table after a heading, as text. */
const tableAfter = (html: string, heading: string) => {
  const start = html.indexOf(heading);
  const table = html.slice(start, html.indexOf("</table>", start));
  return {
    headers: [...table.matchAll(/<th(?: [^>]*)?>(.*?)<\/th>/g)].map((m) => m[1]),
    rows: [...table.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)]
      .slice(1)
      .map((m) =>
        [...m[1]!.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((c) => c[1]),
      ),
  };
};

describe("BE-15 report export fixes", () => {
  it("cashier PDF HTML shows every payment column, incl. the 20 USD row", () => {
    const html = reportHtml("cashier", cashier);
    const payments = tableAfter(html, "<h3>Chuyển khoản</h3>");
    expect(payments.headers).toEqual([
      "STT",
      "Nhân viên",
      "Code",
      "CO bill",
      "Ngày chứng từ",
      "Phòng",
      "Tên khách",
      "Công ty",
      "Ngày đến",
      "Ngày đi",
      "Tổng tiền",
      "Đặt cọc",
      "Đã trả",
      "Trả lại",
      "Ngày trả",
      "Số tiền VND",
      "Loại tiền",
      "Số tiền USD",
      "Trạng thái",
    ]);
    const col = (name: string) => payments.headers.indexOf(name);
    const usd = payments.rows.find((r) => r[col("Loại tiền")] === "USD")!;
    expect(usd[col("Số tiền USD")]).toBe("20.00");
    expect(usd[col("Số tiền VND")]).toBe("500.000");
    expect(usd[col("Trạng thái")]).toBe("Đã thanh toán");
    const total = payments.rows.at(-1)!;
    expect(total[1]).toBe("Cộng Chuyển khoản");
    expect(total[col("Số tiền VND")]).toBe("990.000");
    expect(total[col("Số tiền USD")]).toBe("20.00");
    const deposits = tableAfter(html, "2. Chứng từ cọc");
    expect(deposits.headers).toContain("Số tiền VND");
    expect(deposits.rows[0]).toContain("Hiệu lực");
    expect(tableAfter(html, "3. Phiếu chi").headers).toContain("Người nhận");
    expect(html).not.toMatch(/>(PAID|ACTIVE)</);
  });
  it("period is dd/MM/yyyy and a single date for one-day reports", async () => {
    expect(formatPeriod({ from: "2026-12-15", to: "2026-12-15" })).toBe(
      "Ngày: 15/12/2026",
    );
    expect(formatPeriod({ from: "2026-12-01", to: "2026-12-15" })).toBe(
      "Kỳ: 01/12/2026 — 15/12/2026",
    );
    expect(reportHtml("cashier", cashier)).toContain("<p>Ngày: 15/12/2026</p>");
    expect(reportHtml("daily-revenue", dailyRevenue)).toContain(
      "<p>Kỳ: 14/12/2026 — 15/12/2026</p>",
    );
    const sheet = await sheetText(await excel("cashier", cashier));
    expect(sheet.getRow(4).getCell(1).value).toBe("Ngày: 15/12/2026");
  });
  it("Excel and PDF translate status and booking kind codes", async () => {
    const monthly = MonthlyBookingsByCompanyReportResponse.parse({
      header: header("2026-12-01", "2026-12-31", "Đặt phòng theo công ty"),
      rows: [
        {
          ...stay,
          bookingCode: "G1",
          room: "301",
          companyId: null,
          kind: "GROUP",
          roomNights: 2,
        },
        {
          ...stay,
          bookingCode: "W1",
          room: "201",
          status: "CHECKED_OUT",
          companyId: null,
          kind: "INDIVIDUAL",
          roomNights: 1,
        },
      ],
      totals: { bookings: 2, rooms: 2, roomNights: 3 },
    });
    const html = reportHtml("monthly-bookings-by-company", monthly);
    for (const label of ["Đoàn", "Khách lẻ", "Đang ở", "Đã trả phòng"])
      expect(html).toContain(`>${label}<`);
    expect(html).not.toMatch(/>(GROUP|INDIVIDUAL|IN_HOUSE|CHECKED_OUT)</);
    const values = JSON.stringify(
      (
        await sheetText(await excel("monthly-bookings-by-company", monthly))
      ).getSheetValues(),
    );
    expect(values).toContain("Đoàn");
    expect(values).toContain("Đang ở");
    expect(values).not.toMatch(
      /"(GROUP|INDIVIDUAL|IN_HOUSE|CHECKED_OUT|PAID)"/,
    );
    const cashierValues = JSON.stringify(
      (await sheetText(await excel("cashier", cashier))).getSheetValues(),
    );
    expect(cashierValues).toContain("Đã thanh toán");
    expect(cashierValues).not.toMatch(/"(PAID|ACTIVE)"/);
  });
  it("daily revenue subtotals per source: AGODA 3 nights 1.65m, walk-in 2 nights 2.18m", async () => {
    expect(dailyRevenue.sources).toEqual([
      {
        source: "AGODA",
        roomNights: 3,
        roomRevenueVnd: 1650000,
        totalVnd: 1650000,
      },
      {
        source: WALK_IN,
        roomNights: 2,
        roomRevenueVnd: 2180000,
        totalVnd: 2180000,
      },
    ]);
    const html = reportHtml("daily-revenue", dailyRevenue);
    const table = tableAfter(html, "<h1>");
    expect(table.rows.map((r) => r[0])).toEqual([
      "AGODA",
      "1",
      "2",
      "3",
      "",
      WALK_IN,
      "4",
      "5",
      "",
    ]);
    expect(table.rows[4]).toContain("Cộng AGODA (3 đêm)");
    expect(table.rows[4]!.at(-1)).toBe("1.650.000");
    expect(table.rows[8]).toContain(`Cộng ${WALK_IN} (2 đêm)`);
    expect(table.rows[8]!.at(-1)).toBe("2.180.000");
    expect(html).toContain("<td>Tiền phòng</td><td>3.830.000</td>");
    const sheet = await sheetText(await excel("daily-revenue", dailyRevenue));
    const subtotal = sheet
      .getSheetValues()
      .find((r) => Array.isArray(r) && r.includes("Cộng AGODA (3 đêm)"));
    expect(subtotal).toContain(1650000);
  });
  it("renders the cashier sample to PDF when Chromium is installed", async (context) => {
    try {
      await access(chromium.executablePath());
    } catch {
      context.skip();
      return;
    }
    const buffer = await pdf("cashier", cashier);
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    if (process.env.BE15_SAMPLE_DIR) {
      await mkdir(process.env.BE15_SAMPLE_DIR, { recursive: true });
      await writeFile(join(process.env.BE15_SAMPLE_DIR, "cashier.pdf"), buffer);
      await writeFile(
        join(process.env.BE15_SAMPLE_DIR, "daily-revenue.pdf"),
        await pdf("daily-revenue", dailyRevenue),
      );
    }
  });
});
