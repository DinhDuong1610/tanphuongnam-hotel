import type { Deposit, Invoice, PaymentVoucher, Reservation, ReservationRoom } from '@tpn/contracts';
import { formatDisplayDate, formatDisplayDateTime, formatVnd } from '@tpn/ui';

function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function wrapA4Html(title: string, bodyHtml: string): string {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; font-size: 13px; line-height: 1.45; }
    .hdr { display: flex; justify-content: space-between; border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-bottom: 14px; }
    .title { font-size: 18px; font-weight: 700; text-transform: uppercase; }
    .meta { font-size: 12px; color: #475569; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
    th { background: #f1f5f9; font-size: 11px; text-transform: uppercase; }
    .right { text-align: right; font-family: monospace; }
    .badge { display: inline-block; padding: 2px 6px; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 11px; }
    .stamp { color: #b91c1c; border: 1px solid #fca5a5; background: #fef2f2; padding: 6px 10px; margin-bottom: 10px; font-weight: 600; }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

export function renderMockInvoicePrintHtml(
  inv: Invoice,
  reservation: Reservation | undefined,
  options: {
    hidePrice: boolean;
    groupByPrice: boolean;
    currency: 'VND' | 'USD' | 'BOTH';
    combined: boolean;
  },
): string {
  const rate =
    inv.payments.find((p) => p.currencyCode === 'USD' && p.exchangeRate > 1)?.exchangeRate ??
    (reservation?.currency === 'USD' && reservation.exchangeRate > 1
      ? reservation.exchangeRate
      : 25_000);

  const heading =
    inv.receiptType === 'VAT' ? 'HÓA ĐƠN GIÁ TRỊ GIA TĂNG (VAT)' : 'HÓA ĐƠN THANH TOÁN';

  const rowsHtml = options.combined
    ? `<tr>
        <td>Tiền phòng & dịch vụ (${inv.lines.length} dòng)</td>
        <td class="right">${options.hidePrice ? 'Theo hợp đồng' : `${formatVnd(inv.totalVnd)} ₫`}</td>
      </tr>`
    : inv.lines
        .map(
          (l) => `<tr>
            <td>${escapeHtml(l.description)}</td>
            <td class="right">${options.hidePrice ? 'Theo hợp đồng' : `${formatVnd(l.amountVnd)} ₫`}</td>
          </tr>`,
        )
        .join('');

  const usdLine =
    options.currency === 'USD' || options.currency === 'BOTH'
      ? `<p class="meta">Quy đổi USD (1 USD = ${formatVnd(rate)} ₫): <strong>${(inv.totalVnd / rate).toFixed(2)} USD</strong></p>`
      : '';

  return wrapA4Html(
    `Invoice ${inv.code}`,
    `<div class="hdr">
      <div>
        <div class="title">Khách sạn Tân Phương Nam</div>
        <div class="meta">Đặt phòng: ${escapeHtml(reservation?.code ?? inv.reservationId)}</div>
      </div>
      <div style="text-align:right">
        <div class="title">${heading}</div>
        <div class="meta">Số HĐ: <strong>${escapeHtml(inv.code)}</strong></div>
        <div class="meta">Ngày TT: ${escapeHtml(formatDisplayDateTime(inv.paidAt))}</div>
      </div>
    </div>
    ${inv.status === 'CANCELLED' ? `<div class="stamp">ĐÃ HỦY: ${escapeHtml(inv.cancelReason)}</div>` : ''}
    <div class="meta" style="margin-bottom:8px">
      Khách hàng: <strong>${escapeHtml(inv.customerName ?? reservation?.bookerName ?? 'Khách lẻ')}</strong> ·
      <span class="badge">currency=${escapeHtml(options.currency)}</span>
      ${options.hidePrice ? '<span class="badge">hidePrice=true</span>' : ''}
      ${options.groupByPrice ? '<span class="badge">groupByPrice=true</span>' : ''}
      ${options.combined ? '<span class="badge">combined=true</span>' : ''}
    </div>
    <table>
      <thead><tr><th>Nội dung / Diễn giải</th><th class="right">Thành tiền (VNĐ)</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="margin-top:12px;text-align:right">
      <div>Tổng cộng: <strong>${formatVnd(inv.totalVnd)} ₫</strong></div>
      <div>Đã thanh toán: <strong>${formatVnd(inv.paidVnd)} ₫</strong></div>
      <div>Còn lại: <strong>${formatVnd(inv.remainingVnd)} ₫</strong></div>
      ${usdLine}
    </div>`,
  );
}

export function renderMockDepositPrintHtml(
  deposit: Deposit,
  reservation: Reservation | undefined,
): string {
  return wrapA4Html(
    `Deposit ${deposit.code}`,
    `<div class="hdr">
      <div>
        <div class="title">Khách sạn Tân Phương Nam</div>
        <div class="meta">Mã đặt phòng: ${escapeHtml(reservation?.code ?? deposit.reservationId)}</div>
      </div>
      <div style="text-align:right">
        <div class="title">PHIẾU THU TIỀN ĐẶT CỌC</div>
        <div class="meta">Số phiếu: <strong>${escapeHtml(deposit.code)}</strong></div>
        <div class="meta">Ngày thu: ${escapeHtml(formatDisplayDateTime(deposit.receivedAt))}</div>
      </div>
    </div>
    ${deposit.status === 'CANCELLED' ? `<div class="stamp">ĐÃ HỦY: ${escapeHtml(deposit.cancelReason)}</div>` : ''}
    <table>
      <tbody>
        <tr><th>Số tiền đặt cọc</th><td class="right">${formatVnd(deposit.amountVnd)} ₫</td></tr>
        <tr><th>Số dư khả dụng</th><td class="right">${formatVnd(deposit.availableVnd)} ₫</td></tr>
        <tr><th>Thu ngân</th><td>${escapeHtml(deposit.cashierName ?? deposit.createdByName ?? '—')}</td></tr>
        <tr><th>Ghi chú</th><td>${escapeHtml(deposit.note ?? '—')}</td></tr>
      </tbody>
    </table>`,
  );
}

export function renderMockVoucherPrintHtml(voucher: PaymentVoucher): string {
  const isRemoved = Boolean(voucher.deletedAt || voucher.cancelledAt);
  return wrapA4Html(
    `Voucher ${voucher.code}`,
    `<div class="hdr">
      <div>
        <div class="title">Khách sạn Tân Phương Nam</div>
        <div class="meta">Ngày hạch toán: ${escapeHtml(formatDisplayDate(voucher.accountingDate))}</div>
      </div>
      <div style="text-align:right">
        <div class="title">PHIẾU CHI</div>
        <div class="meta">Số phiếu: <strong>${escapeHtml(voucher.code)}</strong></div>
      </div>
    </div>
    ${isRemoved ? `<div class="stamp">${voucher.deletedAt ? 'ĐÃ XÓA MỀM' : 'ĐÃ HỦY'}: ${escapeHtml(voucher.cancelReason)}</div>` : ''}
    <table>
      <tbody>
        <tr><th>Người nhận</th><td>${escapeHtml(voucher.receiver)}</td></tr>
        <tr><th>Địa chỉ</th><td>${escapeHtml(voucher.address ?? '—')}</td></tr>
        <tr><th>Số tiền chi</th><td class="right">${formatVnd(voucher.amount)} ₫</td></tr>
        <tr><th>Ghi chú</th><td>${escapeHtml(voucher.note ?? '—')}</td></tr>
      </tbody>
    </table>`,
  );
}

export function renderMockRegistrationCardHtml(
  reservation: Reservation,
  room: ReservationRoom,
): string {
  const guestRows =
    room.guests.length > 0
      ? room.guests
          .map(
            (g, i) => `<tr>
              <td>${i + 1}${g.isRepresentative ? ' (Đại diện)' : ''}</td>
              <td>${escapeHtml(g.guest.fullName)}</td>
              <td>${escapeHtml(g.guest.nationalityIso3 ?? '—')}</td>
              <td>${escapeHtml(g.guest.idNumber ?? '—')}</td>
              <td>${escapeHtml(g.guest.phone ?? '—')}</td>
            </tr>`,
          )
          .join('')
      : `<tr><td colspan="5">Chưa có thông tin khách lưu trú.</td></tr>`;

  return wrapA4Html(
    `Registration Card ${reservation.code}`,
    `<div class="hdr">
      <div>
        <div class="title">Khách sạn Tân Phương Nam</div>
        <div class="meta">PHIẾU ĐĂNG KÝ KHÁCH LƯU TRÚ (REGISTRATION CARD)</div>
      </div>
      <div style="text-align:right">
        <div class="meta">Mã ĐP: <strong>${escapeHtml(reservation.code)}</strong></div>
        <div class="meta">Phòng: <strong>${escapeHtml(room.roomNumber ?? room.roomClassCode)}</strong></div>
      </div>
    </div>
    <table>
      <tbody>
        <tr><th>Hạng phòng</th><td>${escapeHtml(room.roomClassCode)}</td><th>Trạng thái</th><td>${escapeHtml(room.status)}</td></tr>
        <tr><th>Ngày giờ đến</th><td>${escapeHtml(formatDisplayDateTime(room.arrivalAt))}</td><th>Ngày giờ đi</th><td>${escapeHtml(formatDisplayDateTime(room.departureAt))}</td></tr>
        <tr><th>Số khách / Ăn sáng</th><td>${room.adults} NL / ${room.children} TE / ${room.breakfast} AS</td><th>Số đêm</th><td>${room.nights}</td></tr>
      </tbody>
    </table>
    <table>
      <thead><tr><th>#</th><th>Họ tên</th><th>Quốc tịch</th><th>CCCD / Hộ chiếu</th><th>SĐT</th></tr></thead>
      <tbody>${guestRows}</tbody>
    </table>`,
  );
}
