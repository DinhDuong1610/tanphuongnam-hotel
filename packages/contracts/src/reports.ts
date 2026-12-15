import { z } from "zod";
import { IsoDateTime, Vnd, Usd, ReservationRoomStatus } from "./common";

const Date = z.iso.date();
export const ReportFormat = z.enum(["json", "xlsx", "pdf"]).default("json");
const filters = { format: ReportFormat, companyId: z.uuid().optional() };
const range = z
  .object({ from: Date, to: Date, ...filters })
  .strict()
  .refine(
    (q) =>
      q.from <= q.to &&
      globalThis.Date.parse(q.to) - globalThis.Date.parse(q.from) <=
        366 * 86400000,
    { message: "Period must be ordered and at most 367 days" },
  );
export const CashierReportQuery = z
  .object({ date: Date, format: ReportFormat })
  .strict();
export const RoomStatusDailyReportQuery = range;
export const MonthlyBookingsByCompanyReportQuery = z
  .object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), ...filters })
  .strict();
export const FrontDeskRoomRevenueReportQuery = range;
export const DailyRevenueReportQuery = range;
export const StayListReportQuery = range;
export const GuestsInHouseReportQuery = range.safeExtend({
  name: z.string().max(200).optional(),
  room: z.string().max(30).optional(),
  dob: Date.optional(),
  arrivalDate: Date.optional(),
  departureDate: Date.optional(),
});
export const OccupancyReportQuery = range.safeExtend({
  groupBy: z.enum(["day", "month"]).default("day"),
});
export const CompanyDebtReportQuery = range;
export const ReportHeader = z.object({
  hotelName: z.string(),
  address: z.string(),
  title: z.string(),
  period: z.object({ from: Date, to: Date }),
  generatedAt: IsoDateTime,
  generatedByName: z.string(),
});
export type ReportHeader = z.infer<typeof ReportHeader>;
const count = z.number().int().nonnegative();
export const CashierRow = z.object({
  section: z.enum(["payments", "deposits", "vouchers"]),
  methodId: z.uuid(),
  methodName: z.string(),
  code: z.string(),
  bookingCode: z.string(),
  coBill: z.string(),
  staffName: z.string(),
  rooms: z.string(),
  guestName: z.string(),
  companyName: z.string(),
  arrivalDate: z.string(),
  departureDate: z.string(),
  documentDate: z.string(),
  currencyCode: z.string(),
  amountUsd: Usd,
  totalVnd: Vnd,
  depositVnd: Vnd,
  paidVnd: Vnd,
  refundVnd: Vnd,
  refundDate: IsoDateTime.nullable().optional(),
  amountVnd: Vnd,
  status: z.string(),
});
export const CashierGroup = z.object({
  section: CashierRow.shape.section,
  methodId: z.uuid(),
  methodName: z.string(),
  amountVnd: Vnd,
  amountUsd: Usd,
  totalVnd: Vnd,
  depositVnd: Vnd,
  paidVnd: Vnd,
  refundVnd: Vnd,
});
export const CashierReportResponse = z.object({
  header: ReportHeader,
  rows: z.array(CashierRow),
  groups: z.array(CashierGroup),
  totals: z.object({
    paymentsVnd: Vnd,
    depositsVnd: Vnd,
    vouchersVnd: Vnd,
    refundsVnd: Vnd,
    grandTotalVnd: Vnd,
  }),
});
const stay = {
  bookingCode: z.string(),
  reservationRoomId: z.uuid(),
  companyName: z.string(),
  guestName: z.string(),
  room: z.string(),
  arrivalAt: IsoDateTime,
  departureAt: IsoDateTime,
  status: ReservationRoomStatus,
};
export const RoomStatusDailyRow = z.object({
  date: Date,
  room: z.string(),
  checkIn: count,
  checkOut: count,
  arrival: count,
  inHouse: count,
  out: count,
  guestInHouse: count,
  guestArrival: count,
  expectedArrival: count,
  expectedOut: count,
});
export const MonthlyBookingsByCompanyRow = z.object({
  ...stay,
  companyId: z.uuid().nullable(),
  kind: z.string(),
  roomNights: count,
});
export const FrontDeskRoomRevenueRow = z.object({
  ...stay,
  date: Date,
  customerType: z.string(),
  guests: count,
  sellingRateVnd: Vnd,
  rackRateVnd: Vnd,
  rateRatio: z.number().nonnegative(),
  note: z.string(),
});
export const DailyRevenueRow = z.object({
  ...stay,
  date: Date,
  source: z.string(),
  roomRevenueVnd: Vnd,
  totalVnd: Vnd,
});
export const StayListRow = z.object({
  ...stay,
  guests: count,
  totalVnd: Vnd,
  discountVnd: Vnd,
  paidVnd: Vnd,
  depositVnd: Vnd,
  remainingVnd: Vnd,
});
export const GuestsInHouseRow = z.object({
  ...stay,
  guestId: z.uuid(),
  dob: Date.nullable(),
  nationality: z.string().nullable(),
});
export const OccupancyRow = z.object({
  period: z.string(),
  occupiedRoomNights: count,
  sellableRoomNights: count,
  roomRevenueVnd: Vnd,
  occupancy: z.number().nonnegative(),
  adrVnd: Vnd,
  revparVnd: Vnd,
});
export const CompanyDebtRow = z.object({
  companyId: z.uuid().nullable(),
  companyName: z.string(),
  bookingCode: z.string(),
  remainingVnd: Vnd,
  debtPaymentsVnd: Vnd,
  debtVnd: Vnd,
  confirmation: z.literal("[cần xác nhận]"),
});
const response = <T extends z.ZodType, U extends z.ZodType>(
  row: T,
  totals: U,
) => z.object({ header: ReportHeader, rows: z.array(row), totals });
const statusTotals = RoomStatusDailyRow.omit({ date: true, room: true });
const revenueTotals = z.object({ roomNights: count, roomRevenueVnd: Vnd });
export const RoomStatusDailyReportResponse = response(
  RoomStatusDailyRow,
  statusTotals,
);
export const MonthlyBookingsByCompanyReportResponse = response(
  MonthlyBookingsByCompanyRow,
  z.object({ bookings: count, rooms: count, roomNights: count }),
);
export const FrontDeskRoomRevenueReportResponse = response(
  FrontDeskRoomRevenueRow,
  revenueTotals,
);
export const DailyRevenueSourceTotal = z.object({
  source: z.string(),
  roomNights: count,
  roomRevenueVnd: Vnd,
  totalVnd: Vnd,
});
export const DailyRevenueReportResponse = response(
  DailyRevenueRow,
  revenueTotals,
).extend({
  // Subtotal per source (nguồn), sorted by source; optional for older clients.
  sources: z.array(DailyRevenueSourceTotal).optional(),
});
export const StayListReportResponse = response(
  StayListRow,
  z.object({ rooms: count, remainingVnd: Vnd }),
);
export const GuestsInHouseReportResponse = response(
  GuestsInHouseRow,
  z.object({ guests: count }),
);
export const OccupancyReportResponse = response(
  OccupancyRow,
  OccupancyRow.omit({ period: true }),
);
export const CompanyDebtReportResponse = response(
  CompanyDebtRow,
  z.object({ debtVnd: Vnd }),
);
export const reportDefinitions = {
  cashier: { query: CashierReportQuery, response: CashierReportResponse },
  "room-status-daily": {
    query: RoomStatusDailyReportQuery,
    response: RoomStatusDailyReportResponse,
  },
  "monthly-bookings-by-company": {
    query: MonthlyBookingsByCompanyReportQuery,
    response: MonthlyBookingsByCompanyReportResponse,
  },
  "front-desk-room-revenue": {
    query: FrontDeskRoomRevenueReportQuery,
    response: FrontDeskRoomRevenueReportResponse,
  },
  "daily-revenue": {
    query: DailyRevenueReportQuery,
    response: DailyRevenueReportResponse,
  },
  "stay-list": { query: StayListReportQuery, response: StayListReportResponse },
  "guests-in-house": {
    query: GuestsInHouseReportQuery,
    response: GuestsInHouseReportResponse,
  },
  occupancy: { query: OccupancyReportQuery, response: OccupancyReportResponse },
  "company-debt": {
    query: CompanyDebtReportQuery,
    response: CompanyDebtReportResponse,
  },
} as const;
export type ReportName = keyof typeof reportDefinitions;
export type ReportResponse = z.infer<
  (typeof reportDefinitions)[ReportName]["response"]
>;
export type ReportQuery = z.infer<
  (typeof reportDefinitions)[ReportName]["query"]
>;

export type CashierReportQuery = z.infer<typeof CashierReportQuery>;
export type CashierReportResponse = z.infer<typeof CashierReportResponse>;
export type RoomStatusDailyReportQuery = z.infer<
  typeof RoomStatusDailyReportQuery
>;
export type RoomStatusDailyReportResponse = z.infer<
  typeof RoomStatusDailyReportResponse
>;
export type MonthlyBookingsByCompanyReportQuery = z.infer<
  typeof MonthlyBookingsByCompanyReportQuery
>;
export type MonthlyBookingsByCompanyReportResponse = z.infer<
  typeof MonthlyBookingsByCompanyReportResponse
>;
export type FrontDeskRoomRevenueReportQuery = z.infer<
  typeof FrontDeskRoomRevenueReportQuery
>;
export type FrontDeskRoomRevenueReportResponse = z.infer<
  typeof FrontDeskRoomRevenueReportResponse
>;
export type DailyRevenueReportQuery = z.infer<typeof DailyRevenueReportQuery>;
export type DailyRevenueReportResponse = z.infer<
  typeof DailyRevenueReportResponse
>;
export type StayListReportQuery = z.infer<typeof StayListReportQuery>;
export type StayListReportResponse = z.infer<typeof StayListReportResponse>;
export type GuestsInHouseReportQuery = z.infer<typeof GuestsInHouseReportQuery>;
export type GuestsInHouseReportResponse = z.infer<
  typeof GuestsInHouseReportResponse
>;
export type OccupancyReportQuery = z.infer<typeof OccupancyReportQuery>;
export type OccupancyReportResponse = z.infer<typeof OccupancyReportResponse>;
export type CompanyDebtReportQuery = z.infer<typeof CompanyDebtReportQuery>;
export type CompanyDebtReportResponse = z.infer<
  typeof CompanyDebtReportResponse
>;
