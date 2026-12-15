import { z } from "zod";
import {
  Vnd,
  Usd,
  IsoDate,
  IsoDateTime,
  Uuid,
  CurrencyCode,
  PageQuery,
  page,
} from "./common";

const PositiveVnd = Vnd.refine((v) => v > 0, "Must be positive");
const Text = z.string().trim().min(1).max(2000);
const DateOnly = IsoDate.refine(
  (v) =>
    Number.isFinite(Date.parse(`${v}T00:00:00Z`)) &&
    new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v,
  "Invalid calendar date",
);
const BoolQuery = z
  .enum(["true", "false"])
  .transform((v) => v === "true")
  .or(z.boolean());
export const FinanceCancel = z.object({ reason: Text }).strict();
export const FinanceMoney = z
  .object({
    currencyCode: CurrencyCode.default("VND"),
    amount: Vnd.nonnegative().default(0),
    amountUsd: Usd.default("0.00"),
    exchangeRate: PositiveVnd.default(1),
    paymentMethodId: Uuid,
  })
  .strict()
  .refine(
    (v) =>
      v.currencyCode === "VND"
        ? v.amount > 0 &&
          v.exchangeRate === 1 &&
          /^0(?:\.0{1,2})?$/.test(v.amountUsd)
        : v.amount === 0 &&
          !v.amountUsd.startsWith("-") &&
          /[1-9]/.test(v.amountUsd),
    "Invalid currency amount",
  );
export const CreateDeposit = FinanceMoney.safeExtend({
  reservationId: Uuid,
  reservationRoomId: Uuid.optional(),
  receivedAt: IsoDateTime.optional(),
  note: Text.optional(),
});
export type CreateDeposit = z.infer<typeof CreateDeposit>;
export const RefundDeposit = z
  .object({
    amount: Vnd.nonnegative().default(0),
    amountUsd: Usd.default("0.00"),
    refundedAt: IsoDateTime.optional(),
  })
  .strict();
export type RefundDeposit = z.infer<typeof RefundDeposit>;
const Stamp = {
  id: Uuid,
  createdAt: IsoDateTime,
  createdBy: Uuid.nullable(),
  createdByName: z.string().nullable(),
};
const Cancellation = {
  cancelReason: z.string().nullable(),
  cancelledAt: IsoDateTime.nullable(),
  cancelledBy: Uuid.nullable(),
  cancelledByName: z.string().nullable(),
};
export const Deposit = z.object({
  ...Stamp,
  ...Cancellation,
  code: z.string(),
  reservationId: Uuid,
  reservationRoomId: Uuid.nullable(),
  amount: Vnd,
  amountVnd: Vnd,
  amountUsd: Usd,
  currencyCode: CurrencyCode,
  exchangeRate: Vnd,
  paymentMethodId: Uuid,
  receivedAt: IsoDateTime,
  cashierId: Uuid,
  cashierName: z.string().nullable(),
  note: z.string().nullable(),
  status: z.enum(["ACTIVE", "APPLIED", "REFUNDED", "CANCELLED"]),
  refundAmount: Vnd,
  refundAmountUsd: Usd,
  refundedAt: IsoDateTime.nullable(),
  refundedBy: Uuid.nullable(),
  refundedByName: z.string().nullable(),
  availableVnd: Vnd,
});
export type Deposit = z.infer<typeof Deposit>;
const Search = PageQuery.extend({
  code: z.string().optional(),
  createdFrom: DateOnly.optional(),
  createdTo: DateOnly.optional(),
});
export const DepositSearchQuery = Search.extend({
  reservationId: Uuid.optional(),
  reservationCode: z.string().optional(),
  invoiceCode: z.string().optional(),
  receivedFrom: DateOnly.optional(),
  receivedTo: DateOnly.optional(),
  cancelled: BoolQuery.optional(),
  status: Deposit.shape.status.optional(),
}).strict();
export type DepositSearchQuery = z.infer<typeof DepositSearchQuery>;
export const DepositSearchResponse = page(Deposit);
export const FolioQuery = z
  .object({ reservationRoomId: Uuid.optional() })
  .strict();
export const FolioLine = z.object({
  reservationRoomId: Uuid,
  roomNightId: Uuid,
  stayDate: IsoDate,
  priceVnd: Vnd,
  discountVnd: Vnd,
  amountVnd: Vnd,
  invoiced: z.boolean(),
});
export const FolioRoom = z.object({
  reservationRoomId: Uuid,
  roomNumber: z.string().nullable(),
  totalVnd: Vnd,
  discountVnd: Vnd,
  depositVnd: Vnd,
  paidVnd: Vnd,
  transfersInVnd: Vnd,
  transfersOutVnd: Vnd,
  remainingVnd: Vnd,
});
export const PaymentTransfer = z.object({
  ...Stamp,
  ...Cancellation,
  fromReservationRoomId: Uuid,
  toReservationId: Uuid,
  amountVnd: Vnd,
  status: z.enum(["ACTIVE", "CANCELLED"]),
});
export type PaymentTransfer = z.infer<typeof PaymentTransfer>;
export const CreatePaymentTransfer = z
  .object({
    fromReservationRoomId: Uuid,
    toReservationId: Uuid,
    amountVnd: PositiveVnd,
  })
  .strict();
export type CreatePaymentTransfer = z.infer<typeof CreatePaymentTransfer>;
export const Folio = FolioRoom.omit({
  reservationRoomId: true,
  roomNumber: true,
}).extend({
  reservationId: Uuid,
  rooms: z.array(FolioRoom),
  lines: z.array(FolioLine),
  deposits: z.array(Deposit),
  transfers: z.array(PaymentTransfer),
});
export type Folio = z.infer<typeof Folio>;
export const InvoicePrintFlags = z
  .object({
    combineRooms: z.boolean().default(false),
    groupByPrice: z.boolean().default(false),
    hidePrice: z.boolean().default(false),
    multipleCurrencies: z.boolean().default(false),
    wholeGroup: z.boolean().default(false),
  })
  .strict();
export const InvoiceSelection = z
  .object({
    reservationRoomId: Uuid,
    roomNightIds: z.array(Uuid).min(1).optional(),
  })
  .strict();
export const CreateInvoice = z
  .object({
    reservationId: Uuid,
    wholeGroup: z.boolean().default(false),
    lines: z.array(InvoiceSelection).default([]),
    transferIds: z.array(Uuid).default([]),
    payments: z.array(FinanceMoney).default([]),
    deposits: z
      .array(z.object({ depositId: Uuid, appliedVnd: PositiveVnd }).strict())
      .default([]),
    totalVnd: Vnd.nonnegative(),
    receiptType: z.enum(["NORMAL", "VAT"]).default("NORMAL"),
    customerName: Text.optional(),
    companyId: Uuid.optional(),
    taxCode: Text.optional(),
    address: Text.optional(),
    printFlags: InvoicePrintFlags.default({
      combineRooms: false,
      groupByPrice: false,
      hidePrice: false,
      multipleCurrencies: false,
      wholeGroup: false,
    }),
  })
  .strict()
  .refine(
    (v) => v.wholeGroup || v.lines.length > 0 || v.transferIds.length > 0,
    "Select nights or transfers",
  );
export type CreateInvoice = z.infer<typeof CreateInvoice>;
export const InvoiceLine = z.object({
  id: Uuid,
  reservationRoomId: Uuid,
  roomNightId: Uuid.nullable(),
  paymentTransferId: Uuid.nullable(),
  description: z.string(),
  amountVnd: Vnd,
});
export const Invoice = z.object({
  ...Stamp,
  ...Cancellation,
  code: z.string(),
  reservationId: Uuid,
  receiptType: z.enum(["NORMAL", "VAT"]),
  customerName: z.string().nullable(),
  companyId: Uuid.nullable(),
  taxCode: z.string().nullable(),
  address: z.string().nullable(),
  status: z.enum(["PAID", "CANCELLED"]),
  paidAt: IsoDateTime,
  cashierId: Uuid,
  cashierName: z.string().nullable(),
  printFlags: InvoicePrintFlags,
  lines: z.array(InvoiceLine),
  payments: z.array(
    z.object({
      id: Uuid,
      amount: Vnd,
      amountUsd: Usd,
      exchangeRate: Vnd,
      amountVnd: Vnd,
      currencyCode: CurrencyCode,
      paymentMethodId: Uuid,
    }),
  ),
  deposits: z.array(z.object({ depositId: Uuid, appliedVnd: Vnd })),
  totalVnd: Vnd,
  creditAppliedVnd: Vnd.optional(),
  paidVnd: Vnd,
  remainingVnd: Vnd,
});
export type Invoice = z.infer<typeof Invoice>;
export const InvoiceSearchQuery = Search.extend({
  reservationId: Uuid.optional(),
  reservationCode: z.string().optional(),
  guestName: z.string().optional(),
  groupName: z.string().optional(),
  arrivalFrom: DateOnly.optional(),
  arrivalTo: DateOnly.optional(),
  departureFrom: DateOnly.optional(),
  departureTo: DateOnly.optional(),
  paidFrom: DateOnly.optional(),
  paidTo: DateOnly.optional(),
  companyId: Uuid.optional(),
  paymentMethodId: Uuid.optional(),
  roomId: Uuid.optional(),
  status: Invoice.shape.status.optional(),
  createdBy: Uuid.optional(),
}).strict();
export type InvoiceSearchQuery = z.infer<typeof InvoiceSearchQuery>;
export const InvoiceSearchResponse = page(Invoice);
/** All 21 reasons are supplied by GET /catalog voucherReasons; IDs stay catalog-owned. */
export const VoucherReason = z.object({
  id: Uuid,
  code: z.string(),
  name: z.string(),
});
export const CreatePaymentVoucher = z
  .object({
    receiver: Text,
    address: Text.optional(),
    accountingDate: DateOnly,
    paymentMethodId: Uuid,
    reasonId: Uuid,
    amount: PositiveVnd,
    note: Text.optional(),
  })
  .strict();
export type CreatePaymentVoucher = z.infer<typeof CreatePaymentVoucher>;
export const UpdatePaymentVoucher = CreatePaymentVoucher.partial();
export type UpdatePaymentVoucher = z.infer<typeof UpdatePaymentVoucher>;
export const PaymentVoucher = CreatePaymentVoucher.extend({
  ...Stamp,
  code: z.string(),
  address: z.string().nullable(),
  note: z.string().nullable(),
  deletedAt: IsoDateTime.nullable(),
  deletedBy: Uuid.nullable(),
  deletedByName: z.string().nullable(),
  ...Cancellation,
}).strip();
export type PaymentVoucher = z.infer<typeof PaymentVoucher>;
export const PaymentVoucherSearchQuery = Search.extend({
  accountingFrom: DateOnly.optional(),
  accountingTo: DateOnly.optional(),
  reasonId: Uuid.optional(),
  deleted: BoolQuery.optional(),
}).strict();
export type PaymentVoucherSearchQuery = z.infer<
  typeof PaymentVoucherSearchQuery
>;
export const PaymentVoucherSearchResponse = page(PaymentVoucher);
export const DebtQuery = z.object({ companyId: Uuid.optional() }).strict();
export const DebtResponse = z.object({
  items: z.array(
    z.object({
      companyId: Uuid.nullable(),
      companyName: z.string().nullable(),
      amountVnd: Vnd,
    }),
  ),
});
