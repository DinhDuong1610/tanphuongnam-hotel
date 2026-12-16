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
        : row.loaiGiayTo === 1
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
