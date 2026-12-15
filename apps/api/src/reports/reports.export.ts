import ExcelJS from "exceljs";
import { chromium } from "playwright";
import { ServiceUnavailableException } from "@nestjs/common";
import type { ReportName, ReportResponse } from "@tpn/contracts";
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
    "arrivalAt",
    "departureAt",
    "bookingCode",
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
type DisplayRow = { values: (string | number | null)[]; bold?: boolean };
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
function display(name: ReportName, report: ReportResponse) {
  const keys = columns[name];
  const values = (r: object) =>
    keys.map((k) => {
      const value = (r as Record<string, unknown>)[k];
      if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value))
        return value.includes("T")
          ? dateTime(new Date(value))
          : value.slice(0, 10).split("-").reverse().join("/");
      return typeof value === "number" || typeof value === "string"
        ? value
        : null;
    });
  const rows: DisplayRow[] = [];
  if (name === "cashier" && "groups" in report) {
    for (const [section, title] of Object.entries(sections)) {
      rows.push({ values: [title], bold: true });
      for (const g of report.groups.filter((g) => g.section === section)) {
        rows.push({ values: [g.methodName], bold: true });
        for (const r of report.rows.filter(
          (r) => r.section === section && r.methodId === g.methodId,
        ))
          rows.push({ values: values(r) });
        const total = values(g);
        total[0] = `Cộng ${g.methodName}`;
        rows.push({ values: total, bold: true });
      }
    }
  } else for (const r of report.rows) rows.push({ values: values(r) });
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
      `${report.header.period.from} — ${report.header.period.to}`,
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
export function reportHtml(name: ReportName, report: ReportResponse) {
  const { keys, rows } = display(name, report);
  const formatted = rows.map((r) =>
    r.values.map((v, i) =>
      typeof v === "number"
        ? keys[i] === "occupancy" || keys[i] === "rateRatio"
          ? `${(v * 100).toFixed(2)}%`
          : v.toLocaleString("vi-VN")
        : v,
    ),
  );
  let body = table(
    ["STT", ...keys.map((k) => labels[k] ?? k)],
    formatted.map((r, i) => [i + 1, ...r]),
  );
  if (name === "cashier" && "groups" in report) {
    const sectionColumns = {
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
        "currencyCode",
        "amountUsd",
        "status",
      ],
      vouchers: ["code", "guestName", "staffName", "documentDate", "paidVnd"],
    };
    body = Object.entries(sections)
      .map(([section, title]) => {
        const selected = sectionColumns[section as keyof typeof sectionColumns];
        return (
          `<h2>${escapeHtml(title)}</h2>` +
          report.groups
            .filter((g) => g.section === section)
            .map((g) => {
              const records: object[] = report.rows.filter(
                (r) => r.section === section && r.methodId === g.methodId,
              );
              records.push({ ...g, bookingCode: "Cộng", code: "Cộng" });
              return (
                `<h3>${escapeHtml(g.methodName)}</h3><table><thead><tr><th>STT</th>${selected.map((k) => `<th>${escapeHtml(labels[k])}</th>`).join("")}</tr></thead><tbody>` +
                records
                  .map((r, index) => {
                    const record = r as Record<string, unknown>;
                    return (
                      `<tr${index === records.length - 1 ? ' style="font-weight:bold"' : ""}><td>${index === records.length - 1 ? "" : index + 1}</td>` +
                      selected
                        .map((k) => {
                          let v = record[k] ?? "";
                          if (typeof v === "number")
                            v = v.toLocaleString("vi-VN");
                          if (
                            typeof v === "string" &&
                            /^\d{4}-\d{2}-\d{2}/.test(v)
                          )
                            v = v.includes("T")
                              ? dateTime(new Date(v))
                              : v.slice(0, 10).split("-").reverse().join("/");
                          return `<td${/Date$/.test(k) ? ' style="white-space:nowrap"' : ""}>${escapeHtml(v)}</td>`;
                        })
                        .join("") +
                      "</tr>"
                    );
                  })
                  .join("") +
                "</tbody></table>"
              );
            })
            .join("")
        );
      })
      .join("");
  }
  return documentHtml(
    report.header.title,
    {
      name: report.header.hotelName,
      address: report.header.address,
      phone: "",
      taxCode: "",
    },
    `<p>Kỳ: ${escapeHtml(report.header.period.from)} — ${escapeHtml(report.header.period.to)}</p><p>Lập lúc: ${escapeHtml(dateTime(new Date(report.header.generatedAt)))} · ${escapeHtml(report.header.generatedByName)}</p>` +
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
    .replace("margin:15mm", "margin:10mm")
    .replace("line-height:1.5", "line-height:1.3")
    .replace("padding-bottom:12px", "padding-bottom:6px")
    .replace("max-width:180mm", "max-width:267mm")
    .replace("font-size:12px", "font-size:9px")
    .replace("table-layout:fixed", "table-layout:auto")
    .replace("padding:6px", "padding:4px")
    .replace(
      "</style>",
      "h1{font-size:18px;margin:8px 0}h2{font-size:13px;margin:6px 0}h3{font-size:10px;margin:4px 0}table{margin:4px 0}th{background:#eee}</style>",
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
