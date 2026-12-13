import { describe, expect, it } from "vitest";
import { moneyVnd, nightAmounts } from "../src/finance/finance.helpers";
import { CreateDeposit, CreateInvoice } from "@tpn/contracts";
import { randomUUID } from "node:crypto";
describe("exact financial arithmetic and contracts", () => {
  it("uses half-up integer rounding for USD and never binary fractions", () => {
    expect(
      moneyVnd({
        currencyCode: "USD",
        amount: 0,
        amountUsd: "0.01",
        exchangeRate: 25050,
      }),
    ).toBe(251n);
    expect(
      moneyVnd({
        currencyCode: "USD",
        amount: 0,
        amountUsd: "0.01",
        exchangeRate: 25049,
      }),
    ).toBe(250n);
    expect(
      moneyVnd({
        currencyCode: "USD",
        amount: 0,
        amountUsd: "9999999999.99",
        exchangeRate: 25001,
      }),
    ).toBe(250009999999750n);
  });
  it("allocates every dong of percentage and fixed discounts across nights", () => {
    const nights = [
      { id: "a", priceVnd: 100001n },
      { id: "b", priceVnd: 100001n },
      { id: "c", priceVnd: 100001n },
    ];
    const result = nightAmounts(nights, 7, 100n);
    expect(result.map((n) => n.amountVnd)).toEqual([92967n, 92968n, 92968n]);
    expect(result.reduce((s, n) => s + n.discountVnd, 0n)).toBe(21100n);
    expect(
      nightAmounts(nights, 100, 10n).every((n) => n.amountVnd === 0n),
    ).toBe(true);
  });
  it("disallows currency mixing, fractional VND, negative USD and invalid rates", () => {
    const base = {
      reservationId: randomUUID(),
      paymentMethodId: randomUUID(),
      amount: 1,
    };
    expect(CreateDeposit.safeParse(base).success).toBe(true);
    for (const extra of [
      { amount: 1.5 },
      { exchangeRate: 25000 },
      { amountUsd: "1.00" },
      { currencyCode: "USD", amount: 0, amountUsd: "-1.00" },
      { currencyCode: "USD", amount: 0, amountUsd: "1.001" },
    ])
      expect(CreateDeposit.safeParse({ ...base, ...extra }).success).toBe(
        false,
      );
  });
  it("accepts a fully deposit-funded invoice with no extra payment", () => {
    expect(
      CreateInvoice.safeParse({
        reservationId: randomUUID(),
        wholeGroup: true,
        totalVnd: 0,
        payments: [],
      }).success,
    ).toBe(true);
  });
});
