import { Prisma } from "@prisma/client";

export const HOTEL_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** Never silently lose precision when exposing a PostgreSQL bigint as JSON. */
export function serializeVnd(value: bigint): number {
  const result = Number(value);
  if (!Number.isSafeInteger(result)) throw new RangeError("Unsafe VND amount");
  return result;
}

/** Normalize decimal strings without converting money through floating point. */
export function serializeUsd(value: string | Prisma.Decimal): string {
  const raw = typeof value === "string" ? value : value.toFixed(2);
  const match = /^(-?)(\d{1,10})(?:\.(\d{1,2}))?$/.exec(raw);
  if (!match) throw new RangeError("Invalid USD amount");
  const [, sign, whole = "0", fraction = ""] = match;
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  return `${sign && cents !== 0n ? "-" : ""}${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}

const hotelDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: HOTEL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function serializeHotelDate(value: Date): string {
  const parts = hotelDate.formatToParts(value);
  const part = (type: string) =>
    parts.find((item) => item.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** Vietnam uses UTC+07:00; retain milliseconds for price-edit timestamps. */
export function serializeDateTime(value: Date): string {
  return new Date(value.getTime() + 7 * 60 * 60 * 1000)
    .toISOString()
    .replace("Z", "+07:00");
}
