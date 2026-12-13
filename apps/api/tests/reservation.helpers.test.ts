import { describe, expect, it } from "vitest";
import {
  availabilityQuery,
  searchQuery,
  discountedTotal,
} from "../src/reservations/reservation.helpers";

describe("reservation rules", () => {
  it("rounds half up once and floors discounts at zero", () => {
    expect(discountedTotal(105n, 10, 5n)).toBe(89n);
    expect(discountedTotal(100n, 100, 1n)).toBe(0n);
    expect(discountedTotal(999999999999n, 33, 500n)).toBe(669999999499n);
  });
  it("rejects impossible hotel dates, reversed intervals and unknown filters", () => {
    for (const input of [
      { from: "2027-02-29", to: "2027-03-01" },
      { from: "2027-01-01", to: "2027-01-01" },
    ]) {
      expect(availabilityQuery.safeParse(input).success).toBe(false);
    }
    expect(
      searchQuery.safeParse({
        arrivalFrom: "2027-01-02",
        arrivalTo: "2027-01-01",
      }).success,
    ).toBe(false);
    expect(searchQuery.safeParse({ createdTo: "2027-02-30" }).success).toBe(
      false,
    );
    expect(searchQuery.safeParse({ arbitrary: true }).success).toBe(false);
  });
  it("accepts a single or repeated state and pagination", () => {
    expect(searchQuery.parse({ state: "ASSIGNED", page: "2" })).toMatchObject({
      state: ["ASSIGNED"],
      page: 2,
      pageSize: 50,
    });
    expect(
      searchQuery.parse({ state: ["ASSIGNED", "CANCELLED"] }).state,
    ).toHaveLength(2);
  });
});

// Regression: contract partial() schemas contain defaults in Zod 4.
describe("PATCH validation", () => {
  it("validates shared contracts but only returns fields explicitly supplied", async () => {
    const { UpdateReservationRequest, UpdateReservationRoomRequest } =
      await import("@tpn/contracts");
    const { ZodPatchValidationPipe } = await import("../src/common/validation");
    const header = new ZodPatchValidationPipe(
      UpdateReservationRequest.strict(),
    );
    const room = new ZodPatchValidationPipe(
      UpdateReservationRoomRequest.strict(),
    );
    expect(header.transform({ note: "Updated" })).toEqual({ note: "Updated" });
    expect(header.transform({ companyId: null, confirmed: false })).toEqual({
      companyId: null,
      confirmed: false,
    });
    expect(room.transform({ adults: 3 })).toEqual({ adults: 3 });
    expect(room.transform({ discountPercent: 0, priceVnd: null })).toEqual({
      discountPercent: 0,
      priceVnd: null,
    });
    expect(() => room.transform({ adults: -1 })).toThrow();
    expect(() => header.transform({ unknown: "value" })).toThrow();
  });
});

describe("shared stay contracts", () => {
  it("validates calendar days and exclusive bulk selection", async () => {
    const { StayListQuery, StayRoomUpdate, StaySelection, MoveRoomRequest } =
      await import("@tpn/contracts");
    expect(
      StayListQuery.safeParse({ mode: "arrivals", date: "2028-02-29" }).success,
    ).toBe(true);
    expect(
      StayListQuery.safeParse({ mode: "in-house", date: "2027-02-29" }).success,
    ).toBe(false);
    expect(
      StayRoomUpdate.safeParse({ priceFromDate: "2027-04-31" }).success,
    ).toBe(false);
    expect(StaySelection.safeParse({}).success).toBe(false);
    const id = "11111111-1111-4111-8111-111111111111";
    expect(
      StaySelection.safeParse({ reservationId: id, reservationRoomIds: [id] })
        .success,
    ).toBe(false);
    expect(StaySelection.safeParse({ reservationRoomIds: [id] }).success).toBe(
      true,
    );
    expect(MoveRoomRequest.parse({ roomId: id, reason: " reason " })).toEqual({
      roomId: id,
      reason: "reason",
      allowDifferentClass: false,
    });
  });
});
