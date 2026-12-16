import { z } from 'zod';
import { HousekeepingStatus, IsoDateTime, Usd, Uuid, Vnd } from './common';

const Named = z.object({ id: Uuid, code: z.string(), name: z.string() });

export const RoomClass = z.object({
  id: Uuid,
  code: z.string(), // TWJUI, KINDB, ...
  name: z.string(), // TWIN JUNIOR, ...
  rackRateVnd: Vnd,
  rackRateUsd: Usd,
  stdPersons: z.number().int(),
  sort: z.number().int(),
  priceUpdatedAt: IsoDateTime.nullable(),
  priceUpdatedBy: z.string().nullable(), // user full name
});
export type RoomClass = z.infer<typeof RoomClass>;

/** PATCH /room-classes/:id — front desk edits rack rate (SRS F10). Returns RoomClass. */
export const UpdateRoomClassPriceRequest = z.object({
  rackRateVnd: Vnd.min(0),
  rackRateUsd: Usd,
  stdPersons: z.number().int().min(1).max(10).optional(),
});
export type UpdateRoomClassPriceRequest = z.infer<typeof UpdateRoomClassPriceRequest>;

export const Room = z.object({
  id: Uuid,
  number: z.string(), // "201", "9000"
  roomClassId: Uuid,
  roomClassCode: z.string(),
  floor: z.number().int(),
  area: z.string().nullable(),
  isVirtual: z.boolean(),
  hkStatus: HousekeepingStatus,
  hkNote: z.string().nullable(),
  /** Hidden rooms are left out of the board, availability and room pickers (unless they hold a booking in view). */
  hidden: z.boolean(),
});
export type Room = z.infer<typeof Room>;

/** PATCH /rooms/:id/visibility — toggled on the rates page. Returns Room. */
export const UpdateRoomVisibilityRequest = z.object({ hidden: z.boolean() }).strict();
export type UpdateRoomVisibilityRequest = z.infer<typeof UpdateRoomVisibilityRequest>;

export const Contact = z.object({ id: Uuid, companyId: Uuid, name: z.string(), phone: z.string().nullable(), email: z.string().nullable() });
export const Company = z.object({
  id: Uuid,
  code: z.string(),
  name: z.string(),
  taxCode: z.string().nullable(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  isOta: z.boolean(),
  contacts: z.array(Contact),
});
export type Company = z.infer<typeof Company>;

/** POST /companies — quick-add from booking form. */
export const CreateCompanyRequest = z.object({
  code: z.string().min(1).max(32),
  name: z.string().min(1).max(200),
  taxCode: z.string().max(32).optional(),
  address: z.string().max(300).optional(),
  phone: z.string().max(32).optional(),
  email: z.string().email().optional(),
  isOta: z.boolean().default(false),
});
/** POST /companies/:id/contacts */
export const CreateContactRequest = z.object({
  name: z.string().min(1).max(120),
  phone: z.string().max(32).optional(),
  email: z.string().email().optional(),
});

export const PaymentMethod = Named.extend({ isDebt: z.boolean() });
export const Currency = z.object({ code: z.enum(['VND', 'USD']), rateToVnd: Vnd });
export const PriceType = Named.extend({ isFoc: z.boolean() });
export const DiscountPreset = z.object({ id: Uuid, percent: z.number().int().min(0).max(100) });
export const Nation = z.object({ iso3: z.string().length(3), nameVi: z.string(), nameEn: z.string() });

/** GET /catalog — everything the UI needs for dropdowns, loaded once after login. */
export const CatalogResponse = z.object({
  roomClasses: z.array(RoomClass),
  rooms: z.array(Room),
  companies: z.array(Company),
  customerTypes: z.array(Named), // OTA, TA, WALKIN, CORP, AGE, FIT, KHACHQUEN
  markets: z.array(Named),
  provinces: z.array(Named),
  salePlaces: z.array(Named),
  paymentMethods: z.array(PaymentMethod),
  currencies: z.array(Currency),
  priceTypes: z.array(PriceType), // CB, FOC, GIA KHUYEN MAI
  discountPresets: z.array(DiscountPreset), // 5, 10
  voucherReasons: z.array(Named),
  nations: z.array(Nation),
  users: z.array(z.object({ id: Uuid, username: z.string(), fullName: z.string() })),
});
export type CatalogResponse = z.infer<typeof CatalogResponse>;
