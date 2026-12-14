import {
  AvailabilityResponse,
  CatalogResponse,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  type CurrentUser,
  Guest,
  type HousekeepingStatus,
  PriceQuoteResponse,
  Reservation,
  type ReservationRoom,
  ReservationSearchQuery,
  ReservationSearchResponse,
  Room,
  RoomClass,
  type RoomNight,
  UpdateRoomClassPriceRequest,
} from '@tpn/contracts';
import { addDaysIso, todayHotelIso, toHotelDayjs } from '@tpn/ui';
import type { z } from 'zod';
import { buildSeedSegments } from './data/board';
import { MOCK_STAFF_USERS, mockCatalog } from './data/catalog';
import { MOCK_GUESTS } from './data/guests';
import { buildSeedReservations } from './data/reservations';

type AvailabilityData = z.infer<typeof AvailabilityResponse>;
type ContactData = z.infer<typeof Contact>;
type PriceQuoteData = z.infer<typeof PriceQuoteResponse>;
type RoomNightData = z.infer<typeof RoomNight>;
type StayAction = 'check-in' | 'check-out' | 'restore-check-in' | 'revert-check-in';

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

function cloneInitialRoomClasses(): RoomClass[] {
  return mockCatalog.roomClasses.map((rc) => ({ ...rc }));
}

function cloneInitialRooms(): Room[] {
  return mockCatalog.rooms.map((room) => ({ ...room }));
}

function cloneInitialGuests(): Guest[] {
  return MOCK_GUESTS.map((guest) => ({ ...guest }));
}

function cloneReservation(res: Reservation): Reservation {
  return {
    ...res,
    rooms: res.rooms.map((room) => ({
      ...room,
      roomNights: room.roomNights.map((n) => ({ ...n })),
      guests: room.guests.map((g) => ({
        isRepresentative: g.isRepresentative,
        guest: { ...g.guest },
      })),
    })),
  };
}

let usersState = buildInitialUsers();
let activeUsername: string | null = null;
let roomClassesState: RoomClass[] = cloneInitialRoomClasses();
let roomsState: Room[] = cloneInitialRooms();
let companiesState: Company[] = cloneInitialCompanies();
let guestsState: Guest[] = cloneInitialGuests();
let reservationsState: Reservation[] = buildSeedReservations(todayHotelIso());
let mutatedReservationIds = new Set<string>();
let mockEntityCounter = 1;
let nextIndividualCodeSeq = 32200;
let nextGroupCodeSeq = 44;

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
  roomClassesState = cloneInitialRoomClasses();
  roomsState = cloneInitialRooms();
  companiesState = cloneInitialCompanies();
  guestsState = cloneInitialGuests();
  reservationsState = buildSeedReservations(todayHotelIso());
  mutatedReservationIds = new Set<string>();
  mockEntityCounter = 1;
  nextIndividualCodeSeq = 32200;
  nextGroupCodeSeq = 44;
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

export function getMockRoomClasses(): RoomClass[] {
  return [...roomClassesState].sort((a, b) => a.sort - b.sort);
}

export function updateMockRoomClassPrice(
  id: string,
  input: z.infer<typeof UpdateRoomClassPriceRequest>,
  actorFullName: string,
): RoomClass {
  const index = roomClassesState.findIndex((rc) => rc.id === id);
  if (index < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy hạng phòng.');
  }
  if (input.rackRateUsd.startsWith('-')) {
    throw new MockHttpError(400, 'VALIDATION_ERROR', 'Giá USD không được âm.');
  }
  const current = roomClassesState[index]!;
  const updated = RoomClass.parse({
    ...current,
    rackRateVnd: input.rackRateVnd,
    rackRateUsd: input.rackRateUsd,
    stdPersons: input.stdPersons ?? current.stdPersons,
    priceUpdatedAt: `${todayHotelIso()}T10:30:00+07:00`,
    priceUpdatedBy: actorFullName,
  });
  roomClassesState[index] = updated;
  return updated;
}

export function getMockCatalogSnapshot(): CatalogResponse {
  const sortedCompanies = [...companiesState].sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  return CatalogResponse.parse({
    ...mockCatalog,
    roomClasses: getMockRoomClasses(),
    rooms: roomsState,
    companies: sortedCompanies,
  });
}

export function getCompanyNameMap(): Map<string, string> {
  return new Map(companiesState.map((c) => [c.id, c.name]));
}

export function getRoomHkOverrides(): Map<string, HousekeepingStatus> {
  return new Map(roomsState.map((r) => [r.id, r.hkStatus]));
}

export function getMutatedMockReservations(): readonly Reservation[] {
  return reservationsState.filter((r) => mutatedReservationIds.has(r.id));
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
  const roomClass = roomClassesState.find((rc) => rc.id === params.roomClassId);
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
  reservationRoomId: string;
  roomId: string;
  code: string;
  arrivalMs: number;
  departureMs: number;
}

function getAllActiveRoomIntervals(excludeReservationRoomId?: string): ActiveInterval[] {
  const todayIso = todayHotelIso();
  const intervals: ActiveInterval[] = [];

  for (const seg of buildSeedSegments(todayIso)) {
    if (seg.status !== 'LOCK') continue;
    intervals.push({
      reservationRoomId: seg.reservationRoomId,
      roomId: seg.roomId,
      code: seg.reservationCode,
      arrivalMs: Date.parse(seg.arrivalAt),
      departureMs: Date.parse(seg.departureAt),
    });
  }

  for (const res of reservationsState) {
    for (const room of res.rooms) {
      if (!room.roomId) continue;
      if (room.id === excludeReservationRoomId) continue;
      if (room.status === 'CANCELLED' || room.status === 'NO_SHOW') continue;
      intervals.push({
        reservationRoomId: room.id,
        roomId: room.roomId,
        code: res.code,
        arrivalMs: Date.parse(room.arrivalAt),
        departureMs: Date.parse(room.departureAt),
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
    ? roomClassesState.filter((rc) => rc.id === roomClassId)
    : getMockRoomClasses();

  const byClass = targetClasses.map((rc) => {
    const roomsInClass = roomsState.filter((r) => r.roomClassId === rc.id);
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
  const freeRooms = roomsState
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

function recomputeRoomTotals(
  roomNights: RoomNightData[],
  discountPercent: number,
  discountAmountVnd: number,
  isFoc: boolean,
  depositVnd: number,
  paidVnd: number,
): { totalVnd: number; remainingVnd: number } {
  if (isFoc) {
    return { totalVnd: 0, remainingVnd: 0 };
  }
  const subtotal = roomNights.reduce((acc, night) => acc + BigInt(night.priceVnd), BigInt(0));
  const zero = BigInt(0);
  const pctDisc = (subtotal * BigInt(discountPercent) + BigInt(50)) / BigInt(100);
  const net = subtotal - pctDisc - BigInt(discountAmountVnd);
  const total = net > zero ? net : zero;
  const settled = BigInt(depositVnd) + BigInt(paidVnd);
  const remaining = total > settled ? total - settled : zero;
  return {
    totalVnd: Number(total),
    remainingVnd: Number(remaining),
  };
}

function saveGuestsFromInputs(
  inputs: CreateIndividualReservationRequest['room']['guests'],
): ReservationRoom['guests'] {
  const repCount = inputs.filter((g) => g.isRepresentative).length;
  if (repCount > 1) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Mỗi phòng chỉ được có tối đa 1 khách đại diện.');
  }
  return inputs.map((item) => {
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
}

function validateStayGuestsF12(room: ReservationRoom): void {
  if (!room.guests.some((g) => g.isRepresentative)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Thiếu thông tin khách bắt buộc.', {
      reservationRoomId: room.id,
      fields: [{ path: ['guests'], message: 'Thiếu khách đại diện.' }],
    });
  }

  const catalogRoom = room.roomId ? roomsState.find((r) => r.id === room.roomId) : null;
  if (catalogRoom?.isVirtual) {
    return;
  }

  const missing: { path: (string | number)[]; message: string }[] = [];
  room.guests.forEach((link, index) => {
    const guest = link.guest;
    const baseFields = ['fullName', 'gender', 'dob', 'nationalityIso3', 'idType', 'idNumber'] as const;
    const extraFields =
      guest.nationalityIso3 === 'VNM'
        ? (['addressLine', 'ward', 'province'] as const)
        : (['visaType', 'visaNumber', 'entryDate', 'entryPort', 'entryPurpose'] as const);

    for (const field of [...baseFields, ...extraFields]) {
      const val = guest[field];
      if (val === null || val === undefined || (typeof val === 'string' && !val.trim())) {
        missing.push({
          path: ['guests', index, 'guest', field],
          message: 'Trường bắt buộc để khai báo lưu trú.',
        });
      }
    }

    if (
      guest.nationalityIso3 &&
      guest.nationalityIso3 !== 'VNM' &&
      guest.idType &&
      guest.idType !== 'PASSPORT'
    ) {
      missing.push({
        path: ['guests', index, 'guest', 'idType'],
        message: 'Khách nước ngoài cần hộ chiếu.',
      });
    }
    if (
      guest.nationalityIso3 === 'VNM' &&
      guest.idType &&
      !['CCCD', 'CMND', 'OTHER'].includes(guest.idType)
    ) {
      missing.push({
        path: ['guests', index, 'guest', 'idType'],
        message: 'Cần giấy tờ định danh Việt Nam.',
      });
    }
  });

  if (missing.length > 0) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Thiếu thông tin khách bắt buộc.', {
      reservationRoomId: room.id,
      fields: missing,
    });
  }
}

export function createMockIndividualReservation(
  input: z.infer<typeof CreateIndividualReservationRequest>,
  actorFullName: string,
): Reservation {
  const roomClass = roomClassesState.find((rc) => rc.id === input.room.roomClassId);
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
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Mỗi phòng phải có đúng 1 khách đại diện.');
  }

  let selectedRoom: Room | null = null;
  if (input.room.roomId) {
    selectedRoom = roomsState.find((r) => r.id === input.room.roomId) ?? null;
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

  const { totalVnd } = recomputeRoomTotals(
    roomNights,
    input.room.discountPercent,
    input.room.discountAmountVnd,
    isFoc,
    0,
    0,
  );

  const savedGuests = saveGuestsFromInputs(input.room.guests);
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

  if (input.checkInNow && selectedRoom) {
    validateStayGuestsF12(reservation.rooms[0]!);
    const rIdx = roomsState.findIndex((r) => r.id === selectedRoom!.id);
    if (rIdx >= 0) roomsState[rIdx] = { ...roomsState[rIdx]!, hkStatus: 'DIRTY' };
  }

  reservationsState = [reservation, ...reservationsState];
  mutatedReservationIds.add(reservation.id);
  return cloneReservation(reservation);
}

export function createMockGroupReservation(
  input: z.infer<typeof CreateGroupReservationRequest>,
  actorFullName: string,
): Reservation {
  const paymentMethod = mockCatalog.paymentMethods.find((pm) => pm.id === input.paymentMethodId);
  if (!paymentMethod) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phương thức thanh toán.');
  }

  const arrivalMs = Date.parse(input.arrivalAt);
  const departureMs = Date.parse(input.departureAt);
  if (!Number.isFinite(arrivalMs) || !Number.isFinite(departureMs) || departureMs <= arrivalMs) {
    throw new MockHttpError(400, 'VALIDATION_ERROR', 'Ngày giờ đi phải sau ngày giờ đến.');
  }

  const arrivalHotelDate =
    toHotelDayjs(input.arrivalAt)?.format('YYYY-MM-DD') ?? input.arrivalAt.slice(0, 10);
  const departureHotelDate =
    toHotelDayjs(input.departureAt)?.format('YYYY-MM-DD') ?? input.departureAt.slice(0, 10);
  const stayDates = listHotelStayDates(arrivalHotelDate, departureHotelDate);

  const nowIso = `${todayHotelIso()}T10:10:00+07:00`;
  const code = `B${String(nextGroupCodeSeq).padStart(6, '0')}`;
  nextGroupCodeSeq += 1;

  const rooms: ReservationRoom[] = [];
  for (const line of input.lines) {
    const roomClass = roomClassesState.find((rc) => rc.id === line.roomClassId);
    if (!roomClass) {
      throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy hạng phòng được chọn.');
    }
    const priceType = mockCatalog.priceTypes.find((pt) => pt.id === line.priceTypeId);
    if (!priceType) {
      throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy loại giá được chọn.');
    }

    const isFoc = priceType.isFoc;
    const fixedPrice = isFoc ? false : line.fixedPrice;
    const nightVnd = isFoc ? 0 : fixedPrice ? (line.priceVnd ?? roomClass.rackRateVnd) : roomClass.rackRateVnd;
    const nightUsd = isFoc ? '0.00' : fixedPrice && line.priceUsd ? line.priceUsd : roomClass.rackRateUsd;
    const source: RoomNightData['source'] = fixedPrice && !isFoc ? 'MANUAL' : 'RACK';

    for (let i = 0; i < line.quantity; i += 1) {
      const roomNights: RoomNightData[] = stayDates.map((stayDate) => ({
        id: nextMockUuid(0x0513),
        stayDate,
        priceVnd: nightVnd,
        priceUsd: nightUsd,
        source,
      }));
      const { totalVnd } = recomputeRoomTotals(
        roomNights,
        isFoc ? 0 : line.discountPercent,
        isFoc ? 0 : line.discountAmountVnd,
        isFoc,
        0,
        0,
      );

      rooms.push({
        id: nextMockUuid(0x0512),
        roomClassId: roomClass.id,
        roomClassCode: roomClass.code,
        roomId: null,
        roomNumber: null,
        arrivalAt: input.arrivalAt,
        departureAt: input.departureAt,
        nights: roomNights.length,
        adults: line.personsPerRoom,
        children: 0,
        breakfast: 0,
        priceTypeId: line.priceTypeId,
        fixedPrice,
        discountPercent: isFoc ? 0 : line.discountPercent,
        discountAmountVnd: isFoc ? 0 : line.discountAmountVnd,
        status: input.confirmed ? 'CONFIRMED' : 'TENTATIVE',
        checkedInAt: null,
        checkedOutAt: null,
        roomNights,
        totalVnd,
        depositVnd: 0,
        paidVnd: 0,
        remainingVnd: totalVnd,
        guests: [],
      });
    }
  }

  const reservation = Reservation.parse({
    id: nextMockUuid(0x0511),
    code,
    kind: 'GROUP',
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
    groupCode: input.groupCode ?? code,
    groupName: input.groupName.trim(),
    otaRef: input.otaRef,
    paymentMethodId: input.paymentMethodId,
    currency: input.currency,
    exchangeRate: input.exchangeRate,
    companyPaysRoom: input.companyPaysRoom,
    companyPaysService: input.companyPaysService,
    hidePriceOnInvoice: input.hidePriceOnInvoice,
    showGuestName: input.showGuestName,
    confirmed: input.confirmed,
    note: input.note,
    rooms,
  });

  reservationsState = [reservation, ...reservationsState];
  mutatedReservationIds.add(reservation.id);
  return cloneReservation(reservation);
}

export function getMockReservation(id: string): Reservation {
  const found = reservationsState.find((r) => r.id === id);
  if (!found) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
  }
  return cloneReservation(found);
}

function findReservationIndexByRoomId(rid: string): { resIdx: number; roomIdx: number } {
  for (let resIdx = 0; resIdx < reservationsState.length; resIdx += 1) {
    const res = reservationsState[resIdx]!;
    const roomIdx = res.rooms.findIndex((r) => r.id === rid);
    if (roomIdx >= 0) {
      return { resIdx, roomIdx };
    }
  }
  throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng trong đặt phòng.');
}

function dateInFilterRange(
  isoDateTime: string,
  fromDate?: string,
  toDate?: string,
): boolean {
  const datePart = toHotelDayjs(isoDateTime)?.format('YYYY-MM-DD') ?? isoDateTime.slice(0, 10);
  if (fromDate && datePart < fromDate) return false;
  if (toDate && datePart > toDate) return false;
  return true;
}

export function searchMockReservations(
  query: z.infer<typeof ReservationSearchQuery>,
): z.infer<typeof ReservationSearchResponse> {
  const companyMap = getCompanyNameMap();
  const rows: z.infer<typeof ReservationSearchResponse>['items'] = [];

  for (const res of reservationsState) {
    const companyName = res.companyId ? (companyMap.get(res.companyId) ?? null) : null;
    for (const room of res.rooms) {
      const repGuest =
        room.guests.find((g) => g.isRepresentative)?.guest.fullName ??
        room.guests[0]?.guest.fullName ??
        null;

      if (!dateInFilterRange(res.createdAt, query.createdFrom, query.createdTo)) continue;
      if (!dateInFilterRange(room.arrivalAt, query.arrivalFrom, query.arrivalTo)) continue;
      if (!dateInFilterRange(room.departureAt, query.departureFrom, query.departureTo)) continue;

      if (query.code && !normalizeSearchText(res.code).includes(normalizeSearchText(query.code))) {
        continue;
      }
      if (
        query.groupCode &&
        !normalizeSearchText(res.groupCode ?? '').includes(normalizeSearchText(query.groupCode))
      ) {
        continue;
      }
      if (
        query.groupName &&
        !normalizeSearchText(res.groupName ?? '').includes(normalizeSearchText(query.groupName))
      ) {
        continue;
      }
      if (
        query.bookerName &&
        !normalizeSearchText(res.bookerName ?? '').includes(normalizeSearchText(query.bookerName))
      ) {
        continue;
      }
      if (query.guestName) {
        const needle = normalizeSearchText(query.guestName);
        const matchesGuest = room.guests.some((g) =>
          normalizeSearchText(g.guest.fullName).includes(needle),
        );
        if (!matchesGuest) continue;
      }

      if (query.state && query.state.length > 0) {
        const matchesAnyState = query.state.some((st) => {
          if (st === 'CANCELLED' || st === 'CHECKED_OUT') {
            return room.status === st;
          }
          if (st === 'UNASSIGNED') {
            return room.roomId === null && room.status !== 'CANCELLED' && room.status !== 'CHECKED_OUT';
          }
          return room.roomId !== null && room.status !== 'CANCELLED' && room.status !== 'CHECKED_OUT';
        });
        if (!matchesAnyState) continue;
      }

      rows.push({
        reservationId: res.id,
        reservationRoomId: room.id,
        code: res.code,
        groupCode: res.groupCode,
        createdAt: res.createdAt,
        createdBy: res.createdBy,
        companyName,
        guestName: repGuest,
        bookerName: res.bookerName,
        arrivalAt: room.arrivalAt,
        departureAt: room.departureAt,
        roomNumber: room.roomNumber,
        nights: room.nights,
        priceVnd: room.roomNights[0]?.priceVnd ?? 0,
        totalVnd: room.totalVnd,
        status: room.status,
        hasDeposit: room.depositVnd > 0,
        currency: res.currency,
        roomClassCode: room.roomClassCode,
        note: res.note,
      });
    }
  }

  rows.sort((a, b) => {
    const tDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    if (tDiff !== 0) return tDiff;
    const idCmp = b.reservationId.localeCompare(a.reservationId);
    if (idCmp !== 0) return idCmp;
    return a.reservationRoomId.localeCompare(b.reservationRoomId);
  });

  const total = rows.length;
  const start = (query.page - 1) * query.pageSize;
  const items = rows.slice(start, start + query.pageSize);

  return ReservationSearchResponse.parse({
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
  });
}

export function updateMockReservationHeader(
  id: string,
  patch: Partial<Reservation>,
): Reservation {
  const idx = reservationsState.findIndex((r) => r.id === id);
  if (idx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
  }
  const existing = reservationsState[idx]!;
  if (patch.confirmed === false && existing.confirmed) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      'Không thể hoàn tác xác nhận qua thông tin chung.',
    );
  }
  const nextConfirmed = patch.confirmed ?? existing.confirmed;
  const nextRooms = patch.confirmed
    ? existing.rooms.map((rm) => (rm.status === 'TENTATIVE' ? { ...rm, status: 'CONFIRMED' as const } : rm))
    : existing.rooms;

  const updated = Reservation.parse({
    ...existing,
    ...patch,
    id: existing.id,
    code: existing.code,
    kind: existing.kind,
    createdAt: existing.createdAt,
    createdBy: existing.createdBy,
    confirmed: nextConfirmed,
    rooms: nextRooms,
  });
  reservationsState[idx] = updated;
  mutatedReservationIds.add(updated.id);
  return cloneReservation(updated);
}

export function confirmMockReservation(id: string): Reservation {
  return updateMockReservationHeader(id, { confirmed: true });
}

export function cancelMockReservation(id: string): Reservation {
  const idx = reservationsState.findIndex((r) => r.id === id);
  if (idx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
  }
  const existing = reservationsState[idx]!;
  if (
    existing.rooms.some(
      (rm) => !['TENTATIVE', 'CONFIRMED', 'NO_SHOW', 'CANCELLED'].includes(rm.status),
    )
  ) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      'Không thể hủy đoàn có khách đang ở hoặc đã trả phòng.',
    );
  }
  const updated: Reservation = {
    ...existing,
    rooms: existing.rooms.map((rm) => ({ ...rm, status: 'CANCELLED' })),
  };
  reservationsState[idx] = updated;
  mutatedReservationIds.add(updated.id);
  return cloneReservation(updated);
}

export function assignMockRoom(
  reservationId: string,
  rid: string,
  roomId: string,
): Reservation {
  const resIdx = reservationsState.findIndex((r) => r.id === reservationId);
  if (resIdx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
  }
  const res = reservationsState[resIdx]!;
  const roomIdx = res.rooms.findIndex((rm) => rm.id === rid);
  if (roomIdx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng cần gán.');
  }
  const slot = res.rooms[roomIdx]!;
  if (slot.status !== 'TENTATIVE' && slot.status !== 'CONFIRMED') {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Chỉ gán phòng cho đặt phòng đang chờ hoặc đã xác nhận.');
  }

  const targetRoom = roomsState.find((r) => r.id === roomId);
  if (!targetRoom) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng vật lý.');
  }
  if (targetRoom.roomClassId !== slot.roomClassId) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng được chọn không cùng hạng phòng.');
  }
  if (UNBOOKABLE_HK_STATUSES.has(targetRoom.hkStatus)) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      `Phòng ${targetRoom.number} đang khóa/sửa chữa nên không thể gán.`,
    );
  }

  const arrivalMs = Date.parse(slot.arrivalAt);
  const departureMs = Date.parse(slot.departureAt);
  const activeIntervals = getAllActiveRoomIntervals(slot.id);
  const conflict = activeIntervals.find(
    (interval) =>
      interval.roomId === targetRoom.id &&
      intervalsOverlap(arrivalMs, departureMs, interval.arrivalMs, interval.departureMs),
  );
  if (conflict) {
    throw new MockHttpError(
      409,
      'ROOM_OVERLAP',
      `Phòng ${targetRoom.number} bị trùng lịch với đặt phòng ${conflict.code}.`,
    );
  }

  const nextRooms = [...res.rooms];
  nextRooms[roomIdx] = {
    ...slot,
    roomId: targetRoom.id,
    roomNumber: targetRoom.number,
  };
  const updated = { ...res, rooms: nextRooms };
  reservationsState[resIdx] = updated;
  mutatedReservationIds.add(updated.id);
  return cloneReservation(updated);
}

export function autoAssignMockReservation(reservationId: string): Reservation {
  const resIdx = reservationsState.findIndex((r) => r.id === reservationId);
  if (resIdx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
  }
  const res = reservationsState[resIdx]!;
  const pendingSlots = res.rooms.filter(
    (rm) => !rm.roomId && (rm.status === 'TENTATIVE' || rm.status === 'CONFIRMED'),
  );
  if (pendingSlots.length === 0) {
    return cloneReservation(res);
  }

  const busy = getAllActiveRoomIntervals().map((item) => ({ ...item }));
  const sortedBookableRooms = [...roomsState]
    .filter((r) => !UNBOOKABLE_HK_STATUSES.has(r.hkStatus))
    .sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true }));

  const assignments = new Map<string, Room>();
  for (const slot of pendingSlots) {
    const startMs = Date.parse(slot.arrivalAt);
    const endMs = Date.parse(slot.departureAt);
    const match = sortedBookableRooms.find(
      (candidate) =>
        candidate.roomClassId === slot.roomClassId &&
        !busy.some(
          (b) => b.roomId === candidate.id && intervalsOverlap(startMs, endMs, b.arrivalMs, b.departureMs),
        ),
    );
    if (!match) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Không đủ phòng trống để tự gán toàn bộ.');
    }
    assignments.set(slot.id, match);
    busy.push({
      reservationRoomId: slot.id,
      roomId: match.id,
      code: res.code,
      arrivalMs: startMs,
      departureMs: endMs,
    });
  }

  const nextRooms = res.rooms.map((rm) => {
    const assigned = assignments.get(rm.id);
    if (!assigned) return rm;
    return {
      ...rm,
      roomId: assigned.id,
      roomNumber: assigned.number,
    };
  });

  const updated = { ...res, rooms: nextRooms };
  reservationsState[resIdx] = updated;
  mutatedReservationIds.add(updated.id);
  return cloneReservation(updated);
}

export function updateMockReservationRoom(
  rid: string,
  patch: {
    roomClassId?: string;
    arrivalAt?: string;
    departureAt?: string;
    adults?: number;
    children?: number;
    breakfast?: number;
    priceTypeId?: string;
    fixedPrice?: boolean;
    priceVnd?: number | null;
    priceUsd?: string | null;
    discountPercent?: number;
    discountAmountVnd?: number;
    priceFromDate?: string;
    guests?: CreateIndividualReservationRequest['room']['guests'];
  },
): ReservationRoom {
  const { resIdx, roomIdx } = findReservationIndexByRoomId(rid);
  const res = reservationsState[resIdx]!;
  const slot = res.rooms[roomIdx]!;

  if (slot.status !== 'TENTATIVE' && slot.status !== 'CONFIRMED' && slot.status !== 'IN_HOUSE') {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Không thể sửa phòng đã trả hoặc đã hủy.');
  }
  if (
    slot.status === 'IN_HOUSE' &&
    (patch.arrivalAt !== undefined ||
      patch.roomClassId !== undefined ||
      patch.adults !== undefined ||
      patch.children !== undefined ||
      patch.breakfast !== undefined)
  ) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      'Khách đang ở phải dùng luồng chuyển phòng; không đổi ngày đến.',
    );
  }

  const nextClassId = patch.roomClassId ?? slot.roomClassId;
  const roomClass = roomClassesState.find((rc) => rc.id === nextClassId);
  if (!roomClass) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy hạng phòng.');
  }

  const nextPriceTypeId = patch.priceTypeId ?? slot.priceTypeId;
  const priceType = mockCatalog.priceTypes.find((pt) => pt.id === nextPriceTypeId);
  if (!priceType) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy loại giá.');
  }

  const nextArrivalAt = patch.arrivalAt ?? slot.arrivalAt;
  const nextDepartureAt = patch.departureAt ?? slot.departureAt;
  const arrivalDate = toHotelDayjs(nextArrivalAt)?.format('YYYY-MM-DD') ?? nextArrivalAt.slice(0, 10);
  const departureDate =
    toHotelDayjs(nextDepartureAt)?.format('YYYY-MM-DD') ?? nextDepartureAt.slice(0, 10);
  const stayDates = listHotelStayDates(arrivalDate, departureDate);

  const isFoc = priceType.isFoc;
  const nextFixedPrice = isFoc ? false : (patch.fixedPrice ?? slot.fixedPrice);
  const unitVnd = isFoc
    ? 0
    : nextFixedPrice
      ? (patch.priceVnd ?? slot.roomNights[0]?.priceVnd ?? roomClass.rackRateVnd)
      : roomClass.rackRateVnd;
  const unitUsd = isFoc
    ? '0.00'
    : nextFixedPrice && patch.priceUsd
      ? patch.priceUsd
      : roomClass.rackRateUsd;
  const source: RoomNightData['source'] = nextFixedPrice && !isFoc ? 'MANUAL' : 'RACK';

  let nextNights = slot.roomNights;
  const repricing =
    patch.priceFromDate !== undefined ||
    patch.priceTypeId !== undefined ||
    patch.fixedPrice !== undefined ||
    patch.priceVnd !== undefined ||
    patch.priceUsd !== undefined ||
    patch.roomClassId !== undefined;
  const datesChanged = nextArrivalAt !== slot.arrivalAt || nextDepartureAt !== slot.departureAt;

  if (patch.priceFromDate) {
    if (
      patch.arrivalAt !== undefined ||
      patch.departureAt !== undefined ||
      patch.roomClassId !== undefined ||
      patch.discountPercent !== undefined ||
      patch.discountAmountVnd !== undefined
    ) {
      throw new MockHttpError(
        422,
        'BUSINESS_RULE',
        'Đổi giá từ ngày X không kèm thay đổi ngày, hạng hoặc giảm giá toàn kỳ.',
      );
    }
    if (!slot.roomNights.some((n) => n.stayDate === patch.priceFromDate)) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Ngày áp dụng phải là một đêm trong kỳ ở.');
    }
    nextNights = slot.roomNights.map((night) =>
      night.stayDate >= patch.priceFromDate!
        ? { ...night, priceVnd: unitVnd, priceUsd: unitUsd, source }
        : night,
    );
  } else if (repricing && slot.status === 'IN_HOUSE') {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Đổi giá khách đang ở cần priceFromDate.');
  } else if (repricing || datesChanged) {
    const oldMap = new Map(slot.roomNights.map((n) => [n.stayDate, n]));
    const first = slot.roomNights[0];
    nextNights = stayDates.map((stayDate) => {
      const prev = oldMap.get(stayDate);
      if (!repricing && first) {
        return {
          id: prev?.id ?? nextMockUuid(0x0514),
          stayDate,
          priceVnd: prev?.priceVnd ?? first.priceVnd,
          priceUsd: prev?.priceUsd ?? first.priceUsd,
          source: prev?.source ?? first.source,
        };
      }
      return {
        id: prev?.id ?? nextMockUuid(0x0514),
        stayDate,
        priceVnd: unitVnd,
        priceUsd: unitUsd,
        source,
      };
    });
  }

  const nextDiscountPercent = isFoc ? 0 : (patch.discountPercent ?? slot.discountPercent);
  const nextDiscountAmountVnd = isFoc ? 0 : (patch.discountAmountVnd ?? slot.discountAmountVnd);
  const nextGuests = patch.guests !== undefined ? saveGuestsFromInputs(patch.guests) : slot.guests;

  const { totalVnd, remainingVnd } = recomputeRoomTotals(
    nextNights,
    nextDiscountPercent,
    nextDiscountAmountVnd,
    isFoc,
    slot.depositVnd,
    slot.paidVnd,
  );

  const updatedSlot: ReservationRoom = {
    ...slot,
    roomClassId: roomClass.id,
    roomClassCode: roomClass.code,
    arrivalAt: nextArrivalAt,
    departureAt: nextDepartureAt,
    nights: nextNights.length,
    adults: patch.adults ?? slot.adults,
    children: patch.children ?? slot.children,
    breakfast: patch.breakfast ?? slot.breakfast,
    priceTypeId: nextPriceTypeId,
    fixedPrice: nextFixedPrice,
    discountPercent: nextDiscountPercent,
    discountAmountVnd: nextDiscountAmountVnd,
    roomNights: nextNights,
    totalVnd,
    remainingVnd,
    guests: nextGuests,
  };

  const nextRooms = [...res.rooms];
  nextRooms[roomIdx] = updatedSlot;
  reservationsState[resIdx] = { ...res, rooms: nextRooms };
  mutatedReservationIds.add(res.id);
  return { ...updatedSlot };
}

export function roomActionMock(
  rid: string,
  action: 'cancel' | 'no-show' | 'revert-no-show',
): ReservationRoom {
  const { resIdx, roomIdx } = findReservationIndexByRoomId(rid);
  const res = reservationsState[resIdx]!;
  const slot = res.rooms[roomIdx]!;

  let nextStatus = slot.status;
  if (action === 'cancel') {
    if (!['TENTATIVE', 'CONFIRMED', 'NO_SHOW', 'CANCELLED'].includes(slot.status)) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Không thể hủy phòng đang ở hoặc đã trả.');
    }
    nextStatus = 'CANCELLED';
  } else if (action === 'no-show') {
    if (slot.status !== 'CONFIRMED') {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Chỉ đánh dấu No-show cho phòng đã xác nhận.');
    }
    nextStatus = 'NO_SHOW';
  } else {
    if (slot.status !== 'NO_SHOW') {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng không ở trạng thái No-show.');
    }
    nextStatus = 'CONFIRMED';
  }

  const updatedSlot: ReservationRoom = { ...slot, status: nextStatus };
  const nextRooms = [...res.rooms];
  nextRooms[roomIdx] = updatedSlot;
  reservationsState[resIdx] = { ...res, rooms: nextRooms };
  mutatedReservationIds.add(res.id);
  return { ...updatedSlot };
}

function applyStayMock(res: Reservation, slot: ReservationRoom, action: StayAction): ReservationRoom {
  if (!slot.roomId) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phải gán phòng trước khi thao tác lưu trú.');
  }
  const physicalRoomIdx = roomsState.findIndex((r) => r.id === slot.roomId);
  const physicalRoom = physicalRoomIdx >= 0 ? roomsState[physicalRoomIdx]! : null;
  if (!physicalRoom) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng vật lý.');
  }

  const todayIso = todayHotelIso();
  const nowIso = `${todayIso}T14:00:00+07:00`;

  const ensureVacantPhysicalRoom = (targetRoomId: string, excludeRid: string) => {
    const occupied = reservationsState.some((r) =>
      r.rooms.some(
        (rm) => rm.id !== excludeRid && rm.roomId === targetRoomId && rm.status === 'IN_HOUSE',
      ),
    );
    if (occupied) {
      throw new MockHttpError(409, 'CONFLICT', `Phòng ${physicalRoom.number} hiện đang có khách ở.`);
    }
  };

  if (action === 'check-in' || action === 'restore-check-in') {
    if (slot.status !== (action === 'check-in' ? 'CONFIRMED' : 'CHECKED_OUT')) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Trạng thái phòng không cho phép nhận phòng.');
    }
    if (action === 'restore-check-in') {
      const coDate = slot.checkedOutAt ? toHotelDayjs(slot.checkedOutAt)?.format('YYYY-MM-DD') : null;
      if (!coDate || coDate !== todayIso) {
        throw new MockHttpError(422, 'BUSINESS_RULE', 'Chỉ khôi phục trả phòng trong cùng ngày khách sạn.');
      }
    }
    if (UNBOOKABLE_HK_STATUSES.has(physicalRoom.hkStatus)) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng không được kinh doanh.');
    }
    ensureVacantPhysicalRoom(physicalRoom.id, slot.id);
    if (action === 'check-in') {
      validateStayGuestsF12(slot);
    }
    roomsState[physicalRoomIdx] = { ...physicalRoom, hkStatus: 'DIRTY' };
    return {
      ...slot,
      status: 'IN_HOUSE',
      checkedInAt: action === 'check-in' ? nowIso : slot.checkedInAt,
      checkedOutAt: null,
    };
  }

  if (slot.status !== 'IN_HOUSE') {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng không có khách đang ở.');
  }

  if (action === 'revert-check-in') {
    const ciDate = slot.checkedInAt ? toHotelDayjs(slot.checkedInAt)?.format('YYYY-MM-DD') : null;
    if (!ciDate || ciDate !== todayIso) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Chỉ hoàn tác nhận phòng trong cùng ngày khách sạn.');
    }
    roomsState[physicalRoomIdx] = { ...physicalRoom, hkStatus: 'DIRTY' };
    return {
      ...slot,
      status: 'CONFIRMED',
      checkedInAt: null,
      checkedOutAt: null,
    };
  }

  const paymentMethod = mockCatalog.paymentMethods.find((pm) => pm.id === res.paymentMethodId);
  if (slot.remainingVnd > 0 && !paymentMethod?.isDebt && !res.companyPaysRoom) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phải thanh toán hết số dư trước khi trả phòng.', {
      reservationRoomId: slot.id,
      remainingVnd: slot.remainingVnd,
    });
  }

  roomsState[physicalRoomIdx] = { ...physicalRoom, hkStatus: 'DIRTY' };
  return {
    ...slot,
    status: 'CHECKED_OUT',
    checkedOutAt: nowIso,
  };
}

export function stayMockRoom(rid: string, action: StayAction): ReservationRoom {
  const { resIdx, roomIdx } = findReservationIndexByRoomId(rid);
  const res = reservationsState[resIdx]!;
  const updatedSlot = applyStayMock(res, res.rooms[roomIdx]!, action);
  const nextRooms = [...res.rooms];
  nextRooms[roomIdx] = updatedSlot;
  reservationsState[resIdx] = { ...res, rooms: nextRooms };
  mutatedReservationIds.add(res.id);
  return { ...updatedSlot };
}

export function bulkStayMock(
  selection: { reservationId?: string; reservationRoomIds?: string[] },
  action: StayAction,
): { items: ReservationRoom[] } {
  const prevReservations = reservationsState.map(cloneReservation);
  const prevRooms = roomsState.map((r) => ({ ...r }));
  const prevMutated = new Set(mutatedReservationIds);

  try {
    const targetRoomIds = selection.reservationId
      ? (() => {
          const res = reservationsState.find((r) => r.id === selection.reservationId);
          if (!res) throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
          return res.rooms.map((rm) => rm.id);
        })()
      : (selection.reservationRoomIds ?? []);

    if (targetRoomIds.length === 0) {
      throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng nào để thao tác.');
    }

    const items: ReservationRoom[] = [];
    for (const rid of targetRoomIds) {
      items.push(stayMockRoom(rid, action));
    }
    return { items };
  } catch (err) {
    // Atomic rollback just like BE-06 transaction
    reservationsState = prevReservations;
    roomsState = prevRooms;
    mutatedReservationIds = prevMutated;
    throw err;
  }
}

export function moveMockRoom(
  rid: string,
  input: { roomId: string; reason: string; allowDifferentClass?: boolean },
): ReservationRoom {
  const { resIdx, roomIdx } = findReservationIndexByRoomId(rid);
  const res = reservationsState[resIdx]!;
  const slot = res.rooms[roomIdx]!;

  if (!['CONFIRMED', 'TENTATIVE', 'IN_HOUSE'].includes(slot.status) || !slot.roomId) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Chỉ chuyển phòng đã gán và chưa trả/hủy.');
  }
  if (slot.roomId === input.roomId) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng đích phải khác phòng hiện tại.');
  }

  const targetRoom = roomsState.find((r) => r.id === input.roomId);
  if (!targetRoom) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng đích.');
  }
  if (UNBOOKABLE_HK_STATUSES.has(targetRoom.hkStatus)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng đích không được kinh doanh.');
  }
  if (targetRoom.roomClassId !== slot.roomClassId && !input.allowDifferentClass) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Cần cho phép chuyển khác hạng và ghi lý do.');
  }

  const occupied = reservationsState.some((r) =>
    r.rooms.some((rm) => rm.id !== rid && rm.roomId === targetRoom.id && rm.status === 'IN_HOUSE'),
  );
  if (occupied) {
    throw new MockHttpError(409, 'CONFLICT', `Phòng ${targetRoom.number} đang có khách ở.`);
  }

  const startMs = Date.parse(slot.arrivalAt);
  const endMs = Date.parse(slot.departureAt);
  const conflict = getAllActiveRoomIntervals(rid).find(
    (interval) =>
      interval.roomId === targetRoom.id &&
      intervalsOverlap(startMs, endMs, interval.arrivalMs, interval.departureMs),
  );
  if (conflict) {
    throw new MockHttpError(
      409,
      'ROOM_OVERLAP',
      `Phòng ${targetRoom.number} bị trùng lịch với đặt phòng ${conflict.code}.`,
    );
  }

  const oldRoomIdx = roomsState.findIndex((r) => r.id === slot.roomId);
  if (oldRoomIdx >= 0) {
    roomsState[oldRoomIdx] = { ...roomsState[oldRoomIdx]!, hkStatus: 'DIRTY' };
  }

  const updatedSlot: ReservationRoom = {
    ...slot,
    roomId: targetRoom.id,
    roomNumber: targetRoom.number,
    roomClassId: targetRoom.roomClassId,
    roomClassCode: targetRoom.roomClassCode,
  };
  const nextRooms = [...res.rooms];
  nextRooms[roomIdx] = updatedSlot;
  reservationsState[resIdx] = { ...res, rooms: nextRooms };
  mutatedReservationIds.add(res.id);
  return { ...updatedSlot };
}
