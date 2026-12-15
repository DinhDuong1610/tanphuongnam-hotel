import ExcelJS from "exceljs";
import { chromium } from "playwright";
import { ServiceUnavailableException } from "@nestjs/common";
import type {
  CashierReportResponse,
  ReportName,
  ReportResponse,
} from "@tpn/contracts";
import {
  dateTime,
  documentHtml,
  escapeHtml,
  table,
} from "../print/print.helpers";

// Keep the legacy column order in both exports, with new F16 metrics appended.
const labels: Record<string, string> = {
  date: "Ngày",
  period: "Kỳ",
  section: "Mục",
  methodName: "Hình thức thanh toán",
  code: "Số chứng từ",
  staffName: "Nhân viên",
  bookingCode: "Code",
  coBill: "CO bill",
  documentDate: "Ngày chứng từ",
  rooms: "Phòng",
  room: "Phòng số",
  guestName: "Tên khách",
  companyName: "Công ty",
  arrivalDate: "Ngày đến",
  departureDate: "Ngày đi",
  arrivalAt: "Ngày giờ đến",
  departureAt: "Ngày giờ đi",
  totalVnd: "Tổng tiền",
  depositVnd: "Đặt cọc",
  paidVnd: "Đã trả",
  refundVnd: "Trả lại",
  refundDate: "Ngày trả",
  amountVnd: "Số tiền VND",
  amountUsd: "Số tiền USD",
  currencyCode: "Loại tiền",
  status: "Trạng thái",
  checkIn: "Check in",
  checkOut: "Check out",
  arrival: "Đã đến",
  inHouse: "Lưu trú",
  out: "Đã trả phòng",
  guestInHouse: "Khách trong phòng",
  guestArrival: "Số khách đến",
  expectedArrival: "Phòng dự kiến đến",
  expectedOut: "Phòng chuẩn bị trả",
  kind: "Loại đặt phòng",
  roomNights: "Số đêm",
  customerType: "Loại khách",
  guests: "Số khách",
  sellingRateVnd: "Giá bán phòng",
  rackRateVnd: "Giá công bố",
  rateRatio: "Tỉ lệ",
  note: "Ghi chú",
  source: "Nguồn",
  roomRevenueVnd: "Tiền phòng",
  discountVnd: "Giảm giá",
  remainingVnd: "Còn lại",
  dob: "Ngày sinh",
  nationality: "Quốc tịch",
  occupiedRoomNights: "Đêm phòng có khách",
  sellableRoomNights: "Đêm phòng kinh doanh",
  occupancy: "Công suất",
  adrVnd: "ADR",
  revparVnd: "RevPAR",
  debtPaymentsVnd: "Thanh toán công nợ",
  debtVnd: "Công nợ",
  confirmation: "Xác nhận",
  paymentsVnd: "Thanh toán",
  depositsVnd: "Cọc ròng",
  vouchersVnd: "Phiếu chi",
  refundsVnd: "Hoàn cọc",
  grandTotalVnd: "Tổng cộng",
  bookings: "Đặt phòng",
};
const columns: Record<ReportName, string[]> = {
  cashier: [
    "staffName",
    "bookingCode",
    "coBill",
    "documentDate",
    "rooms",
    "guestName",
    "companyName",
    "arrivalDate",
    "departureDate",
    "code",
    "totalVnd",
    "depositVnd",
    "paidVnd",
    "refundVnd",
    "refundDate",
    "amountVnd",
    "currencyCode",
    "amountUsd",
    "status",
  ],
  "room-status-daily": [
    "date",
    "room",
    "checkIn",
    "checkOut",
    "arrival",
    "inHouse",
    "out",
    "guestInHouse",
    "guestArrival",
    "expectedArrival",
    "expectedOut",
  ],
  "monthly-bookings-by-company": [
    "companyName",
    "bookingCode",
    "status",
    "kind",
    "guestName",
    "room",
    "arrivalAt",
    "departureAt",
    "roomNights",
  ],
  "front-desk-room-revenue": [
    "date",
    "bookingCode",
    "guestName",
    "companyName",
    "customerType",
    "room",
    "arrivalAt",
    "departureAt",
    "guests",
    "sellingRateVnd",
    "rackRateVnd",
    "rateRatio",
    "note",
  ],
  "daily-revenue": [
    "date",
    "source",
    "bookingCode",
    "room",
    "guestName",
    "arrivalAt",
    "departureAt",
    "roomRevenueVnd",
    "totalVnd",
  ],
  "stay-list": [
    "bookingCode",
    "guestName",
    "companyName",
    "room",
    "arrivalAt",
    "departureAt",
    "status",
    "guests",
    "totalVnd",
    "discountVnd",
    "depositVnd",
    "paidVnd",
    "remainingVnd",
  ],
  "guests-in-house": [
    "guestName",
    "dob",
    "nationality",
    "room",
    "companyName",
    "arrivalAt",
    "departureAt",
    "bookingCode",
    "status",
  ],
  occupancy: [
    "period",
    "occupiedRoomNights",
    "sellableRoomNights",
    "occupancy",
    "roomRevenueVnd",
    "adrVnd",
    "revparVnd",
  ],
  "company-debt": [
    "companyName",
    "bookingCode",
    "remainingVnd",
    "debtPaymentsVnd",
    "debtVnd",
    "confirmation",
  ],
};
const sections = {
  payments: "1. Chứng từ thanh toán",
  deposits: "2. Chứng từ cọc",
  vouchers: "3. Phiếu chi",
};
// PDF keeps every column the web shows per section (same set as Excel, minus
// columns that are always blank or duplicate in that section).
const sectionColumns: Record<keyof typeof sections, string[]> = {
  payments: [
    "staffName",
    "bookingCode",
    "coBill",
    "documentDate",
    "rooms",
    "guestName",
    "companyName",
    "arrivalDate",
    "departureDate",
    "totalVnd",
    "depositVnd",
    "paidVnd",
    "refundVnd",
    "refundDate",
    "amountVnd",
    "currencyCode",
    "amountUsd",
    "status",
  ],
  deposits: [
    "bookingCode",
    "rooms",
    "coBill",
    "guestName",
    "companyName",
    "staffName",
    "code",
    "depositVnd",
    "documentDate",
    "refundVnd",
    "refundDate",
    "amountVnd",
    "currencyCode",
    "amountUsd",
    "status",
  ],
  vouchers: [
    "code",
    "guestName",
    "staffName",
    "documentDate",
    "paidVnd",
    "status",
  ],
};
/** Vietnamese labels for enum codes; unknown values pass through unchanged. */
export const valueLabels: Record<string, Record<string, string>> = {
  status: {
    TENTATIVE: "Chờ xác nhận",
    CONFIRMED: "Đã xác nhận",
    IN_HOUSE: "Đang ở",
    CHECKED_OUT: "Đã trả phòng",
    CANCELLED: "Đã hủy",
    NO_SHOW: "Không đến",
    PAID: "Đã thanh toán",
    ACTIVE: "Hiệu lực",
    APPLIED: "Đã đối trừ",
    REFUNDED: "Đã hoàn trả",
  },
  kind: { INDIVIDUAL: "Khách lẻ", GROUP: "Đoàn" },
};
const isoDate = (value: string) =>
  value.slice(0, 10).split("-").reverse().join("/");
/** "Ngày: dd/MM/yyyy" for one day, otherwise "Kỳ: dd/MM/yyyy — dd/MM/yyyy". */
export function formatPeriod(period: { from: string; to: string }) {
  return period.from === period.to
    ? `Ngày: ${isoDate(period.from)}`
    : `Kỳ: ${isoDate(period.from)} — ${isoDate(period.to)}`;
}
type Cell = string | number | null;
type DisplayRow = { values: Cell[]; bold?: boolean };
function cells(keys: string[], record: object): Cell[] {
  return keys.map((k) => {
    const value = (record as Record<string, unknown>)[k];
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value))
      return value.includes("T") ? dateTime(new Date(value)) : isoDate(value);
    if (typeof value === "string") return valueLabels[k]?.[value] ?? value;
    return typeof value === "number" ? value : null;
  });
}
export function addExcelHeader(
  sheet: ExcelJS.Worksheet,
  lines: string[],
  columnCount: number,
) {
  for (const text of lines) {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, columnCount);
    row.font = { bold: true };
  }
}
/** Cashier rows of one payment-method group, followed by its bold subtotal. */
function cashierGroup(
  report: CashierReportResponse,
  group: CashierReportResponse["groups"][number],
  keys: string[],
): DisplayRow[] {
  const rows: DisplayRow[] = report.rows
    .filter((r) => r.section === group.section && r.methodId === group.methodId)
    .map((r) => ({ values: cells(keys, r) }));
  const total = cells(keys, group);
  total[0] = `Cộng ${group.methodName}`;
  return [...rows, { values: total, bold: true }];
}
function display(name: ReportName, report: ReportResponse) {
  const keys = columns[name];
  const rows: DisplayRow[] = [];
  if (name === "cashier" && "groups" in report) {
    for (const [section, title] of Object.entries(sections)) {
      rows.push({ values: [title], bold: true });
      for (const g of report.groups.filter((g) => g.section === section)) {
        rows.push({ values: [g.methodName], bold: true });
        rows.push(...cashierGroup(report, g, keys));
      }
    }
  } else if ("sources" in report && report.sources) {
    // Daily revenue: one block per source with its subtotal.
    for (const s of report.sources) {
      rows.push({ values: [s.source], bold: true });
      for (const r of report.rows.filter((r) => r.source === s.source))
        rows.push({ values: cells(keys, r) });
      const total = cells(keys, s);
      total[0] = `Cộng ${s.source} (${s.roomNights} đêm)`;
      total[1] = null;
      rows.push({ values: total, bold: true });
    }
  } else
    for (const r of report.rows as object[])
      rows.push({ values: cells(keys, r) });
  return { keys, rows };
}
export async function excel(
  name: ReportName,
  report: ReportResponse,
): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  book.creator = report.header.generatedByName;
  const sheet = book.addWorksheet(
    name === "cashier" ? "Thu ngân" : report.header.title.slice(0, 31),
  );
  const { keys, rows } = display(name, report);
  sheet.columns = [
    { width: 8 },
    ...keys.map((k) => ({ width: k.endsWith("Vnd") ? 20 : 24 })),
  ];
  addExcelHeader(
    sheet,
    [
      report.header.hotelName,
      report.header.address,
      report.header.title,
      formatPeriod(report.header.period),
      `Lập lúc ${dateTime(new Date(report.header.generatedAt))} · ${report.header.generatedByName}`,
    ],
    keys.length + 1,
  );
  const header = sheet.addRow(["STT", ...keys.map((k) => labels[k] ?? k)]);
  header.font = { bold: true };
  header.alignment = { wrapText: true };
  let index = 0;
  for (const r of rows) {
    const row = sheet.addRow([r.bold ? null : ++index, ...r.values]);
    if (r.values.length === 1)
      sheet.mergeCells(row.number, 2, row.number, keys.length + 1);
    row.font = { bold: !!r.bold };
    keys.forEach((k, i) => {
      row.getCell(i + 2).numFmt =
        k === "rateRatio" || k === "occupancy"
          ? "0.00%"
          : k.endsWith("Vnd")
            ? "#,##0;(#,##0)"
            : "General";
    });
  }
  sheet.addRow(["Tổng cộng"]).font = { bold: true };
  for (const [key, value] of Object.entries(report.totals)) {
    const row = sheet.addRow([labels[key] ?? key, value]);
    row.font = { bold: true };
    row.getCell(2).numFmt = key === "occupancy" ? "0.00%" : "#,##0";
  }
  sheet.views = [{ state: "frozen", ySplit: 6 }];
  sheet.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
  };
  sheet.eachRow((row) =>
    row.eachCell((cell) => {
      cell.alignment = { ...cell.alignment, vertical: "top", wrapText: true };
    }),
  );
  return Buffer.from(await book.xlsx.writeBuffer());
}
const numeric = (k: string) =>
  k.endsWith("Vnd") ||
  k === "amountUsd" ||
  k === "occupancy" ||
  k === "rateRatio" ||
  /^(roomNights|guests|occupiedRoomNights|sellableRoomNights)$/.test(k);
function formatCell(key: string, value: Cell) {
  if (typeof value !== "number") return value ?? "";
  return key === "occupancy" || key === "rateRatio"
    ? `${(value * 100).toFixed(2)}%`
    : value.toLocaleString("vi-VN");
}
/** HTML table; single-cell rows span the table, bold rows are unnumbered subtotals. */
function htmlTable(keys: string[], rows: DisplayRow[], heading = labels) {
  let index = 0;
  const body = rows
    .map((r) => {
      if (r.values.length === 1)
        return `<tr class="group"><td colspan="${keys.length + 1}">${escapeHtml(r.values[0])}</td></tr>`;
      const tds = keys
        .map((k, i) => {
          const cls = numeric(k) ? "num" : /(Date|At)$/.test(k) ? "date" : "";
          return `<td${cls ? ` class="${cls}"` : ""}>${escapeHtml(formatCell(k, r.values[i] ?? null))}</td>`;
        })
        .join("");
      return `<tr${r.bold ? ' class="total"' : ""}><td>${r.bold ? "" : ++index}</td>${tds}</tr>`;
    })
    .join("");
  return `<table><thead><tr><th>STT</th>${keys.map((k) => `<th${numeric(k) ? ' class="num"' : ""}>${escapeHtml(heading[k] ?? k)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
}
export function reportHtml(name: ReportName, report: ReportResponse) {
  let body: string;
  if (name === "cashier" && "groups" in report) {
    body = Object.entries(sections)
      .map(([section, title]) => {
        const keys = sectionColumns[section as keyof typeof sections];
        const heading =
          section === "vouchers"
            ? { ...labels, guestName: "Người nhận" }
            : labels;
        return (
          `<h2>${escapeHtml(title)}</h2>` +
          report.groups
            .filter((g) => g.section === section)
            .map(
              (g) =>
                `<h3>${escapeHtml(g.methodName)}</h3>` +
                htmlTable(keys, cashierGroup(report, g, keys), heading),
            )
            .join("")
        );
      })
      .join("");
  } else {
    const { keys, rows } = display(name, report);
    body = htmlTable(keys, rows);
  }
  return documentHtml(
    report.header.title,
    {
      name: report.header.hotelName,
      address: report.header.address,
      phone: "",
      taxCode: "",
    },
    `<p>${escapeHtml(formatPeriod(report.header.period))}</p><p>Lập lúc: ${escapeHtml(dateTime(new Date(report.header.generatedAt)))} · ${escapeHtml(report.header.generatedByName)}</p>` +
      body +
      '<section class="totals"><h2>Tổng cộng</h2>' +
      table(
        ["Chỉ tiêu", "Giá trị"],
        Object.entries(report.totals).map(([k, v]) => [
          labels[k] ?? k,
          k === "occupancy"
            ? `${(v * 100).toFixed(2)}%`
            : v.toLocaleString("vi-VN"),
        ]),
      ) +
      "</section>",
  )
    .replace("@page{size:A4;", "@page{size:A4 landscape;")
    .replace("margin:15mm", "margin:8mm")
    .replace("line-height:1.5", "line-height:1.25")
    .replace("padding-bottom:12px", "padding-bottom:6px")
    .replace("max-width:180mm", "max-width:281mm")
    .replace("font-size:12px", "font-size:8.5px")
    .replace("table-layout:fixed", "table-layout:auto")
    .replace("padding:6px", "padding:2px 3px")
    .replace(
      "</style>",
      "h1{font-size:16px;margin:6px 0}h2{font-size:12px;margin:6px 0}h3{font-size:10px;margin:4px 0}table{margin:3px 0}th{background:#eee;vertical-align:bottom}td{vertical-align:top}" +
        "td.num,th.num{text-align:right}td.num{white-space:nowrap;overflow-wrap:normal}td.date{overflow-wrap:normal}" +
        "tr.total td{font-weight:bold;background:#f6f6f6}tr.group td{font-weight:bold;background:#e8eef6}.totals table{width:auto;min-width:80mm}</style>",
    )
    .replace(
      /<footer class="signatures">.*?<\/footer>/s,
      `<footer><p>Người lập: ${escapeHtml(report.header.generatedByName)}</p></footer>`,
    );
}
export async function pdf(
  name: ReportName,
  report: ReportResponse,
): Promise<Buffer> {
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
  } catch {
    throw new ServiceUnavailableException(
      "PDF chưa sẵn sàng: cài Chromium bằng npx playwright install chromium.",
    );
  }
  try {
    const page = await browser.newPage();
    await page.route("**/*", (route) => route.abort());
    await page.setContent(reportHtml(name, report), { waitUntil: "load" });
    await page.emulateMedia({ media: "print" });
    return await page.pdf({
      format: "A4",
      landscape: true,
      printBackground: true,
      preferCSSPageSize: true,
    });
  } finally {
    await browser.close();
  }
}
