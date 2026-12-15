import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InvoicePrintFlags, type InvoicePrintQuery } from "@tpn/contracts";
import { PrismaService } from "../prisma.module";
import { BusinessRuleException } from "../common/errors";
import {
  cents,
  invoiceInclude,
  invoiceCredit,
  moneyVnd,
  sum,
} from "../finance/finance.helpers";
import {
  dateOnly,
  dateTime,
  documentHtml,
  escapeHtml,
  fields,
  table,
  usd,
  vnd,
} from "./print.helpers";

const printInvoiceInclude = {
  ...invoiceInclude,
  reservation: true,
  company: true,
  invoiceLineInvoiceIdRecords: {
    orderBy: { id: "asc" as const },
    include: { reservationRoom: { include: { room: true } }, roomNight: true },
  },
} as const;

@Injectable()
export class PrintService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}
  private page(title: string, body: string) {
    return documentHtml(
      title,
      {
        name:
          this.config.get<string>("HOTEL_NAME") ?? "KHÁCH SẠN TÂN PHƯƠNG NAM",
        address: this.config.get<string>("HOTEL_ADDRESS") ?? "",
        phone: this.config.get<string>("HOTEL_PHONE") ?? "",
        taxCode: this.config.get<string>("HOTEL_TAX_CODE") ?? "",
      },
      body,
    );
  }
  async invoice(id: string, query: InvoicePrintQuery) {
    return this.db.$transaction(
      async (tx) => {
        const source = await tx.invoice.findUnique({
          where: { id },
          include: printInvoiceInclude,
        });
        if (!source) throw new NotFoundException();
        const flags = InvoicePrintFlags.parse(source.printFlags);
        const combined =
          query.combined ??
          (flags.wholeGroup && source.reservation.kind === "GROUP");
        if (combined && source.reservation.kind !== "GROUP")
          throw new BusinessRuleException("Chỉ in gộp cho đặt phòng đoàn.");
        const bills = combined
          ? await tx.invoice.findMany({
              where: { reservationId: source.reservationId, status: "PAID" },
              include: printInvoiceInclude,
              orderBy: [{ paidAt: "asc" }, { id: "asc" }],
            })
          : [source];
        const hidePrice = query.hidePrice ?? flags.hidePrice;
        const groupByPrice = query.groupByPrice ?? flags.groupByPrice;
        const currency =
          query.currency ?? (flags.multipleCurrencies ? "BOTH" : "VND");
        // Prefer a captured USD rate; VND bookings have exchangeRate=1, which is not a USD rate.
        const usdPayment = source.invoicePaymentInvoiceIdRecords.find(
          (p) => p.currencyCode === "USD",
        );
        const rate =
          usdPayment?.exchangeRate ??
          (source.reservation.currencyCode === "USD"
            ? source.reservation.exchangeRate
            : ((await tx.currency.findUnique({ where: { code: "USD" } }))
                ?.rateToVnd ?? 0n));
        if (currency !== "VND" && rate <= 0n)
          throw new BusinessRuleException("Thiếu tỷ giá USD.");
        const format = (amount: bigint) => {
          const negative = amount < 0n;
          const abs = negative ? -amount : amount;
          const converted =
            rate > 0n
              ? ((abs * 100n + rate / 2n) / rate) * (negative ? -1n : 1n)
              : 0n;
          return currency === "VND"
            ? vnd(amount)
            : currency === "USD"
              ? usd(converted)
              : `${vnd(amount)} / ${usd(converted)}`;
        };
        const lines = bills.flatMap((b) => b.invoiceLineInvoiceIdRecords);
        const groups = new Map<
          string,
          {
            description: string;
            quantity: number;
            unit: bigint;
            amount: bigint;
          }
        >();
        for (const line of lines) {
          const key = groupByPrice
            ? String(line.amountVnd)
            : flags.combineRooms
              ? line.reservationRoomId
              : line.id;
          const description = line.roomNight
            ? `Phòng ${line.reservationRoom.room?.number ?? "chưa gán"} · ${dateOnly(line.roomNight.stayDate)}`
            : line.paymentTransferId
              ? "Chuyển thanh toán"
              : line.description;
          const group = groups.get(key) ?? {
            description: groupByPrice
              ? "Tiền phòng"
              : flags.combineRooms
                ? `Phòng ${line.reservationRoom.room?.number ?? "chưa gán"}`
                : description,
            quantity: 0,
            unit: line.amountVnd,
            amount: 0n,
          };
          group.quantity++;
          group.amount += line.amountVnd;
          groups.set(key, group);
        }
        const gross = sum(lines.map((l) => l.amountVnd));
        const applied = sum(
          bills
            .flatMap((b) => b.invoiceDepositInvoiceIdRecords)
            .map((d) => d.appliedVnd),
        );
        const paid = sum(
          bills
            .flatMap((b) => b.invoicePaymentInvoiceIdRecords)
            .map((p) => p.amountVnd),
        );
        const creditApplied = sum(bills.map((b) => b.creditAppliedVnd));
        const remaining =
          sum(bills.map((b) => -invoiceCredit(b))) -
          (combined ? 0n : creditApplied);
        const rows = [...groups.values()].map((g) =>
          hidePrice
            ? [g.description, g.quantity]
            : [
                g.description,
                g.quantity,
                groupByPrice ? format(g.unit) : "",
                format(g.amount),
              ],
        );
        const header = fields([
          ["Số hóa đơn", bills.map((b) => b.code).join(", ")],
          ["Đặt phòng", source.reservation.code],
          ["Đoàn", source.reservation.groupName],
          ["Khách hàng", source.customerName ?? source.reservation.bookerName],
          ["Công ty", source.company?.name],
          ["Mã số thuế", source.taxCode ?? source.company?.taxCode],
          ["Địa chỉ", source.address ?? source.company?.address],
          ["Ngày thanh toán", dateTime(source.paidAt)],
          ["Thu ngân", source.cashier.fullName],
          ["Loại hóa đơn", source.receiptType === "VAT" ? "VAT" : "Thường"],
          [
            "Trạng thái",
            source.status === "CANCELLED" ? "ĐÃ HỦY" : "Đã thanh toán",
          ],
          ["Lý do hủy", source.cancelReason],
          ...(currency === "VND" || hidePrice
            ? []
            : [["Tỷ giá USD/VNĐ", vnd(rate)] as [string, unknown]]),
        ]);
        const totals = hidePrice
          ? ""
          : fields([
              ["Tiền phòng (sau giảm giá)", format(gross)],
              ["Cọc đã trừ", format(applied)],
              ["Tổng thanh toán", format(gross - applied)],
              ["Đã thanh toán", format(paid)],
              ...(!combined && creditApplied > 0n
                ? [
                    ["Tín dụng đã trừ", format(creditApplied)] as [
                      string,
                      unknown,
                    ],
                  ]
                : []),
              ["Còn lại", format(remaining)],
            ]);
        const payments = hidePrice
          ? ""
          : table(
              ["Phương thức thanh toán", "Số tiền"],
              (
                await tx.invoicePayment.findMany({
                  where: { invoiceId: { in: bills.map((b) => b.id) } },
                  include: { paymentMethod: true },
                  orderBy: { id: "asc" },
                })
              ).map((p) => [p.paymentMethod.name, format(p.amountVnd)]),
            );
        return this.page(
          combined ? "HÓA ĐƠN TỔNG HỢP ĐOÀN" : "HÓA ĐƠN THANH TOÁN",
          header +
            table(
              hidePrice
                ? ["Nội dung", "Số lượng"]
                : ["Nội dung", "Số lượng", "Đơn giá", "Thành tiền"],
              rows,
            ) +
            totals +
            payments,
        );
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  async deposit(id: string) {
    const row = await this.db.deposit.findUnique({
      where: { id },
      include: { reservation: true, cashier: true, paymentMethod: true },
    });
    if (!row) throw new NotFoundException();
    return this.page(
      "PHIẾU THU TIỀN CỌC",
      fields([
        ["Số phiếu", row.code],
        ["Đặt phòng", row.reservation.code],
        ["Người nộp", row.reservation.bookerName],
        ["Ngày thu", dateTime(row.receivedAt)],
        ["Thu ngân", row.cashier.fullName],
        ["Phương thức thanh toán", row.paymentMethod.name],
        [
          "Số tiền",
          row.currencyCode === "USD"
            ? usd(cents(row.amountUsd.toString()))
            : vnd(row.amount),
        ],
        ["Quy đổi VNĐ", vnd(moneyVnd(row))],
        ["Tỷ giá", vnd(row.exchangeRate)],
        [
          "Trạng thái",
          {
            ACTIVE: "Đang hiệu lực",
            CANCELLED: "ĐÃ HỦY",
            REFUNDED: "Đã hoàn cọc",
            APPLIED: "Đã trừ cọc",
          }[row.status],
        ],
        [
          "Đã hoàn",
          row.currencyCode === "USD"
            ? usd(cents(row.refundAmountUsd.toString()))
            : vnd(row.refundAmount),
        ],
        ["Ngày hoàn", dateTime(row.refundedAt)],
        ["Ngày hủy", dateTime(row.cancelledAt)],
        ["Lý do hủy", row.cancelReason],
        ["Ghi chú", row.note],
      ]),
    );
  }

  async voucher(id: string) {
    const row = await this.db.paymentVoucher.findUnique({
      where: { id },
      include: { createdByUser: true, paymentMethod: true, reason: true },
    });
    if (!row) throw new NotFoundException();
    return this.page(
      "PHIẾU CHI",
      fields([
        ["Số phiếu", row.code],
        ["Người tạo", row.createdByUser?.fullName],
        ["Ngày tạo", dateTime(row.createdAt)],
        ["Ngày hạch toán", dateOnly(row.accountingDate)],
        ["Người nhận", row.receiver],
        ["Địa chỉ", row.address],
        ["Lý do chi", row.reason.name],
        ["Phương thức thanh toán", row.paymentMethod.name],
        ["Số tiền", vnd(row.amount)],
        ["Ghi chú", row.note],
        [
          "Trạng thái",
          row.deletedAt
            ? "ĐÃ XÓA"
            : row.cancelledAt
              ? "ĐÃ HỦY"
              : "Đang hiệu lực",
        ],
        ["Lý do hủy", row.cancelReason],
      ]),
    );
  }

  async registration(id: string) {
    const row = await this.db.reservationRoom.findUnique({
      where: { id },
      include: {
        room: true,
        roomClass: true,
        reservation: true,
        reservationGuestReservationRoomIdRecords: {
          include: { guest: { include: { nationality: true } } },
          orderBy: [{ isRepresentative: "desc" }, { id: "asc" }],
        },
      },
    });
    if (!row) throw new NotFoundException();
    return this.page(
      "PHIẾU ĐĂNG KÝ LƯU TRÚ",
      fields([
        ["Đặt phòng", row.reservation.code],
        ["Phòng", row.room?.number],
        ["Hạng phòng", row.roomClass.name],
        ["Giờ đến dự kiến", dateTime(row.arrivalAt)],
        ["Giờ đến thực tế", dateTime(row.checkedInAt)],
        ["Ngày dự kiến đi", dateTime(row.departureAt)],
        ["Ngày đi thực tế", dateTime(row.checkedOutAt)],
        ["Số người lớn / trẻ em", `${row.adults} / ${row.children}`],
      ]) +
        row.reservationGuestReservationRoomIdRecords
          .map(
            ({ guest: g }, index) =>
              `<section><h2>Khách ${index + 1}: ${escapeHtml(g.fullName)}</h2>${fields(
                [
                  ["Họ tên", g.fullName],
                  ["Ngày sinh", dateOnly(g.dob)],
                  [
                    "Giới tính",
                    g.gender === "MALE"
                      ? "Nam"
                      : g.gender === "FEMALE"
                        ? "Nữ"
                        : "",
                  ],
                  ["Quốc tịch", g.nationality?.nameVi ?? g.nationalityIso3],
                  ["Loại giấy tờ", g.idType],
                  ["CCCD / CMND / Hộ chiếu", g.idNumber],
                  ["Tỉnh / Thành phố", g.province],
                  ["Phường / Xã", g.ward],
                  ["Địa chỉ thường trú", g.addressLine],
                  ["Điện thoại", g.phone],
                  ["Loại thị thực", g.visaType],
                  ["Số thị thực", g.visaNumber],
                  ["Ngày nhập cảnh", dateOnly(g.entryDate)],
                  ["Cửa khẩu nhập cảnh", g.entryPort],
                  ["Mục đích", g.entryPurpose],
                ],
              )}</section>`,
          )
          .join(""),
    );
  }
}
