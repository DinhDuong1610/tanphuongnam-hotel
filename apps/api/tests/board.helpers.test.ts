import { describe, expect, it } from "vitest";
import {
  boardQuery,
  deriveBoardStatus,
  hotelWindow,
  overlaps,
  type StatusInput,
} from "../src/board/board.helpers";
import { serializeHotelDate } from "../src/common/serialize";

const date = (value: string) => new Date(`${value}+07:00`);
const base: StatusInput = {
  status: "TENTATIVE",
  arrivalAt: date("2026-12-12T14:00:00"),
  departureAt: date("2026-12-15T12:00:00"),
  checkedInAt: null,
  checkedOutAt: null,
  isFoc: false,
  confirmed: false,
  hasDeposit: false,
};
describe("hotel calendar", () => {
  it.each([14, 21, 31])(
    "builds an end-exclusive %i-day window across the year",
    (days) => {
      const window = hotelWindow("2026-12-25", days);
      expect(window.start.toISOString()).toBe("2026-12-24T17:00:00.000Z");
      expect(window.end.getTime() - window.start.getTime()).toBe(
        days * 86400000,
      );
      expect(
        overlaps(
          new Date(window.start.getTime() - 3600000),
          window.start,
          window,
        ),
      ).toBe(false);
      expect(
        overlaps(window.end, new Date(window.end.getTime() + 3600000), window),
      ).toBe(false);
    },
  );
  it("keeps late arrivals and day-use on the hotel day", () => {
    expect(serializeHotelDate(date("2026-12-13T23:30:00"))).toBe("2026-12-13");
    expect(serializeHotelDate(date("2026-12-14T00:00:00"))).toBe("2026-12-14");
    const arrival = date("2026-12-13T08:00:00"),
      departure = date("2026-12-13T18:00:00");
    expect(overlaps(arrival, departure, hotelWindow("2026-12-13", 1))).toBe(
      true,
    );
    expect(overlaps(arrival, departure, hotelWindow("2026-12-14", 1))).toBe(
      false,
    );
    expect(hotelWindow("2028-02-28", 2).end).toEqual(
      date("2028-03-01T00:00:00"),
    );
  });
  it.each(["2026-02-29", "2026-04-31", "2026-13-01", "2026-00-01"])(
    "rejects impossible date %s",
    (from) => {
      expect(boardQuery.safeParse({ from, days: 14 }).success).toBe(false);
    },
  );
});
describe("board status precedence", () => {
  const today = "2026-12-13";
  it.each<[Partial<StatusInput>, string]>([
    [
      { status: "NO_SHOW", isFoc: true, confirmed: true, hasDeposit: true },
      "NO_SHOW",
    ],
    [{ status: "CHECKED_OUT", isFoc: true, confirmed: true }, "CHECKED_OUT"],
    [{ status: "IN_HOUSE", isFoc: true, confirmed: true }, "IN_HOUSE"],
    [
      {
        status: "IN_HOUSE",
        departureAt: date("2026-12-13T12:00:00"),
        isFoc: true,
      },
      "EXP_DEPARTURE",
    ],
    [
      {
        isFoc: true,
        arrivalAt: date("2026-12-13T14:00:00"),
        confirmed: true,
        hasDeposit: true,
      },
      "FOC",
    ],
    [
      {
        arrivalAt: date("2026-12-13T23:30:00"),
        confirmed: true,
        hasDeposit: true,
      },
      "EXP_ARRIVAL",
    ],
    [{ confirmed: true, hasDeposit: true }, "DEPOSITED"],
    [{ confirmed: true }, "CONFIRMED"],
    [{ hasDeposit: true }, "TENTATIVE"],
    [
      {
        arrivalAt: date("2026-12-13T14:00:00"),
        checkedInAt: date("2026-12-13T14:00:00"),
        confirmed: true,
      },
      "CONFIRMED",
    ],
    [{}, "TENTATIVE"],
  ])("derives %j as %s", (overrides, expected) => {
    expect(deriveBoardStatus({ ...base, ...overrides }, today)).toBe(expected);
  });
  it.each([
    ["11:59:00", "CHECKED_OUT"],
    ["12:00:00", "CHECKED_OUT"],
    ["12:01:00", "LATE_CHECKED_OUT"],
    ["12:00:00.001", "LATE_CHECKED_OUT"],
  ])("checkout at %s yields %s", (time, expected) => {
    expect(
      deriveBoardStatus(
        {
          ...base,
          status: "CHECKED_OUT",
          checkedOutAt: date(`2026-12-15T${time}`),
          isFoc: true,
        },
        today,
      ),
    ).toBe(expected);
  });
  it("compares checkout instant with noon on planned departure date", () => {
    expect(
      deriveBoardStatus(
        {
          ...base,
          status: "CHECKED_OUT",
          checkedOutAt: date("2026-12-16T08:00:00"),
        },
        today,
      ),
    ).toBe("LATE_CHECKED_OUT");
  });
});

describe("KBTT checkout status", () => {
  it("never marks a KBTT departure late but keeps manual behavior", () => {
    const stay = {
      ...base,
      status: "CHECKED_OUT" as const,
      departureAt: date("2026-12-15T16:00:00"),
      checkedOutAt: date("2026-12-15T16:00:00"),
    };
    expect(
      deriveBoardStatus(
        { ...stay, legacyCode: "KBTT:101:2026-12-12" },
        "2026-12-15",
      ),
    ).toBe("CHECKED_OUT");
    expect(deriveBoardStatus(stay, "2026-12-15")).toBe("LATE_CHECKED_OUT");
  });
});
