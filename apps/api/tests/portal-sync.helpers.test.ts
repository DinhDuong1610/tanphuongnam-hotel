import { describe, expect, it } from "vitest";
import {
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
  it("compares jsonb independently of key order", () => {
    expect(canonicalJson({ z: [{ b: 2, a: 1 }], a: 0 })).toBe(
      canonicalJson({ a: 0, z: [{ a: 1, b: 2 }] }),
    );
  });
});
