import { describe, expect, it } from "vitest";
import {
  declarationInterval,
  partyInterval,
  sameParty,
  intervalGroups,
  overlaps,
  groupFailureReason,
  canonicalJson,
  groupKey,
  nightsBetween,
  normalize,
  portalDate,
  stripImages,
} from "../src/portal-sync/portal-sync.helpers";
const instant = (s: string) => new Date(s);
describe("KBTT normalization (fake data)", () => {
  it("normalizes VN fields and business DOB without changing the instant", () => {
    const row = normalize("VN", {
      id: "fake-vn",
      hoTen: " Fake Guest ",
      gioiTinh: "M",
      quocTich: "VN",
      loaiGiayTo: 1,
      soGiayTo: " TEST-123 ",
      ngayThangNamSinh: "1990-01-01T00:00:00+07:00",
      ngayDenCslt: "2043-01-01T00:30:00+07:00",
    });
    expect(row).toMatchObject({
      fullName: "Fake Guest",
      gender: "MALE",
      nationalityIso3: "VNM",
      documentType: "CCCD",
      documentNumber: "TEST-123",
    });
    expect(row.dob?.toISOString()).toBe("1990-01-01T00:00:00.000Z");
    expect(row.arrivalAt?.toISOString()).toBe("2042-12-31T17:30:00.000Z");
  });
  it("normalizes foreign passport, gender, nationality and null dates", () => {
    expect(
      normalize("FOREIGN", {
        id: "fake-f",
        hoTen: "Fake Foreign",
        soHoChieu: "TEST-P",
        quocTich: "us",
        gioiTinh: "F",
      }),
    ).toMatchObject({
      documentType: "PASSPORT",
      documentNumber: "TEST-P",
      nationalityIso3: "USA",
      gender: "FEMALE",
      dob: null,
    });
    expect(portalDate("not-a-date")).toBeNull();
    expect(portalDate("2043-02-30")).toBeNull();
    expect(portalDate("2043-01-01T12:00:00")).toBeNull();
    expect(
      normalize("FOREIGN", { id: "x", hoTen: "Fake", quocTich: "XXX" })
        .nationalityIso3,
    ).toBeNull();
  });
  it("strips all image/XML fields recursively", () => {
    expect(
      stripImages({
        id: "fake",
        anhCCTruoc: "secret",
        imageFull: "secret",
        noiDungXml: "secret",
        nested: [{ IMAGE: "secret", ok: null }],
        other: 1,
      }),
    ).toEqual({ id: "fake", nested: [{ ok: null }], other: 1 });
  });
  it("groups across offsets by Vietnam date and room", () => {
    expect(groupKey("101", instant("2043-01-01T18:00:00Z"))).toBe(
      "KBTT:101:2043-01-02",
    );
    expect(groupKey("101", instant("2043-01-02T10:00:00+07:00"))).toBe(
      "KBTT:101:2043-01-02",
    );
    expect(groupKey("102", instant("2043-01-02T10:00:00+07:00"))).not.toBe(
      "KBTT:101:2043-01-02",
    );
  });
  it("bills calendar nights (minimum one), independent of host timezone", () => {
    expect(
      nightsBetween(
        instant("2043-01-01T23:00:00+07:00"),
        instant("2043-01-04T01:00:00+07:00"),
      ),
    ).toBe(3);
    expect(
      nightsBetween(
        instant("2043-01-01T12:00:00+07:00"),
        instant("2043-01-01T13:00:00+07:00"),
      ),
    ).toBe(1);
  });
  it("unions transitive intervals by room in arrival order, keeping end-exclusive boundaries separate", () => {
    const make = (
      id: string,
      roomNumber: string,
      start: string,
      end: string,
    ) => ({
      id,
      roomNumber,
      arrivalAt: new Date(start),
      departedAt: new Date(end),
      expectedDepartureAt: null,
    });
    const early = make(
      "early",
      "101",
      "2043-01-01T10:00:00+07:00",
      "2043-01-04T10:00:00+07:00",
    );
    const middle = make(
      "middle",
      "101",
      "2043-01-03T10:00:00+07:00",
      "2043-01-06T10:00:00+07:00",
    );
    const late = make(
      "late",
      "101",
      "2043-01-05T10:00:00+07:00",
      "2043-01-08T10:00:00+07:00",
    );
    const other = make(
      "other",
      "102",
      "2043-01-03T10:00:00+07:00",
      "2043-01-06T10:00:00+07:00",
    );
    const adjacent = make(
      "adjacent",
      "101",
      "2043-01-08T10:00:00+07:00",
      "2043-01-09T10:00:00+07:00",
    );
    expect(
      intervalGroups([late, adjacent, other, middle, early]).map((g) =>
        g.map((r) => r.id),
      ),
    ).toEqual([["early", "middle", "late"], ["other"], ["adjacent"]]);
    expect(
      overlaps(declarationInterval(late), declarationInterval(adjacent)),
    ).toBe(false);
  });
  it("matches a same-day checkout over one night, and uses expected departure/fallback", () => {
    const arrivalAt = new Date("2043-01-01T10:00:00+07:00");
    const oneNight = declarationInterval({
      arrivalAt,
      departedAt: new Date("2043-01-01T12:00:00+07:00"),
      expectedDepartureAt: null,
    });
    expect(oneNight.end - oneNight.start).toBe(1);
    expect(
      declarationInterval({
        arrivalAt,
        departedAt: null,
        expectedDepartureAt: null,
      }),
    ).toEqual(oneNight);
    const expectedDepartureAt = new Date("2043-01-04T10:00:00+07:00");
    expect(
      declarationInterval({ arrivalAt, departedAt: null, expectedDepartureAt })
        .end,
    ).toBe(Date.parse("2043-01-04") / 86400000);
  });
  it("compares business nights for same-day turnover, not overlapping checkout/checkin hours", () => {
    const interval = (arrival: string, departure: string) =>
      declarationInterval({
        arrivalAt: new Date(arrival),
        departedAt: new Date(departure),
        expectedDepartureAt: null,
      });
    const partyA = interval(
      "2044-07-08T12:00:00+07:00",
      "2044-07-10T14:00:00+07:00",
    );
    const partyB = interval(
      "2044-07-10T12:00:00+07:00",
      "2044-07-12T10:00:00+07:00",
    );
    expect(overlaps(partyA, partyB)).toBe(false);
    const companion = interval(
      "2044-07-09T23:00:00+07:00",
      "2044-07-11T06:00:00+07:00",
    );
    expect(overlaps(partyA, companion)).toBe(true);
    expect(partyA.end).toBe(partyB.start);
    // UTC dates differ from the Vietnam arrival date; host timezone is irrelevant.
    expect(interval("2044-07-07T18:00:00Z", "2044-07-09T17:30:00Z")).toEqual(
      partyA,
    );
  });
  it("separates delayed checkout from companions using maximum planned departure", () => {
    const make = (arrival: string, expected: string, actual: string) => ({
      roomNumber: "101",
      arrivalAt: new Date(`${arrival}T14:00:00+07:00`),
      expectedDepartureAt: new Date(`${expected}T12:00:00+07:00`),
      departedAt: new Date(`${actual}T16:00:00+07:00`),
    });
    const old = make("2045-01-08", "2045-01-10", "2045-01-12");
    const next = make("2045-01-10", "2045-01-13", "2045-01-13");
    const companion = make("2045-01-09", "2045-01-12", "2045-01-12");
    expect(overlaps(declarationInterval(old), declarationInterval(next))).toBe(
      true,
    );
    expect(sameParty(partyInterval([old]), partyInterval([next]))).toBe(false);
    const dayUse = { ...old, expectedDepartureAt: old.arrivalAt };
    expect(partyInterval([dayUse]).plannedEnd).toBe(
      Date.parse("2045-01-09") / 86400000,
    );
    expect(sameParty(partyInterval([next]), partyInterval([old]))).toBe(false);
    expect(intervalGroups([next, old])).toHaveLength(2);
    expect(sameParty(partyInterval([old]), partyInterval([companion]))).toBe(
      true,
    );
    expect(partyInterval([old, companion]).plannedEnd).toBe(
      Date.parse("2045-01-12") / 86400000,
    );
    expect(intervalGroups([next, companion, old])).toHaveLength(1);
    expect(
      partyInterval([old, { ...companion, expectedDepartureAt: null }])
        .plannedEnd,
    ).toBe(Date.parse("2045-01-10") / 86400000);
  });
  it("classifies only data failures, without returning raw database messages", () => {
    expect(
      groupFailureReason({
        meta: {
          driverAdapterError: {
            cause: { originalCode: "23P01", message: "private fixture" },
          },
        },
      }),
    ).toBe("ROOM_OVERLAP");
    expect(groupFailureReason({ code: "P2002" })).toBe("CONFLICT");
    expect(groupFailureReason({ code: "P1001" })).toBeNull();
    expect(groupFailureReason(new Error("connection lost"))).toBeNull();
    expect(
      normalize("VN", { id: "fake-code", hoTen: "Fake Code", loaiGiayTo: "1" })
        .documentType,
    ).toBe("CCCD");
  });
  it("compares jsonb independently of key order", () => {
    expect(canonicalJson({ z: [{ b: 2, a: 1 }], a: 0 })).toBe(
      canonicalJson({ a: 0, z: [{ a: 1, b: 2 }] }),
    );
  });
});
