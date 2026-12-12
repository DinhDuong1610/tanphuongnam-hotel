import { serializeHotelDate, serializeUsd } from "../common/serialize";
import { IsoDateTime } from "@tpn/contracts";

export interface PricingInput {
  roomClass: { rackRateVnd: bigint | number; rackRateUsd: string };
  arrivalAt: string | Date;
  departureAt: string | Date;
  priceType?: { isFoc: boolean };
  fixedPrice?: boolean;
  priceVnd?: bigint | number | null;
  priceUsd?: string | null;
  discountPercent?: number;
  discountAmountVnd?: bigint | number;
}

export interface PricedNight {
  stayDate: string;
  priceVnd: bigint;
  priceUsd: string;
  source: "RACK" | "MANUAL";
}

function money(value: bigint | number): bigint {
  if (typeof value === "number" && !Number.isSafeInteger(value))
    throw new RangeError("VND must be a safe integer");
  const amount = BigInt(value);
  if (amount < 0n) throw new RangeError("Money cannot be negative");
  return amount;
}

function usd(value: string): string {
  const normalized = serializeUsd(value);
  if (normalized.startsWith("-"))
    throw new RangeError("Money cannot be negative");
  return normalized;
}

/** Pure calculator: no database, HTTP, server-local timezone, or float money math. */
export class PricingService {
  calculate(input: PricingInput): { nights: PricedNight[]; totalVnd: bigint } {
    const arrival = new Date(
      typeof input.arrivalAt === "string"
        ? IsoDateTime.parse(input.arrivalAt)
        : input.arrivalAt,
    );
    const departure = new Date(
      typeof input.departureAt === "string"
        ? IsoDateTime.parse(input.departureAt)
        : input.departureAt,
    );
    if (
      !Number.isFinite(arrival.getTime()) ||
      !Number.isFinite(departure.getTime()) ||
      departure < arrival
    )
      throw new RangeError("Invalid stay interval");
    const percent = input.discountPercent ?? 0;
    if (!Number.isInteger(percent) || percent < 0 || percent > 100)
      throw new RangeError("Discount percent must be an integer from 0 to 100");
    const amountDiscount = money(input.discountAmountVnd ?? 0n);
    const rackVnd = money(input.roomClass.rackRateVnd);
    const rackUsd = usd(input.roomClass.rackRateUsd);
    if (input.fixedPrice && input.priceVnd == null && !input.priceType?.isFoc)
      throw new RangeError("Fixed pricing requires priceVnd");
    const manualVnd = input.priceVnd == null ? rackVnd : money(input.priceVnd);
    const manualUsd = input.priceUsd == null ? rackUsd : usd(input.priceUsd);
    const isFoc = input.priceType?.isFoc ?? false;
    const priceVnd = isFoc ? 0n : input.fixedPrice ? manualVnd : rackVnd;
    const priceUsd = isFoc ? "0.00" : input.fixedPrice ? manualUsd : rackUsd;
    // FOC is a price-type override, not an operator-entered nightly price.
    const source = input.fixedPrice && !isFoc ? "MANUAL" : "RACK";
    const start = serializeHotelDate(arrival);
    const end = serializeHotelDate(departure);
    const cursor = new Date(`${start}T00:00:00Z`);
    const count = Math.max(
      1,
      (new Date(`${end}T00:00:00Z`).getTime() - cursor.getTime()) / 86_400_000,
    );
    const nights: PricedNight[] = [];
    for (let index = 0; index < count; index++) {
      nights.push({
        stayDate: cursor.toISOString().slice(0, 10),
        priceVnd,
        priceUsd,
        source,
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    const sum = priceVnd * BigInt(nights.length);
    // All amounts are nonnegative: integer half-up is equivalent to round().
    const percentDiscount = (sum * BigInt(percent) + 50n) / 100n;
    const total = sum - percentDiscount - amountDiscount;
    return { nights, totalVnd: total > 0n ? total : 0n };
  }
}
