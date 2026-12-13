import { AvailabilityQuery, ReservationSearchQuery } from "@tpn/contracts";
import { z } from "zod";
import { serializeHotelDate } from "../common/serialize";

export const DAY = 86_400_000;
export const dayStart = (date: string) => new Date(`${date}T00:00:00+07:00`);
export function validDate(date: string) {
  const instant = dayStart(date);
  return (
    Number.isFinite(instant.getTime()) && serializeHotelDate(instant) === date
  );
}
export const availabilityQuery = AvailabilityQuery.strict().refine(
  ({ from, to }) => validDate(from) && validDate(to) && to > from,
  { message: "Invalid date interval" },
);
export const searchQuery = z.preprocess(
  (input) => {
    if (!input || typeof input !== "object") return input;
    const query = { ...input } as Record<string, unknown>;
    if (typeof query.state === "string") query.state = [query.state];
    return query;
  },
  ReservationSearchQuery.strict().refine(
    (query) => {
      for (const field of ["arrival", "departure", "created"] as const) {
        const from = query[`${field}From`];
        const to = query[`${field}To`];
        if (
          (from && !validDate(from)) ||
          (to && !validDate(to)) ||
          (from && to && from > to)
        )
          return false;
      }
      return true;
    },
    { message: "Invalid date filter" },
  ),
);

/** Discounts apply once to persisted nights, never to a new rack quote. */
export function discountedTotal(sum: bigint, percent: number, amount: bigint) {
  const total = sum - (sum * BigInt(percent) + 50n) / 100n - amount;
  return total > 0n ? total : 0n;
}
