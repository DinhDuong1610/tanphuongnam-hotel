import {
  AvailabilityResponse,
  CatalogResponse,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateIndividualReservationRequest,
  type CurrentUser,
  Guest,
  PriceQuoteResponse,
  Reservation,
  type RoomNight,
} from '@tpn/contracts';
import { addDaysIso, todayHotelIso, toHotelDayjs } from '@tpn/ui';
import type { z } from 'zod';
import { buildSeedSegments } from './data/board';
import { MOCK_STAFF_USERS, mockCatalog } from './data/catalog';
import { MOCK_GUESTS } from './data/guests';

type AvailabilityData = z.infer<typeof AvailabilityResponse>;
type ContactData = z.infer<typeof Contact>;
type PriceQuoteData = z.infer<typeof PriceQuoteResponse>;
type RoomNightData = z.infer<typeof RoomNight>;

export class MockHttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'MockHttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const DEFAULT_MOCK_PASSWORD = 'ChangeMe@123';
export const MOCK_SESSION_COOKIE_NAME = 'tpn_session';
const MOCK_COOKIE_PREFIX = 'mock:';
const MOCK_PW_CHANGED_STORAGE_KEY = 'tpn_mock_pw_changed';
const MAX_FAILED_ATTEMPTS = 5;

export interface MockUserRecord {
  id: string;
  username: string;
  fullName: string;
  password: string;
  mustChangePassword: boolean;
  failedAttempts: number;
  locked: boolean;
  rateLimited?: boolean;
}

function buildInitialUsers(): Map<string, MockUserRecord> {
  const map = new Map<string, MockUserRecord>();
  for (const staff of MOCK_STAFF_USERS) {
    map.set(staff.username, {
      id: staff.id,
      username: staff.username,
      fullName: staff.fullName,
      password: DEFAULT_MOCK_PASSWORD,
      // `minh` lands on /frontdesk directly; `huyen` exercises first-login forced password change
      mustChangePassword: staff.username === 'huyen',
      failedAttempts: 0,
      locked: false,
    });
  }

  // Dedicated mock accounts for locked (423) and rate-limited (429) scenarios
  map.set('locked', {
    id: '00000000-000d-4000-8000-000000000098',
    username: 'locked',
    fullName: 'Tài khoản bị khóa',
    password: DEFAULT_MOCK_PASSWORD,
    mustChangePassword: false,
    failedAttempts: MAX_FAILED_ATTEMPTS,
    locked: true,
  });
  map.set('ratelimit', {
    id: '00000000-000d-4000-8000-000000000099',
    username: 'ratelimit',
    fullName: 'Kiểm tra giới hạn tần suất',
    password: DEFAULT_MOCK_PASSWORD,
    mustChangePassword: false,
    failedAttempts: 0,
    locked: false,
    rateLimited: true,
  });

  return map;
}

function cloneInitialCompanies(): Company[] {
  return mockCatalog.companies.map((company) => ({
    ...company,
    contacts: company.contacts.map((contact) => ({ ...contact })),
  }));
}

function cloneInitialGuests(): Guest[] {
  return MOCK_GUESTS.map((guest) => ({ ...guest }));
}

let usersState = buildInitialUsers();
let activeUsername: string | null = null;
let companiesState: Company[] = cloneInitialCompanies();
let guestsState: Guest[] = cloneInitialGuests();
let createdReservations: Reservation[] = [];
let mockEntityCounter = 1;
let nextIndividualCodeSeq = 32200;

function nextMockUuid(group: number): string {
  mockEntityCounter += 1;
  const gHex = group.toString(16).padStart(4, '0');
  const iHex = mockEntityCounter.toString(16).padStart(12, '0');
  return `00000000-${gHex}-4000-8000-${iHex}`;
}

function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

const UNBOOKABLE_HK_STATUSES = new Set(['OUT_OF_ORDER', 'REPAIR', 'LOCKED']);

function readBrowserSessionCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const [rawName, ...rest] = part.trim().split('=');
    if (rawName === MOCK_SESSION_COOKIE_NAME) {
      const value = decodeURIComponent(rest.join('='));
      if (value.startsWith(MOCK_COOKIE_PREFIX)) {
        return value.slice(MOCK_COOKIE_PREFIX.length) || null;
      }
    }
  }
  return null;
}

function writeBrowserSessionCookie(username: string | null): void {
  if (typeof document === 'undefined') return;
  if (username) {
    document.cookie = `${MOCK_SESSION_COOKIE_NAME}=${encodeURIComponent(`${MOCK_COOKIE_PREFIX}${username}`)}; Path=/; SameSite=Lax`;
  } else {
    document.cookie = `${MOCK_SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
  }
}

function hasBrowserPwChanged(username: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(MOCK_PW_CHANGED_STORAGE_KEY);
    if (!raw) return false;
    const list: unknown = JSON.parse(raw);
    return Array.isArray(list) && list.includes(username);
  } catch {
    return false;
  }
}

function markBrowserPwChanged(username: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(MOCK_PW_CHANGED_STORAGE_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    const next = Array.isArray(list) ? Array.from(new Set([...list, username])) : [username];
    window.sessionStorage.setItem(MOCK_PW_CHANGED_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function clearBrowserPwChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(MOCK_PW_CHANGED_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function resetMockState(options?: { authenticatedAs?: string | null }): void {
  usersState = buildInitialUsers();
  activeUsername = options?.authenticatedAs ?? null;
  companiesState = cloneInitialCompanies();
  guestsState = cloneInitialGuests();
  createdReservations = [];
  mockEntityCounter = 1;
  nextIndividualCodeSeq = 32200;
  writeBrowserSessionCookie(activeUsername);
  clearBrowserPwChanged();
}

export function getMockUserRecord(username: string): MockUserRecord | undefined {
  return usersState.get(username.trim().toLowerCase());
}

export function toCurrentUser(record: MockUserRecord): CurrentUser {
  const mustChangePassword =
    record.mustChangePassword && !hasBrowserPwChanged(record.username);
  return {
    id: record.id,
    username: record.username,
    fullName: record.fullName,
    mustChangePassword,
  };
}

export function getActiveMockUser(): MockUserRecord | null {
  const username = activeUsername ?? readBrowserSessionCookie();
  if (!username) return null;
  return usersState.get(username) ?? null;
}

export function setActiveMockUser(username: string | null): void {
  activeUsername = username;
  writeBrowserSessionCookie(username);
  if (!username) {
    clearBrowserPwChanged();
  }
}

export function recordFailedLogin(record: MockUserRecord): void {
  record.failedAttempts += 1;
  if (record.failedAttempts >= MAX_FAILED_ATTEMPTS) {
    record.locked = true;
  }
}

export function completeMockPasswordChange(record: MockUserRecord, newPassword: string): void {
  record.password = newPassword;
  record.mustChangePassword = false;
  markBrowserPwChanged(record.username);
}

export function getMockCatalogSnapshot(): CatalogResponse {
  const sortedCompanies = [...companiesState].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return CatalogResponse.parse({
    ...mockCatalog,
    companies: sortedCompanies,
  });
}

export function getCompanyNameMap(): Map<string, string> {
  return new Map(companiesState.map((c) => [c.id, c.name]));
}

export function getCreatedMockReservations(): readonly Reservation[] {
  return createdReservations;
}

export function addMockCompany(rawInput: z.infer<typeof CreateCompanyRequest>): Company {
  const code = rawInput.code.trim();
  const duplicate = companiesState.find((c) => c.code.toLowerCase() === code.toLowerCase());
  if (duplicate) {
    throw new MockHttpError(409, 'CONFLICT', `Mã công ty "${code}" đã tồn tại.`);
  }

  const company = Company.parse({
    id: nextMockUuid(0x0401),
    code,
    name: rawInput.name.trim(),
    taxCode: rawInput.taxCode?.trim() || null,
    address: rawInput.address?.trim() || null,
    phone: rawInput.phone?.trim() || null,
    email: rawInput.email?.trim() || null,
    isOta: rawInput.isOta ?? false,
    contacts: [],
  });
  companiesState = [...companiesState, company];
  return company;
}

export function addMockContact(
  companyId: string,
  rawInput: z.infer<typeof CreateContactRequest>,
): ContactData {
  const companyIndex = companiesState.findIndex((c) => c.id === companyId);
  if (companyIndex < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy công ty được chọn.');
  }

  const contact = Contact.parse({
    id: nextMockUuid(0x0402),
    companyId,
    name: rawInput.name.trim(),
    phone: rawInput.phone?.trim() || null,
    email: rawInput.email?.trim() || null,
  });

  const targetCompany = companiesState[companyIndex]!;
  companiesState[companyIndex] = {
    ...targetCompany,
    contacts: [...targetCompany.contacts, contact],
  };

  return contact;
}

export function searchMockGuests(q: string): Guest[] {
  const needle = normalizeSearchText(q);
  if (!needle) {
    return [];
  }
  return guestsState
    .filter((guest) => {
      const haystack = normalizeSearchText(
        `${guest.fullName} ${guest.phone ?? ''} ${guest.idNumber ?? ''}`,
      );
      return haystack.includes(needle);
    })
    .slice(0, 20);
}

function listHotelStayDates(arrivalDate: string, departureDate: string): string[] {
  const start = toHotelDayjs(arrivalDate);
  const end = toHotelDayjs(departureDate);
  if (!start || !end) {
    throw new MockHttpError(400, 'VALIDATION_ERROR', 'Ngày đến hoặc ngày đi không hợp lệ.');
  }
  if (end.isBefore(start, 'day')) {
    throw new MockHttpError(400, 'VALIDATION_ERROR', 'Ngày đi không được trước ngày đến.');
  }
  const diffDays = Math.round(end.diff(start, 'day'));
  const nightsCount = Math.max(1, diffDays);
  const dates: string[] = [];
  for (let i = 0; i < nightsCount; i += 1) {
    dates.push(addDaysIso(arrivalDate, i));
  }
  return dates;
}

export function calculateMockQuote(params: {
  roomClassId: string;
  from: string;
  to: string;
  priceTypeId?: string;
  priceVnd?: number;
}): PriceQuoteData {
  const roomClass = mockCatalog.roomClasses.find((rc) => rc.id === params.roomClassId);
  if (!roomClass) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy hạng phòng.');
  }

  const priceType = params.priceTypeId
    ? mockCatalog.priceTypes.find((pt) => pt.id === params.priceTypeId)
    : undefined;
  if (params.priceTypeId && !priceType) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy loại giá.');
  }

  const isFoc = Boolean(priceType?.isFoc);
  const stayDates = listHotelStayDates(params.from, params.to);
  const unitVnd = isFoc ? 0 : (params.priceVnd ?? roomClass.rackRateVnd);
  const unitUsd = isFoc ? '0.00' : roomClass.rackRateUsd;

  const nights = stayDates.map((stayDate) => ({
    stayDate,
    priceVnd: unitVnd,
    priceUsd: unitUsd,
  }));
  const totalVnd = Number(BigInt(unitVnd) * BigInt(nights.length));

  return PriceQuoteResponse.parse({ nights, totalVnd });
}

interface ActiveInterval {
  roomId: string;
  code: string;
  arrivalMs: number;
  departureMs: number;
  arrivalAt: string;
  departureAt: string;
}

function getAllActiveRoomIntervals(): ActiveInterval[] {
  const todayIso = todayHotelIso();
  const intervals: ActiveInterval[] = [];

  for (const seg of buildSeedSegments(todayIso)) {
    if (seg.status === 'NO_SHOW') continue;
    intervals.push({
      roomId: seg.roomId,
      code: seg.reservationCode,
      arrivalMs: Date.parse(seg.arrivalAt),
      departureMs: Date.parse(seg.departureAt),
      arrivalAt: seg.arrivalAt,
      departureAt: seg.departureAt,
    });
  }

  for (const res of createdReservations) {
    for (const room of res.rooms) {
      if (!room.roomId) continue;
      if (room.status === 'CANCELLED' || room.status === 'NO_SHOW') continue;
      intervals.push({
        roomId: room.roomId,
        code: res.code,
        arrivalMs: Date.parse(room.arrivalAt),
        departureMs: Date.parse(room.departureAt),
        arrivalAt: room.arrivalAt,
        departureAt: room.departureAt,
      });
    }
  }

  return intervals;
}

function intervalsOverlap(aStartMs: number, aEndMs: number, bStartMs: number, bEndMs: number): boolean {
  return aStartMs < bEndMs && aEndMs > bStartMs;
}

export function computeMockAvailability(
  from: string,
  to: string,
  roomClassId?: string,
): AvailabilityData {
  // Validate calendar range
  listHotelStayDates(from, to);

  const queryStartIso =
    to === from ? `${from}T00:00:00+07:00` : `${from}T14:00:00+07:00`;
  const queryEndIso =
    to === from ? `${from}T23:59:59+07:00` : `${to}T12:00:00+07:00`;
  const queryStartMs = Date.parse(queryStartIso);
  const queryEndMs = Date.parse(queryEndIso);

  const activeIntervals = getAllActiveRoomIntervals();
  const occupiedRoomIds = new Set<string>();
  for (const interval of activeIntervals) {
    if (intervalsOverlap(queryStartMs, queryEndMs, interval.arrivalMs, interval.departureMs)) {
      occupiedRoomIds.add(interval.roomId);
    }
  }

  const targetClasses = roomClassId
    ? mockCatalog.roomClasses.filter((rc) => rc.id === roomClassId)
    : mockCatalog.roomClasses;

  const byClass = targetClasses.map((rc) => {
    const roomsInClass = mockCatalog.rooms.filter((r) => r.roomClassId === rc.id);
    const freeCount = roomsInClass.filter(
      (r) => !UNBOOKABLE_HK_STATUSES.has(r.hkStatus) && !occupiedRoomIds.has(r.id),
    ).length;
    return {
      roomClassId: rc.id,
      code: rc.code,
      name: rc.name,
      total: roomsInClass.length,
      free: freeCount,
      rackRateVnd: rc.rackRateVnd,
    };
  });

  const targetClassCodes = new Set(targetClasses.map((rc) => rc.code));
  const freeRooms = mockCatalog.rooms
    .filter(
      (r) =>
        targetClassCodes.has(r.roomClassCode) &&
        !UNBOOKABLE_HK_STATUSES.has(r.hkStatus) &&
        !occupiedRoomIds.has(r.id),
    )
    .map((r) => ({
      roomId: r.id,
      number: r.number,
      roomClassCode: r.roomClassCode,
      floor: r.floor,
    }));

  return AvailabilityResponse.parse({ byClass, freeRooms });
}

export function createMockIndividualReservation(
  input: z.infer<typeof CreateIndividualReservationRequest>,
  actorFullName: string,
): Reservation {
  const roomClass = mockCatalog.roomClasses.find((rc) => rc.id === input.room.roomClassId);
  if (!roomClass) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy hạng phòng được chọn.');
  }

  const priceType = mockCatalog.priceTypes.find((pt) => pt.id === input.room.priceTypeId);
  if (!priceType) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy loại giá được chọn.');
  }

  const paymentMethod = mockCatalog.paymentMethods.find((pm) => pm.id === input.paymentMethodId);
  if (!paymentMethod) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phương thức thanh toán.');
  }

  const arrivalMs = Date.parse(input.room.arrivalAt);
  const departureMs = Date.parse(input.room.departureAt);
  if (!Number.isFinite(arrivalMs) || !Number.isFinite(departureMs) || departureMs < arrivalMs) {
    throw new MockHttpError(400, 'VALIDATION_ERROR', 'Ngày giờ đi không được trước ngày giờ đến.');
  }

  if (input.checkInNow) {
    if (!input.room.roomId) {
      throw new MockHttpError(
        422,
        'BUSINESS_RULE',
        'Phải chọn số phòng cụ thể trước khi check-in ngay.',
      );
    }
    if (!input.room.guests.some((g) => g.isRepresentative)) {
      throw new MockHttpError(
        422,
        'BUSINESS_RULE',
        'Phải có ít nhất 1 khách đại diện trước khi check-in ngay.',
      );
    }
  }

  const repCount = input.room.guests.filter((g) => g.isRepresentative).length;
  if (input.room.guests.length > 0 && repCount !== 1) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      'Mỗi phòng phải có đúng 1 khách đại diện.',
    );
  }

  let selectedRoom: (typeof mockCatalog.rooms)[number] | null = null;
  if (input.room.roomId) {
    selectedRoom = mockCatalog.rooms.find((r) => r.id === input.room.roomId) ?? null;
    if (!selectedRoom) {
      throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng được chọn.');
    }
    if (selectedRoom.roomClassId !== roomClass.id) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng được chọn không thuộc hạng phòng đã chọn.');
    }
    if (UNBOOKABLE_HK_STATUSES.has(selectedRoom.hkStatus)) {
      throw new MockHttpError(
        422,
        'BUSINESS_RULE',
        `Phòng ${selectedRoom.number} đang ở trạng thái khóa/bảo trì nên không thể đặt.`,
      );
    }

    const activeIntervals = getAllActiveRoomIntervals();
    const conflict = activeIntervals.find(
      (interval) =>
        interval.roomId === selectedRoom!.id &&
        intervalsOverlap(arrivalMs, departureMs, interval.arrivalMs, interval.departureMs),
    );
    if (conflict) {
      throw new MockHttpError(
        409,
        'ROOM_OVERLAP',
        `Phòng ${selectedRoom.number} đã bị trùng lịch với đặt phòng ${conflict.code} trong khoảng thời gian đã chọn. Vui lòng chọn phòng khác hoặc đổi ngày.`,
      );
    }
  }

  const arrivalHotelDate =
    toHotelDayjs(input.room.arrivalAt)?.format('YYYY-MM-DD') ?? input.room.arrivalAt.slice(0, 10);
  const departureHotelDate =
    toHotelDayjs(input.room.departureAt)?.format('YYYY-MM-DD') ?? input.room.departureAt.slice(0, 10);
  const stayDates = listHotelStayDates(arrivalHotelDate, departureHotelDate);

  const isFoc = priceType.isFoc;
  const fixedPrice = isFoc ? false : input.room.fixedPrice;
  if (fixedPrice && !isFoc && input.room.priceVnd === null) {
    throw new MockHttpError(400, 'VALIDATION_ERROR', 'Vui lòng nhập giá phòng khi bật sửa giá.');
  }

  const nightVnd = isFoc ? 0 : fixedPrice ? (input.room.priceVnd ?? roomClass.rackRateVnd) : roomClass.rackRateVnd;
  const nightUsd = isFoc ? '0.00' : fixedPrice && input.room.priceUsd ? input.room.priceUsd : roomClass.rackRateUsd;
  const source: RoomNightData['source'] = fixedPrice && !isFoc ? 'MANUAL' : 'RACK';

  const roomNights: RoomNightData[] = stayDates.map((stayDate) => ({
    id: nextMockUuid(0x0503),
    stayDate,
    priceVnd: nightVnd,
    priceUsd: nightUsd,
    source,
  }));

  const rawSubtotal = BigInt(nightVnd) * BigInt(roomNights.length);
  const zero = BigInt(0);
  const percentDiscount = isFoc
    ? zero
    : (rawSubtotal * BigInt(input.room.discountPercent) + BigInt(50)) / BigInt(100);
  const amountDiscount = isFoc ? zero : BigInt(input.room.discountAmountVnd);
  const netTotal = rawSubtotal - percentDiscount - amountDiscount;
  const totalVnd = Number(netTotal > zero ? netTotal : zero);

  const savedGuests = input.room.guests.map((item) => {
    const guestId = item.guest.id ?? nextMockUuid(0x0302);
    const parsedGuest = Guest.parse({ ...item.guest, id: guestId });
    const existingIdx = guestsState.findIndex((g) => g.id === guestId);
    if (existingIdx >= 0) {
      guestsState[existingIdx] = parsedGuest;
    } else {
      guestsState = [parsedGuest, ...guestsState];
    }
    return { guest: parsedGuest, isRepresentative: item.isRepresentative };
  });

  const nowIso = `${todayHotelIso()}T10:00:00+07:00`;
  const code = `W${String(nextIndividualCodeSeq).padStart(6, '0')}`;
  nextIndividualCodeSeq += 1;

  const status = input.checkInNow
    ? 'IN_HOUSE'
    : input.confirmed
      ? 'CONFIRMED'
      : 'TENTATIVE';

  const reservation = Reservation.parse({
    id: nextMockUuid(0x0501),
    code,
    kind: 'INDIVIDUAL',
    createdAt: nowIso,
    createdBy: actorFullName,
    companyId: input.companyId,
    contactId: input.contactId,
    customerTypeId: input.customerTypeId,
    marketId: input.marketId,
    provinceId: input.provinceId,
    salePlaceId: input.salePlaceId,
    bookerName: input.bookerName,
    bookerPhone: input.bookerPhone,
    bookerEmail: input.bookerEmail,
    fax: input.fax,
    groupCode: input.groupCode,
    groupName: input.groupName,
    otaRef: input.otaRef,
    paymentMethodId: input.paymentMethodId,
    currency: input.currency,
    exchangeRate: input.exchangeRate,
    companyPaysRoom: input.companyPaysRoom,
    companyPaysService: input.companyPaysService,
    hidePriceOnInvoice: input.hidePriceOnInvoice,
    showGuestName: input.showGuestName,
    confirmed: input.checkInNow ? true : input.confirmed,
    note: input.note,
    rooms: [
      {
        id: nextMockUuid(0x0502),
        roomClassId: roomClass.id,
        roomClassCode: roomClass.code,
        roomId: selectedRoom?.id ?? null,
        roomNumber: selectedRoom?.number ?? null,
        arrivalAt: input.room.arrivalAt,
        departureAt: input.room.departureAt,
        nights: roomNights.length,
        adults: input.room.adults,
        children: input.room.children,
        breakfast: input.room.breakfast,
        priceTypeId: input.room.priceTypeId,
        fixedPrice,
        discountPercent: input.room.discountPercent,
        discountAmountVnd: input.room.discountAmountVnd,
        status,
        checkedInAt: input.checkInNow ? nowIso : null,
        checkedOutAt: null,
        roomNights,
        totalVnd,
        depositVnd: 0,
        paidVnd: 0,
        remainingVnd: totalVnd,
        guests: savedGuests,
      },
    ],
  });

  createdReservations = [...createdReservations, reservation];
  return reservation;
}
