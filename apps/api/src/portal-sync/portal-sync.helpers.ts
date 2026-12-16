import { Prisma } from "@prisma/client";
import type { PortalKind, PortalVnRow, PortalForeignRow } from "@tpn/contracts";
import countries from "i18n-iso-countries";
import { serializeHotelDate } from "../common/serialize";
import { DAY, validDate } from "../reservations/reservation.helpers";

export function portalDate(value: unknown): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  // Offset-less timestamps are ambiguous; accept a date or an ISO timestamp with offset.
  if (!/^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d{2}:\d{2}))?$/.test(value))
    return null;
  if (!validDate(value.slice(0, 10))) return null;
  const date = new Date(
    value.length === 10 ? `${value}T00:00:00+07:00` : value,
  );
  return Number.isFinite(date.getTime()) ? date : null;
}
export function stripImages(value: unknown): Prisma.InputJsonValue | null {
  if (Array.isArray(value)) return value.map(stripImages);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([key, v]) =>
            !/^(anhCC|image)/i.test(key) &&
            key.toLowerCase() !== "noidungxml" &&
            v !== undefined,
        )
        .map(([key, v]) => [key, stripImages(v)]),
    );
  return value == null ? null : (value as string | number | boolean);
}
const clean = (value: unknown) =>
  typeof value === "string" && value.trim() ? value.trim() : null;
export function normalize(
  kind: PortalKind,
  row: PortalVnRow | PortalForeignRow,
) {
  const dob = portalDate(row.ngayThangNamSinh);
  const nation = clean(row.quocTich)?.toUpperCase();
  return {
    kind,
    portalId: row.id,
    fullName: row.hoTen.trim(),
    dob: dob ? new Date(`${serializeHotelDate(dob)}T00:00:00Z`) : null,
    gender:
      row.gioiTinh === "M"
        ? ("MALE" as const)
        : row.gioiTinh === "F"
          ? ("FEMALE" as const)
          : null,
    nationalityIso3:
      kind === "VN"
        ? "VNM"
        : nation && countries.isValid(nation)
          ? nation.length === 2
            ? countries.alpha2ToAlpha3(nation)!
            : nation
          : null,
    documentType:
      kind === "FOREIGN"
        ? ("PASSPORT" as const)
        : Number(row.loaiGiayTo) === 1
          ? ("CCCD" as const)
          : ("OTHER" as const),
    documentNumber: clean(kind === "FOREIGN" ? row.soHoChieu : row.soGiayTo),
    phone: clean(row.soDienThoai),
    addressLine: clean(row.diaChi) ?? clean(row.noiCuTru),
    roomNumber: clean(row.soPhong),
    arrivalAt: portalDate(row.ngayDenCslt),
    expectedDepartureAt: portalDate(row.ngayDiDuKien),
    departedAt: portalDate(row.ngayDiCslt),
    registeredAt: portalDate(row.regDate),
    portalLastUpdate: portalDate(row.lastUpdate),
    enteredBy: clean(row.tenNguoiNhap),
    portalStatus: clean(row.trangThai),
    raw: stripImages(row) as Prisma.InputJsonObject,
  };
}
export function groupKey(room: string, arrival: Date) {
  return `KBTT:${room}:${serializeHotelDate(arrival)}`;
}
export function nightsBetween(arrival: Date, departure: Date) {
  return Math.max(
    1,
    (Date.parse(serializeHotelDate(departure)) -
      Date.parse(serializeHotelDate(arrival))) /
      DAY,
  );
}

/** PostgreSQL jsonb key order is unrelated to the incoming object's key order. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

export type IntervalDeclaration = {
  arrivalAt: Date | null;
  departedAt: Date | null;
  expectedDepartureAt: Date | null;
};
/** Business-date ordinals, not instants: [arrival night, departure date), minimum one night.
 * All grouping, stored/manual matching and bridge detection share this coordinate system.
 * These derived numbers never replace the original arrival/departure timestamps in storage.
 */
export function declarationInterval(row: IntervalDeclaration) {
  if (!row.arrivalAt) throw new RangeError("Missing arrival");
  const departure =
    row.departedAt ??
    row.expectedDepartureAt ??
    new Date(row.arrivalAt.getTime() + DAY);
  const start = Date.parse(serializeHotelDate(row.arrivalAt)) / DAY;
  const end = Math.max(
    start + 1,
    Date.parse(serializeHotelDate(departure)) / DAY,
  );
  return { start, end };
}

/** Use the maximum valid planned date; fall back only when all members lack one. */
export function partyInterval(rows: IntervalDeclaration[]) {
  const intervals = rows.map(declarationInterval);
  const expected = rows.flatMap((row, index) => {
    if (!row.expectedDepartureAt) return [];
    const night = Date.parse(serializeHotelDate(row.expectedDepartureAt)) / DAY;
    return night >= intervals[index]!.start
      ? [Math.max(intervals[index]!.start + 1, night)]
      : [];
  });
  return {
    start: Math.min(...intervals.map((i) => i.start)),
    end: Math.max(...intervals.map((i) => i.end)),
    plannedEnd: Math.max(
      ...(expected.length ? expected : intervals.map((i) => i.end)),
    ),
  };
}

export function sameParty(
  a: { start: number; end: number; plannedEnd: number },
  b: { start: number; end: number; plannedEnd: number },
) {
  return (
    overlaps(a, b) &&
    (a.start <= b.start ? b.start < a.plannedEnd : a.start < b.plannedEnd)
  );
}
export function nightDate(night: number) {
  return new Date(night * DAY).toISOString().slice(0, 10);
}

export function overlaps(
  a: { start: number; end: number },
  b: { start: number; end: number },
) {
  return a.start < b.end && b.start < a.end;
}
export function intervalGroups<
  T extends IntervalDeclaration & { roomNumber: string | null },
>(rows: T[]): T[][] {
  const groups: {
    room: string | null;
    start: number;
    end: number;
    plannedEnd: number;
    rows: T[];
  }[] = [];
  for (const row of [...rows].sort(
    (a, b) => a.arrivalAt!.getTime() - b.arrivalAt!.getTime(),
  )) {
    const interval = partyInterval([row]);
    const previous = [...groups]
      .reverse()
      .find((g) => g.room === row.roomNumber && sameParty(g, interval));
    if (previous) {
      previous.end = Math.max(previous.end, interval.end);
      previous.rows.push(row);
      previous.plannedEnd = partyInterval(previous.rows).plannedEnd;
    } else groups.push({ room: row.roomNumber, ...interval, rows: [row] });
  }
  return groups.map((g) => g.rows);
}
/** Never expose database error messages, which can contain personal data. */
export function groupFailureReason(error: unknown): string | null {
  const codes = new Set<string>();
  const visit = (value: unknown, depth = 0) => {
    if (!value || typeof value !== "object" || depth > 6) return;
    const record = value as Record<string, unknown>;
    for (const key of ["code", "originalCode"])
      if (typeof record[key] === "string") codes.add(record[key]);
    for (const key of ["meta", "cause", "driverAdapterError"])
      visit(record[key], depth + 1);
  };
  visit(error);
  if (codes.has("23P01")) return "ROOM_OVERLAP";
  if (codes.has("P2002") || codes.has("23505")) return "CONFLICT";
  if (codes.has("P2025") || codes.has("P2003") || codes.has("23503"))
    return "INVALID_REFERENCE";
  if (codes.has("23514")) return "INVALID_DATES";
  return null;
}
