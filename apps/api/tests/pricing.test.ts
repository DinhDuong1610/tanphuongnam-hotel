import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { PriceQuoteResponse } from "@tpn/contracts";
import { PricingInput, PricingService } from "../src/pricing/pricing.service";
import {
  serializeDateTime,
  serializeHotelDate,
  serializeUsd,
  serializeVnd,
} from "../src/common/serialize";

const pricing = new PricingService();
const base: PricingInput = {
  roomClass: { rackRateVnd: 1_090_000n, rackRateUsd: "45.5" },
  arrivalAt: "2026-12-13T14:00:00+07:00",
  departureAt: "2026-12-16T12:00:00+07:00",
};
function calculate(input: Partial<PricingInput> = {}) {
  const result = pricing.calculate({ ...base, ...input });
  PriceQuoteResponse.parse({
    nights: result.nights.map((night) => ({
      ...night,
      priceVnd: serializeVnd(night.priceVnd),
    })),
    totalVnd: serializeVnd(result.totalVnd),
  });
  return result;
}

describe("pure hotel pricing", () => {
  it("snapshots three rack-rate nights with normalized USD", () => {
    const result = calculate();
    expect(result.nights.map((night) => night.stayDate)).toEqual([
      "2026-12-13",
      "2026-12-14",
      "2026-12-15",
    ]);
    expect(
      result.nights.every(
        (night) =>
          night.source === "RACK" &&
          night.priceUsd === "45.50" &&
          night.priceVnd === 1_090_000n,
      ),
    ).toBe(true);
    expect(result.totalVnd).toBe(3_270_000n);
  });

  it.each([
    ["2026-01-31", "2026-02-02", ["2026-01-31", "2026-02-01"]],
    ["2026-12-31", "2027-01-02", ["2026-12-31", "2027-01-01"]],
    ["2028-02-28", "2028-03-01", ["2028-02-28", "2028-02-29"]],
  ])("handles calendar boundary %s to %s", (from, to, dates) => {
    expect(
      calculate({
        arrivalAt: `${from}T14:00:00+07:00`,
        departureAt: `${to}T12:00:00+07:00`,
      }).nights.map((night) => night.stayDate),
    ).toEqual(dates);
  });

  it("uses hotel dates at 23:30 and when UTC is the previous date", () => {
    expect(
      calculate({
        arrivalAt: "2026-12-13T23:30:00+07:00",
        departureAt: "2026-12-14T12:00:00+07:00",
      }).nights.map((night) => night.stayDate),
    ).toEqual(["2026-12-13"]);
    expect(
      calculate({
        arrivalAt: "2026-12-12T17:30:00Z",
        departureAt: "2026-12-14T05:00:00Z",
      }).nights.map((night) => night.stayDate),
    ).toEqual(["2026-12-13"]);
  });

  it("counts a short stay crossing midnight as one calendar night", () => {
    expect(
      calculate({
        arrivalAt: "2026-12-13T23:30:00+07:00",
        departureAt: "2026-12-14T00:30:00+07:00",
      }).nights,
    ).toHaveLength(1);
  });

  it("counts day use and equal timestamps as one arrival-date night", () => {
    for (const departureAt of ["2026-12-13T18:00:00+07:00", base.arrivalAt]) {
      const result = calculate({ departureAt });
      expect(result.nights).toHaveLength(1);
      expect(result.nights[0]!.stayDate).toBe("2026-12-13");
      expect(result.totalVnd).toBe(1_090_000n);
    }
  });

  it("FOC overrides rack and manual prices in both currencies", () => {
    const result = calculate({
      priceType: { isFoc: true },
      fixedPrice: true,
      priceVnd: 800_000n,
      priceUsd: "35",
    });
    expect(result.totalVnd).toBe(0n);
    expect(
      result.nights.every(
        (night) =>
          night.priceVnd === 0n &&
          night.priceUsd === "0.00" &&
          night.source === "RACK",
      ),
    ).toBe(true);
  });

  it("uses fixed manual prices including zero", () => {
    const result = calculate({
      fixedPrice: true,
      priceVnd: 800_000,
      priceUsd: "32.10",
    });
    expect(result.totalVnd).toBe(2_400_000n);
    expect(
      result.nights.every(
        (night) => night.source === "MANUAL" && night.priceUsd === "32.10",
      ),
    ).toBe(true);
    expect(
      calculate({ fixedPrice: true, priceVnd: 0, priceUsd: "0" }).totalVnd,
    ).toBe(0n);
    expect(calculate({ priceVnd: 42 }).totalVnd).toBe(3_270_000n);
  });

  it("applies percentage then amount discount once to the stay", () => {
    const result = calculate({
      discountPercent: 10,
      discountAmountVnd: 100_000n,
    });
    expect(result.totalVnd).toBe(2_843_000n);
    expect(result.nights[0]!.priceVnd).toBe(1_090_000n);
  });

  it("clamps discounts above total to zero", () => {
    expect(calculate({ discountAmountVnd: 4_000_000n }).totalVnd).toBe(0n);
    expect(
      calculate({ discountPercent: 100, discountAmountVnd: 1n }).totalVnd,
    ).toBe(0n);
  });

  it("rounds the aggregate percentage discount half up without floats", () => {
    expect(
      calculate({ fixedPrice: true, priceVnd: 5n, discountPercent: 10 })
        .totalVnd,
    ).toBe(13n);
    expect(
      calculate({ fixedPrice: true, priceVnd: 3n, discountPercent: 5 })
        .totalVnd,
    ).toBe(9n);
    expect(
      pricing.calculate({
        ...base,
        fixedPrice: true,
        priceVnd: 999_999_999_999n,
        discountPercent: 33,
      }).totalVnd,
    ).toBe(2_009_999_999_998n);
  });

  it.each<Partial<PricingInput>>([
    { departureAt: "2026-12-12T12:00:00+07:00" },
    { arrivalAt: "invalid" },
    { arrivalAt: "2026-12-13T14:00:00" },
    { discountPercent: -1 },
    { discountPercent: 101 },
    { discountPercent: 0.5 },
    { discountAmountVnd: -1 },
    { fixedPrice: true },
    { fixedPrice: true, priceVnd: -1 },
    { fixedPrice: true, priceVnd: 1.5 },
    { fixedPrice: true, priceVnd: Number.MAX_SAFE_INTEGER + 1 },
    { fixedPrice: true, priceVnd: 1n, priceUsd: "-0.01" },
    { roomClass: { rackRateVnd: -1n, rackRateUsd: "0" } },
  ])("rejects invalid calculator input", (input) => {
    expect(() => pricing.calculate({ ...base, ...input })).toThrow();
  });
});

describe("shared serialization", () => {
  it("preserves integer precision and rejects unsafe JSON amounts", () => {
    expect(serializeVnd(1_000_000_000_000n)).toBe(1_000_000_000_000);
    expect(() => serializeVnd(9_007_199_254_740_992n)).toThrow(RangeError);
  });
  it("serializes Decimal/string USD exactly with two fractional digits", () => {
    expect(serializeUsd(new Prisma.Decimal("9999999999.99"))).toBe(
      "9999999999.99",
    );
    expect(serializeUsd("0005.5")).toBe("5.50");
    expect(serializeUsd("-0")).toBe("0.00");
    expect(() => serializeUsd("0.001")).toThrow();
  });
  it("serializes instants with explicit Vietnam offset and hotel date", () => {
    const date = new Date("2026-12-31T18:30:00.123Z");
    expect(serializeDateTime(date)).toBe("2027-01-01T01:30:00.123+07:00");
    expect(serializeHotelDate(date)).toBe("2027-01-01");
  });
});
