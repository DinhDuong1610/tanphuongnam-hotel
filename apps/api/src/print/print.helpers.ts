/** All interpolated database/config values pass through these text helpers. */
export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
export function vnd(value: bigint) {
  return `${value.toLocaleString("vi-VN")} ₫`;
}
export function usd(cents: bigint) {
  const abs = cents < 0n ? -cents : cents;
  return `${cents < 0n ? "-" : ""}$${abs / 100n}.${String(abs % 100n).padStart(2, "0")}`;
}
export function dateTime(value: Date | null) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(value);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get("day")}/${get("month")}/${get("year")} ${get("hour")}:${get("minute")}`;
}
export const dateOnly = (value: Date | null) => dateTime(value).slice(0, 10);
export const fields = (values: [string, unknown][]) =>
  `<dl>${values.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>`;
export const table = (headers: string[], rows: unknown[][]) =>
  `<table><thead><tr>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((v) => `<td>${escapeHtml(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
export function documentHtml(
  title: string,
  hotel: { name: string; address: string; phone: string; taxCode: string },
  body: string,
) {
  const contact = [
    hotel.phone.trim() && `Điện thoại: ${escapeHtml(hotel.phone.trim())}`,
    hotel.taxCode.trim() && `MST: ${escapeHtml(hotel.taxCode.trim())}`,
  ]
    .filter(Boolean)
    .join(" · ");
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>
  @page{size:A4;margin:15mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#111;line-height:1.5;margin:0 auto;max-width:180mm;font-size:12px}header{text-align:center;border-bottom:1px solid #444;padding-bottom:12px}h1{font-size:21px;text-align:center}h2{font-size:16px}p{margin:4px 0}dl{display:grid;grid-template-columns:42mm 1fr;gap:4px}dt{font-weight:bold}dd{margin:0;overflow-wrap:anywhere}table{width:100%;border-collapse:collapse;margin:12px 0;table-layout:fixed}td,th{border:1px solid #777;padding:6px;text-align:left;overflow-wrap:anywhere}thead{display:table-header-group}tr,section{break-inside:avoid}.signatures{display:flex;justify-content:space-around;margin-top:28px;min-height:30mm}.signatures p{text-align:center}@media print{body{max-width:none;margin:0}header{color:#000}h1,h2{break-after:avoid}a{color:inherit;text-decoration:none}}
  </style></head><body><header><h2>${escapeHtml(hotel.name)}</h2><p>${escapeHtml(hotel.address)}</p>${contact ? `<p>${contact}</p>` : ""}</header><h1>${escapeHtml(title)}</h1>${body}<footer class="signatures"><p>Khách hàng / Người nhận<br>(Ký, ghi rõ họ tên)</p><p>Lễ tân / Thu ngân<br>(Ký, ghi rõ họ tên)</p></footer></body></html>`;
}
