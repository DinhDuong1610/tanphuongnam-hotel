import {
  AvailabilityResponse,
  CatalogResponse,
  CleanFloorResponse,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  type CurrentUser,
  type CreateDeposit,
  type CreateInvoice,
  type CreatePaymentTransfer,
  type CreatePaymentVoucher,
  type DebtResponse,
  Deposit,
  type DepositSearchQuery,
  DepositSearchResponse,
  Folio,
  Guest,
  HousekeepingBoardQuery,
  HousekeepingBoardResponse,
  type HousekeepingStatus,
  Invoice,
  type InvoiceSearchQuery,
  InvoiceSearchResponse,
  type OneHotelBooking,
  OneHotelSkipReason,
  OneHotelSyncBatchRequest,
  OneHotelSyncBatchResponse,
  OneHotelSyncFinishRequest,
  OneHotelSyncRun,
  OneHotelSyncRunStartRequest,
  OneHotelSyncStatus,
  PaymentTransfer,
  PaymentVoucher,
  type PaymentVoucherSearchQuery,
  PaymentVoucherSearchResponse,
  PortalDeclarationPage,
  type PortalDeclarationQuery,
  PortalDeclarationRow,
  PortalSyncBatchRequest,
  PortalSyncBatchResponse,
  PortalSyncFinishRequest,
  PortalSyncRun,
  PortalSyncRunStartRequest,
  PortalSyncStatus,
  PriceQuoteResponse,
  type RefundDeposit,
  Reservation,
  type ReservationRoom,
  ReservationSearchQuery,
  ReservationSearchResponse,
  Room,
  RoomClass,
  type RoomNight,
  SetHkStatusRequest,
  StayListQuery,
  StayListResponse,
  type StayRow,
  type UpdatePaymentVoucher,
  UpdateRoomClassPriceRequest,
  UpdateRoomVisibilityRequest,
} from '@tpn/contracts';
import { addDaysIso, todayHotelIso, toHotelDayjs } from '@tpn/ui';
import type { z } from 'zod';
import {
  allocateNightAmounts,
  computeRoomNightEffectiveAmounts,
  convertUsdToVndBigInt,
  formatUsdCents,
  moneyInputToVndBigInt,
  usdCentsBigInt,
} from '@/components/finance/finance-helpers';
import { features } from '@/lib/features';
import { buildSeedSegments } from './data/board';
import { MOCK_STAFF_USERS, mockCatalog } from './data/catalog';
import { buildSeedFinanceData } from './data/finance';
import { MOCK_GUESTS } from './data/guests';
import { buildSeedOneHotelSyncData } from './data/onehotel-sync';
import { buildSeedPortalSyncData } from './data/portal-sync';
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
let roomHkMetaState = new Map<string, { hkUpdatedAt: string | null; hkUpdatedBy: string | null }>();
let companiesState: Company[] = cloneInitialCompanies();
let guestsState: Guest[] = cloneInitialGuests();
let reservationsState: Reservation[] = buildSeedReservations(todayHotelIso());
let seedFinanceInitial = buildSeedFinanceData(reservationsState, todayHotelIso());
let depositsState: Deposit[] = seedFinanceInitial.deposits.map((d) => ({ ...d }));
let invoicesState: Invoice[] = seedFinanceInitial.invoices.map((i) => ({
  ...i,
  lines: i.lines.map((l) => ({ ...l })),
  payments: i.payments.map((p) => ({ ...p })),
  deposits: i.deposits.map((d) => ({ ...d })),
  printFlags: { ...i.printFlags },
}));
let transfersState: PaymentTransfer[] = seedFinanceInitial.transfers.map((t) => ({ ...t }));
let vouchersState: PaymentVoucher[] = seedFinanceInitial.vouchers.map((v) => ({ ...v }));
let creditAppliedByInvoiceId = new Map<string, bigint>();
let mutatedReservationIds = new Set<string>();
let seedPortalSyncInitial = buildSeedPortalSyncData(todayHotelIso());
let portalSyncRunsState: PortalSyncRun[] = seedPortalSyncInitial.runs.map((r) => ({ ...r }));
let portalDeclarationsState: PortalDeclarationRow[] = seedPortalSyncInitial.declarations.map(
  (d) => ({ ...d }),
);
let seedOneHotelSyncInitial = buildSeedOneHotelSyncData(todayHotelIso());
let oneHotelSyncRunsState: OneHotelSyncRun[] = seedOneHotelSyncInitial.runs.map((r) => ({ ...r }));
let oneHotelActiveImportedIds = new Set<string>(seedOneHotelSyncInitial.activeImportedIds);
let oneHotelReservationIds = new Map<string, string>();
let oneHotelRunSeenIds = new Map<string, Set<string>>();
let mockEntityCounter = 1;
let nextIndividualCodeSeq = 32200;
let nextGroupCodeSeq = 44;
let nextDepositCodeSeq = 1100;
let nextInvoiceCodeSeq = 22600;
let nextVoucherCodeSeq = 2670;
let nextPortalReservationSeq = 4;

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

export function resetMockState(options?: {
  authenticatedAs?: string | null;
  emptyPortalSync?: boolean;
}): void {
  usersState = buildInitialUsers();
  activeUsername = options?.authenticatedAs ?? null;
  roomClassesState = cloneInitialRoomClasses();
  roomsState = cloneInitialRooms();
  roomHkMetaState = new Map();
  companiesState = cloneInitialCompanies();
  guestsState = cloneInitialGuests();
  const today = todayHotelIso();
  reservationsState = buildSeedReservations(today);
  seedFinanceInitial = buildSeedFinanceData(reservationsState, today);
  depositsState = seedFinanceInitial.deposits.map((d) => ({ ...d }));
  invoicesState = seedFinanceInitial.invoices.map((i) => ({
    ...i,
    lines: i.lines.map((l) => ({ ...l })),
    payments: i.payments.map((p) => ({ ...p })),
    deposits: i.deposits.map((d) => ({ ...d })),
    printFlags: { ...i.printFlags },
  }));
  transfersState = seedFinanceInitial.transfers.map((t) => ({ ...t }));
  vouchersState = seedFinanceInitial.vouchers.map((v) => ({ ...v }));
  creditAppliedByInvoiceId = new Map<string, bigint>();
  mutatedReservationIds = new Set<string>();
  if (options?.emptyPortalSync) {
    portalSyncRunsState = [];
    portalDeclarationsState = [];
    nextPortalReservationSeq = 1;
    oneHotelSyncRunsState = [];
    oneHotelActiveImportedIds = new Set();
    oneHotelReservationIds = new Map();
    oneHotelRunSeenIds = new Map();
  } else {
    seedPortalSyncInitial = buildSeedPortalSyncData(today);
    portalSyncRunsState = seedPortalSyncInitial.runs.map((r) => ({ ...r }));
    portalDeclarationsState = seedPortalSyncInitial.declarations.map((d) => ({ ...d }));
    nextPortalReservationSeq = 4;
    seedOneHotelSyncInitial = buildSeedOneHotelSyncData(today);
    oneHotelSyncRunsState = seedOneHotelSyncInitial.runs.map((r) => ({ ...r }));
    oneHotelActiveImportedIds = new Set(seedOneHotelSyncInitial.activeImportedIds);
    oneHotelReservationIds = new Map();
    oneHotelRunSeenIds = new Map();
  }
  mockEntityCounter = 1;
  nextIndividualCodeSeq = 32200;
  nextGroupCodeSeq = 44;
  nextDepositCodeSeq = 1100;
  nextInvoiceCodeSeq = 22600;
  nextVoucherCodeSeq = 2670;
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

export function updateMockRoomVisibility(
  id: string,
  input: z.infer<typeof UpdateRoomVisibilityRequest>,
): Room {
  const index = roomsState.findIndex((r) => r.id === id);
  if (index < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng.');
  }
  const updated = Room.parse({
    ...roomsState[index]!,
    hidden: input.hidden,
  });
  roomsState[index] = updated;
  return updated;
}

export function getHiddenRoomIds(): Set<string> {
  return new Set(roomsState.filter((r) => r.hidden).map((r) => r.id));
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
    const roomsInClass = roomsState.filter((r) => r.roomClassId === rc.id && !r.hidden);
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
        !r.hidden &&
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
  if (!room.roomId) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phải gán phòng trước khi thao tác lưu trú.');
  }

  const missing: { path: (string | number)[]; message: string }[] = [];
  const repIndex = room.guests.findIndex((g) => g.isRepresentative);
  if (repIndex < 0) {
    missing.push({ path: ['guests'], message: 'Thiếu khách đại diện.' });
  } else if (!room.guests[repIndex]!.guest.fullName?.trim()) {
    missing.push({
      path: ['guests', repIndex, 'guest', 'fullName'],
      message: 'Khách đại diện phải có họ tên.',
    });
  }

  const catalogRoom = roomsState.find((r) => r.id === room.roomId) ?? null;
  if (features.residence && !catalogRoom?.isVirtual) {
    room.guests.forEach((link, index) => {
      const guest = link.guest;
      const baseFields = ['fullName', 'gender', 'dob', 'nationalityIso3', 'idType', 'idNumber'] as const;
      const extraFields =
        guest.nationalityIso3 === 'VNM'
          ? (['addressLine', 'ward', 'province'] as const)
          : (['visaType', 'visaNumber', 'entryDate', 'entryPort', 'entryPurpose'] as const);

      for (const field of [...baseFields, ...extraFields]) {
        if (field === 'fullName' && index === repIndex && !guest.fullName?.trim()) {
          continue;
        }
        const val = guest[field];
        if (val === null || val === undefined || (typeof val === 'string' && !val.trim())) {
          missing.push({
            path: ['guests', index, 'guest', field],
            message: 'Trường thông tin khách bắt buộc.',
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
  }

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

export function listMockStays(
  query: z.infer<typeof StayListQuery>,
): z.infer<typeof StayListResponse> {
  const companyMap = getCompanyNameMap();
  const roomById = new Map(roomsState.map((r) => [r.id, r]));
  const needle = query.q ? normalizeSearchText(query.q) : '';
  const items: StayRow[] = [];

  for (const res of reservationsState) {
    if (query.reservationId && res.id !== query.reservationId) continue;
    const companyName = res.companyId ? (companyMap.get(res.companyId) ?? null) : null;
    const matchedRooms = res.rooms.filter((room) => {
      if (query.roomId && room.roomId !== query.roomId) return false;
      if (query.mode === 'arrivals') {
        if (room.status !== 'TENTATIVE' && room.status !== 'CONFIRMED') return false;
        const arrivalDay =
          toHotelDayjs(room.arrivalAt)?.format('YYYY-MM-DD') ?? room.arrivalAt.slice(0, 10);
        if (arrivalDay !== query.date) return false;
      } else if (query.mode === 'departures') {
        if (room.status !== 'IN_HOUSE') return false;
        const depDay =
          toHotelDayjs(room.departureAt)?.format('YYYY-MM-DD') ?? room.departureAt.slice(0, 10);
        if (depDay !== query.date) return false;
      } else if (room.status !== 'IN_HOUSE') {
        return false;
      }

      if (needle) {
        const guestNames = room.guests.map((g) => g.guest.fullName).join(' ');
        const haystack = normalizeSearchText(
          `${res.code} ${res.groupName ?? ''} ${companyName ?? ''} ${room.roomNumber ?? ''} ${guestNames}`,
        );
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });

    if (matchedRooms.length === 0) continue;
    const folio = computeMockFolio(res.id);
    const folioByRid = new Map(folio.rooms.map((fr) => [fr.reservationRoomId, fr]));

    for (const room of matchedRooms) {
      const physicalRoom = room.roomId ? roomById.get(room.roomId) : undefined;
      const repGuest =
        room.guests.find((g) => g.isRepresentative)?.guest.fullName ??
        room.guests[0]?.guest.fullName ??
        null;
      const fin = folioByRid.get(room.id);
      const totalVnd = fin ? fin.totalVnd - fin.discountVnd : room.totalVnd;
      const depositVnd = fin ? fin.depositVnd : room.depositVnd;
      const paidVnd = fin ? fin.paidVnd : room.paidVnd;
      const remainingVnd = fin ? fin.remainingVnd : room.remainingVnd;

      items.push({
        reservationId: res.id,
        code: res.code,
        kind: res.kind,
        groupName: res.groupName,
        reservationRoomId: room.id,
        status: room.status,
        roomId: room.roomId,
        roomNumber: room.roomNumber,
        roomClassCode: room.roomClassCode,
        hkStatus: physicalRoom?.hkStatus ?? null,
        arrivalAt: room.arrivalAt,
        departureAt: room.departureAt,
        nights: room.nights,
        guestName: repGuest,
        companyName,
        currency: res.currency,
        totalVnd,
        depositVnd,
        paidVnd,
        remainingVnd,
        note: res.note,
      });
    }
  }

  items.sort((a, b) => {
    const tDiff = Date.parse(a.arrivalAt) - Date.parse(b.arrivalAt);
    if (tDiff !== 0) return tDiff;
    return a.reservationRoomId.localeCompare(b.reservationRoomId);
  });

  return StayListResponse.parse({ items });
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
    .filter((r) => !r.hidden && !UNBOOKABLE_HK_STATUSES.has(r.hkStatus))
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
  const nextArrivalMs = Date.parse(nextArrivalAt);
  const nextDepartureMs = Date.parse(nextDepartureAt);
  if (!Number.isFinite(nextArrivalMs) || !Number.isFinite(nextDepartureMs) || nextDepartureMs <= nextArrivalMs) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      'Ngày giờ trả phòng phải sau ngày giờ nhận phòng.',
    );
  }

  if (slot.roomId && slot.status !== 'IN_HOUSE') {
    const assignedRoom = roomsState.find((r) => r.id === slot.roomId);
    if (
      !assignedRoom ||
      assignedRoom.roomClassId !== nextClassId ||
      UNBOOKABLE_HK_STATUSES.has(assignedRoom.hkStatus)
    ) {
      throw new MockHttpError(
        422,
        'BUSINESS_RULE',
        'Phòng không cùng hạng hoặc không được kinh doanh.',
      );
    }
    const datesChangedForOverlap =
      nextArrivalMs !== Date.parse(slot.arrivalAt) ||
      nextDepartureMs !== Date.parse(slot.departureAt);
    if (datesChangedForOverlap) {
      const conflict = getAllActiveRoomIntervals(slot.id).find(
        (interval) =>
          interval.roomId === slot.roomId &&
          intervalsOverlap(nextArrivalMs, nextDepartureMs, interval.arrivalMs, interval.departureMs),
      );
      if (conflict) {
        throw new MockHttpError(
          409,
          'ROOM_OVERLAP',
          `Phòng ${slot.roomNumber ?? assignedRoom.number} bị trùng lịch với đặt phòng ${conflict.code}.`,
        );
      }
    }
  }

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
    (patch.roomClassId !== undefined && patch.roomClassId !== slot.roomClassId) ||
    (patch.priceTypeId !== undefined && patch.priceTypeId !== slot.priceTypeId) ||
    (patch.fixedPrice !== undefined && patch.fixedPrice !== slot.fixedPrice) ||
    patch.priceVnd != null ||
    patch.priceUsd != null;
  const datesChanged =
    nextArrivalMs !== Date.parse(slot.arrivalAt) ||
    nextDepartureMs !== Date.parse(slot.departureAt);

  if (
    datesChanged ||
    repricing ||
    patch.priceFromDate !== undefined ||
    patch.discountPercent !== undefined ||
    patch.discountAmountVnd !== undefined
  ) {
    const hasPaidInvoice = invoicesState.some(
      (inv) =>
        inv.status === 'PAID' &&
        inv.lines.some((line) => {
          if (line.reservationRoomId !== slot.id) return false;
          if (!patch.priceFromDate || !line.roomNightId) return true;
          const nightDate = slot.roomNights.find((n) => n.id === line.roomNightId)?.stayDate;
          return !nightDate || nightDate >= patch.priceFromDate;
        }),
    );
    if (hasPaidInvoice) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng đã lập hóa đơn không thể đổi giá/ngày.');
    }
  }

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
  syncReservationBalances(res.id);
  const synced = reservationsState[resIdx]!.rooms[roomIdx]!;
  return { ...synced };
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
  syncReservationBalances(res.id);
  const synced = reservationsState[resIdx]!.rooms[roomIdx]!;
  return { ...synced };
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
  syncReservationBalances(res.id);
  const synced = reservationsState[resIdx]!.rooms[roomIdx]!;
  return { ...synced };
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
  syncReservationBalances(res.id);
  const synced = reservationsState[resIdx]!.rooms[roomIdx]!;
  return { ...synced };
}

/* ---------- Finance state & helpers (FE-07 / BE-07 parity) ---------- */

function mockActor(actor?: { id: string; fullName: string } | null) {
  if (actor) return actor;
  const active = getActiveMockUser();
  if (active) return { id: active.id, fullName: active.fullName };
  const minh = MOCK_STAFF_USERS.find((u) => u.username === 'minh') ?? MOCK_STAFF_USERS[0]!;
  return { id: minh.id, fullName: minh.fullName };
}

function nowMockIso(): string {
  return `${todayHotelIso()}T12:00:00+07:00`;
}

function availableDepositVndBigInt(d: Deposit): bigint {
  if (d.status === 'CANCELLED') return BigInt(0);
  const netVnd =
    d.currencyCode === 'USD'
      ? convertUsdToVndBigInt(
          formatUsdCents(usdCentsBigInt(d.amountUsd) - usdCentsBigInt(d.refundAmountUsd)),
          d.exchangeRate,
        )
      : BigInt(d.amount - d.refundAmount);

  let applied = BigInt(0);
  for (const inv of invoicesState) {
    if (inv.status !== 'PAID') continue;
    for (const item of inv.deposits) {
      if (item.depositId === d.id) {
        applied += BigInt(item.appliedVnd);
      }
    }
  }
  return netVnd - applied;
}

function hydrateDeposit(d: Deposit): Deposit {
  return Deposit.parse({
    ...d,
    amountVnd: Number(
      moneyInputToVndBigInt({
        currencyCode: d.currencyCode,
        amount: d.amount,
        amountUsd: d.amountUsd,
        exchangeRate: d.exchangeRate,
      }),
    ),
    availableVnd: Number(availableDepositVndBigInt(d)),
  });
}

function validateMockDateRange(from?: string, to?: string): void {
  if (from && to && from > to) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Khoảng ngày không hợp lệ.');
  }
}

/**
 * Signed difference between what a PAID invoice settled (`payments + appliedDeposits`)
 * and its gross lines: positive when overpaid (credit created), negative when prior credit
 * or transfer offset consumed less cash than lines.
 */
function getInvoiceExtraPaidBigInt(inv: Invoice): bigint {
  const lineTotal = inv.lines.reduce((acc, l) => acc + BigInt(l.amountVnd), BigInt(0));
  const applied = inv.deposits.reduce((acc, d) => acc + BigInt(d.appliedVnd), BigInt(0));
  const payments = inv.payments.reduce((acc, p) => acc + BigInt(p.amountVnd), BigInt(0));
  const creditApplied = creditAppliedByInvoiceId.get(inv.id) ?? BigInt(0);
  if (inv.payments.length === 0 && inv.deposits.length === 0 && creditApplied === BigInt(0)) {
    return BigInt(0);
  }
  return payments + applied - lineTotal;
}

/** Computes available reservation credit from prior overpaid invoices (DECISIONS #45). */
function computeAvailableCreditBigInt(paidInvoicesForRes: readonly Invoice[]): bigint {
  const netBalance = paidInvoicesForRes.reduce(
    (acc, inv) => acc + getInvoiceExtraPaidBigInt(inv),
    BigInt(0),
  );
  return netBalance > BigInt(0) ? netBalance : BigInt(0);
}

export function computeMockFolio(reservationId: string, roomFilter?: string): Folio {
  const res = reservationsState.find((r) => r.id === reservationId);
  if (!res) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
  }
  if (roomFilter && !res.rooms.some((r) => r.id === roomFilter)) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng trong đặt phòng.');
  }

  const paidInvoices = invoicesState.filter(
    (inv) => inv.reservationId === reservationId && inv.status === 'PAID',
  );
  const relTransfers = transfersState.filter(
    (t) =>
      t.toReservationId === reservationId ||
      res.rooms.some((rm) => rm.id === t.fromReservationRoomId),
  );
  const activeTransfers = relTransfers.filter((t) => t.status === 'ACTIVE');
  const resDeposits = depositsState
    .filter((d) => d.reservationId === reservationId)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(hydrateDeposit);

  const lines: Folio['lines'] = [];
  const rooms: Folio['rooms'] = res.rooms.map((r) => {
    const isCancelledOrNoShow = r.status === 'CANCELLED' || r.status === 'NO_SHOW';
    const priceType = mockCatalog.priceTypes.find((pt) => pt.id === r.priceTypeId);
    const allocated = isCancelledOrNoShow
      ? []
      : allocateNightAmounts(
          r.roomNights,
          r.discountPercent,
          r.discountAmountVnd,
          Boolean(priceType?.isFoc),
        );
    const nightDateById = new Map(r.roomNights.map((n) => [n.id, n.stayDate]));

    for (const n of allocated) {
      const invoiced = paidInvoices.some((inv) =>
        inv.lines.some(
          (l) =>
            !l.paymentTransferId &&
            l.reservationRoomId === r.id &&
            (!l.roomNightId || l.roomNightId === n.id),
        ),
      );
      lines.push({
        reservationRoomId: r.id,
        roomNightId: n.id,
        stayDate: nightDateById.get(n.id) ?? todayHotelIso(),
        priceVnd: n.priceVnd,
        discountVnd: n.discountVnd,
        amountVnd: n.amountVnd,
        invoiced,
      });
    }

    let paid = BigInt(0);
    for (const inv of paidInvoices) {
      for (const l of inv.lines) {
        if (!l.paymentTransferId && l.reservationRoomId === r.id) {
          paid += BigInt(l.amountVnd);
        }
      }
    }

    const out = activeTransfers
      .filter((t) => t.fromReservationRoomId === r.id)
      .reduce((acc, t) => acc + BigInt(t.amountVnd), BigInt(0));

    const totalVnd = allocated.reduce((acc, n) => acc + n.priceVnd, 0);
    const discountVnd = allocated.reduce((acc, n) => acc + n.discountVnd, 0);

    return {
      reservationRoomId: r.id,
      roomNumber: r.roomNumber,
      totalVnd,
      discountVnd,
      depositVnd: 0,
      paidVnd: Number(paid),
      transfersInVnd: 0,
      transfersOutVnd: Number(out),
      remainingVnd: 0,
    };
  });

  const activeRooms = rooms.filter((r) => {
    const slot = res.rooms.find((a) => a.id === r.reservationRoomId)!;
    return slot.status !== 'CANCELLED' && slot.status !== 'NO_SHOW';
  });
  const anchor = activeRooms[0] ?? rooms[0];

  if (anchor) {
    anchor.transfersInVnd = Number(
      activeTransfers
        .filter((t) => t.toReservationId === reservationId)
        .reduce((acc, t) => acc + BigInt(t.amountVnd), BigInt(0)),
    );

    let anchorExtraPaid = BigInt(0);
    for (const inv of paidInvoices) {
      const transferred = inv.lines
        .filter((l) => Boolean(l.paymentTransferId))
        .reduce((acc, l) => acc + BigInt(l.amountVnd), BigInt(0));
      anchorExtraPaid += transferred + getInvoiceExtraPaidBigInt(inv);
    }
    anchor.paidVnd += Number(anchorExtraPaid);
  }

  for (const d of resDeposits.filter((dep) => dep.reservationRoomId)) {
    const owner = rooms.find((r) => r.reservationRoomId === d.reservationRoomId);
    if (owner) owner.depositVnd += d.availableVnd;
  }

  let groupCredit = resDeposits
    .filter((dep) => !dep.reservationRoomId)
    .reduce((acc, dep) => acc + BigInt(dep.availableVnd), BigInt(0));

  for (const r of activeRooms) {
    const outstanding = BigInt(
      r.totalVnd -
        r.discountVnd -
        r.paidVnd -
        r.depositVnd +
        r.transfersInVnd -
        r.transfersOutVnd,
    );
    const assigned =
      outstanding <= BigInt(0)
        ? BigInt(0)
        : outstanding < groupCredit
          ? outstanding
          : groupCredit;
    r.depositVnd += Number(assigned);
    groupCredit -= assigned;
  }
  if (anchor) {
    anchor.depositVnd += Number(groupCredit);
  }

  for (const r of rooms) {
    r.remainingVnd =
      r.totalVnd -
      r.discountVnd -
      r.depositVnd -
      r.paidVnd +
      r.transfersInVnd -
      r.transfersOutVnd;
  }

  const selected = roomFilter
    ? rooms.filter((r) => r.reservationRoomId === roomFilter)
    : rooms;
  const totals = {
    totalVnd: 0,
    discountVnd: 0,
    depositVnd: 0,
    paidVnd: 0,
    transfersInVnd: 0,
    transfersOutVnd: 0,
    remainingVnd: 0,
  };
  for (const r of selected) {
    totals.totalVnd += r.totalVnd;
    totals.discountVnd += r.discountVnd;
    totals.depositVnd += r.depositVnd;
    totals.paidVnd += r.paidVnd;
    totals.transfersInVnd += r.transfersInVnd;
    totals.transfersOutVnd += r.transfersOutVnd;
    totals.remainingVnd += r.remainingVnd;
  }

  return Folio.parse({
    reservationId,
    ...totals,
    rooms: selected,
    lines: lines.filter((l) => !roomFilter || l.reservationRoomId === roomFilter),
    deposits: resDeposits.filter(
      (d) => !roomFilter || d.reservationRoomId === roomFilter || !d.reservationRoomId,
    ),
    transfers: relTransfers.filter(
      (t) =>
        !roomFilter ||
        t.fromReservationRoomId === roomFilter ||
        t.toReservationId === reservationId,
    ),
  });
}

function syncReservationBalances(reservationId: string): void {
  const resIdx = reservationsState.findIndex((r) => r.id === reservationId);
  if (resIdx < 0) return;
  const folio = computeMockFolio(reservationId);
  const folioByRid = new Map(folio.rooms.map((fr) => [fr.reservationRoomId, fr]));
  const res = reservationsState[resIdx]!;
  reservationsState[resIdx] = {
    ...res,
    rooms: res.rooms.map((rm) => {
      const fr = folioByRid.get(rm.id);
      if (!fr) return rm;
      return {
        ...rm,
        totalVnd: fr.totalVnd - fr.discountVnd,
        depositVnd: fr.depositVnd,
        paidVnd: fr.paidVnd,
        remainingVnd: fr.remainingVnd,
      };
    }),
  };
  mutatedReservationIds.add(reservationId);
}

export function searchMockDeposits(
  query: z.infer<typeof DepositSearchQuery>,
): z.infer<typeof DepositSearchResponse> {
  validateMockDateRange(query.createdFrom, query.createdTo);
  validateMockDateRange(query.receivedFrom, query.receivedTo);

  const resById = new Map(reservationsState.map((r) => [r.id, r]));
  const filtered = depositsState
    .map(hydrateDeposit)
    .filter((d) => {
      const res = resById.get(d.reservationId);
      if (query.code && !normalizeSearchText(d.code).includes(normalizeSearchText(query.code))) {
        return false;
      }
      if (query.reservationId && d.reservationId !== query.reservationId) {
        return false;
      }
      if (
        query.reservationCode &&
        !normalizeSearchText(res?.code ?? '').includes(normalizeSearchText(query.reservationCode))
      ) {
        return false;
      }
      if (query.invoiceCode) {
        const needle = normalizeSearchText(query.invoiceCode);
        const matchesInv = invoicesState.some(
          (inv) =>
            normalizeSearchText(inv.code).includes(needle) &&
            inv.deposits.some((id) => id.depositId === d.id),
        );
        if (!matchesInv) return false;
      }
      if (query.status && d.status !== query.status) {
        return false;
      } else if (!query.status && query.cancelled !== undefined) {
        if (query.cancelled && d.status !== 'CANCELLED') return false;
        if (!query.cancelled && d.status === 'CANCELLED') return false;
      }
      if (!dateInFilterRange(d.createdAt, query.createdFrom, query.createdTo)) return false;
      if (!dateInFilterRange(d.receivedAt, query.receivedFrom, query.receivedTo)) return false;
      return true;
    })
    .sort((a, b) => {
      const tDiff = Date.parse(b.receivedAt) - Date.parse(a.receivedAt);
      return tDiff !== 0 ? tDiff : a.id.localeCompare(b.id);
    });

  const total = filtered.length;
  const start = (query.page - 1) * query.pageSize;
  const items = filtered.slice(start, start + query.pageSize);
  return DepositSearchResponse.parse({
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
  });
}

export function createMockDeposit(input: z.infer<typeof CreateDeposit>): Deposit {
  const res = reservationsState.find((r) => r.id === input.reservationId);
  if (!res) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
  }
  if (!mockCatalog.paymentMethods.some((m) => m.id === input.paymentMethodId)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phương thức thanh toán không tồn tại.');
  }
  if (input.reservationRoomId) {
    const validRoom = res.rooms.find(
      (rm) =>
        rm.id === input.reservationRoomId &&
        rm.status !== 'CANCELLED' &&
        rm.status !== 'NO_SHOW',
    );
    if (!validRoom) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng không thuộc đặt phòng hoặc đã hủy.');
    }
  }

  const actor = mockActor();
  const code = `C${String(nextDepositCodeSeq).padStart(6, '0')}`;
  nextDepositCodeSeq += 1;
  const now = nowMockIso();
  const receivedAt = input.receivedAt ?? now;
  const amountVnd = Number(
    moneyInputToVndBigInt({
      currencyCode: input.currencyCode,
      amount: input.amount,
      amountUsd: input.amountUsd,
      exchangeRate: input.exchangeRate,
    }),
  );

  const created = Deposit.parse({
    id: nextMockUuid(0x0611),
    code,
    reservationId: input.reservationId,
    reservationRoomId: input.reservationRoomId ?? null,
    amount: input.amount,
    amountVnd,
    amountUsd: input.amountUsd,
    currencyCode: input.currencyCode,
    exchangeRate: input.exchangeRate,
    paymentMethodId: input.paymentMethodId,
    receivedAt,
    cashierId: actor.id,
    cashierName: actor.fullName,
    note: input.note ?? null,
    status: 'ACTIVE',
    refundAmount: 0,
    refundAmountUsd: '0.00',
    refundedAt: null,
    refundedBy: null,
    refundedByName: null,
    availableVnd: amountVnd,
    createdAt: now,
    createdBy: actor.id,
    createdByName: actor.fullName,
    cancelReason: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelledByName: null,
  });

  depositsState = [created, ...depositsState];
  syncReservationBalances(input.reservationId);
  return hydrateDeposit(created);
}

export function refundMockDeposit(id: string, input: z.infer<typeof RefundDeposit>): Deposit {
  const idx = depositsState.findIndex((d) => d.id === id);
  if (idx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu cọc.');
  }
  const row = depositsState[idx]!;
  const refundAmt =
    row.currencyCode === 'USD' ? usdCentsBigInt(input.amountUsd) : BigInt(input.amount);
  const wrongCurrencyField =
    row.currencyCode === 'USD'
      ? input.amount !== 0
      : usdCentsBigInt(input.amountUsd) !== BigInt(0);

  if (refundAmt <= BigInt(0) || wrongCurrencyField) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Số tiền hoàn không hợp lệ.');
  }

  const nextRefundAmount =
    row.currencyCode === 'VND' ? row.refundAmount + Number(refundAmt) : row.refundAmount;
  const nextRefundUsd =
    row.currencyCode === 'USD'
      ? formatUsdCents(usdCentsBigInt(row.refundAmountUsd) + refundAmt)
      : row.refundAmountUsd;

  const updatedDraft: Deposit = {
    ...row,
    refundAmount: nextRefundAmount,
    refundAmountUsd: nextRefundUsd,
  };
  const nativeRemaining =
    row.currencyCode === 'USD'
      ? usdCentsBigInt(row.amountUsd) - usdCentsBigInt(nextRefundUsd)
      : BigInt(row.amount - nextRefundAmount);
  const availAfter = availableDepositVndBigInt(updatedDraft);

  if (row.status === 'CANCELLED' || nativeRemaining < BigInt(0) || availAfter < BigInt(0)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Không đủ cọc để hoàn.');
  }

  const actor = mockActor();
  const nextStatus: Deposit['status'] =
    nativeRemaining === BigInt(0)
      ? 'REFUNDED'
      : availAfter === BigInt(0)
        ? 'APPLIED'
        : 'ACTIVE';

  const saved = hydrateDeposit({
    ...updatedDraft,
    refundedAt: input.refundedAt ?? nowMockIso(),
    refundedBy: actor.id,
    refundedByName: actor.fullName,
    status: nextStatus,
  });
  depositsState[idx] = saved;
  syncReservationBalances(row.reservationId);
  return saved;
}

export function cancelMockDeposit(id: string, reason: string): Deposit {
  const idx = depositsState.findIndex((d) => d.id === id);
  if (idx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu cọc.');
  }
  const row = depositsState[idx]!;
  if (row.status === 'CANCELLED') {
    throw new MockHttpError(409, 'CONFLICT', 'Phiếu cọc đã bị hủy trước đó.');
  }
  const usedInPaid = invoicesState.some(
    (inv) => inv.status === 'PAID' && inv.deposits.some((d) => d.depositId === id),
  );
  if (usedInPaid) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Hủy hóa đơn sử dụng cọc trước.');
  }

  const actor = mockActor();
  const saved = hydrateDeposit({
    ...row,
    status: 'CANCELLED',
    cancelReason: reason,
    cancelledAt: nowMockIso(),
    cancelledBy: actor.id,
    cancelledByName: actor.fullName,
    availableVnd: 0,
  });
  depositsState[idx] = saved;
  syncReservationBalances(row.reservationId);
  return saved;
}

export function createMockInvoice(input: z.infer<typeof CreateInvoice>): Invoice {
  const res = reservationsState.find((r) => r.id === input.reservationId);
  if (!res) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng.');
  }
  if (input.companyId && !companiesState.some((c) => c.id === input.companyId)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Công ty không tồn tại.');
  }

  const folio = computeMockFolio(input.reservationId);
  const selectedNightIds = new Set<string>();

  for (const selection of input.lines) {
    const room = folio.rooms.find((r) => r.reservationRoomId === selection.reservationRoomId);
    if (!room) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng không thuộc đặt phòng.');
    }
    const nights = folio.lines.filter((l) => l.reservationRoomId === selection.reservationRoomId);
    if (!selection.roomNightIds && nights.length > 0 && nights.every((n) => n.invoiced)) {
      throw new MockHttpError(409, 'CONFLICT', 'Phòng này đã xuất hóa đơn toàn bộ.');
    }
    const targetIds =
      selection.roomNightIds ?? nights.filter((n) => !n.invoiced).map((n) => n.roomNightId);
    for (const nid of targetIds) {
      if (selectedNightIds.has(nid)) {
        throw new MockHttpError(422, 'BUSINESS_RULE', 'Đêm bị chọn hai lần.');
      }
      const night = nights.find((n) => n.roomNightId === nid);
      if (!night) {
        throw new MockHttpError(422, 'BUSINESS_RULE', 'Đêm không thuộc phòng.');
      }
      if (night.invoiced) {
        throw new MockHttpError(409, 'CONFLICT', 'Đêm đã được xuất hóa đơn.');
      }
      selectedNightIds.add(nid);
    }
  }

  if (input.wholeGroup) {
    for (const l of folio.lines.filter((l) => !l.invoiced)) {
      selectedNightIds.add(l.roomNightId);
    }
  }

  const selectedLines = folio.lines.filter((l) => selectedNightIds.has(l.roomNightId));
  const invalidRoom = selectedLines.some((l) => {
    const slot = res.rooms.find((r) => r.id === l.reservationRoomId);
    return !slot || slot.status === 'CANCELLED' || slot.status === 'NO_SHOW';
  });
  if (invalidRoom) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Không lập hóa đơn phòng đã hủy.');
  }

  const paidInvoicesForRes = invoicesState.filter(
    (inv) => inv.reservationId === input.reservationId && inv.status === 'PAID',
  );
  const invoiceLines: Invoice['lines'] = [];

  for (const room of folio.rooms) {
    const roomLines = folio.lines.filter((l) => l.reservationRoomId === room.reservationRoomId);
    const effectiveMap = computeRoomNightEffectiveAmounts(room, roomLines, paidInvoicesForRes);
    for (const n of roomLines) {
      if (!n.invoiced && selectedNightIds.has(n.roomNightId)) {
        const eff = effectiveMap.get(n.roomNightId);
        invoiceLines.push({
          id: nextMockUuid(0x0625),
          reservationRoomId: n.reservationRoomId,
          roomNightId: n.roomNightId,
          paymentTransferId: null,
          description: `Room night ${n.stayDate}`,
          amountVnd: eff?.effectiveAmountVnd ?? n.amountVnd,
        });
      }
    }
  }

  const transferIds = new Set(input.transferIds);
  if (transferIds.size !== input.transferIds.length) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Khoản chuyển bị lặp.');
  }
  if (input.wholeGroup) {
    for (const t of folio.transfers.filter(
      (t) => t.toReservationId === input.reservationId && t.status === 'ACTIVE',
    )) {
      const alreadyPaid = paidInvoicesForRes.some((inv) =>
        inv.lines.some((l) => l.paymentTransferId === t.id),
      );
      if (!alreadyPaid) transferIds.add(t.id);
    }
  }

  for (const tid of transferIds) {
    const t = folio.transfers.find(
      (x) =>
        x.id === tid &&
        x.toReservationId === input.reservationId &&
        x.status === 'ACTIVE',
    );
    if (!t) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Khoản chuyển không hợp lệ.');
    }
    const alreadyPaid = paidInvoicesForRes.some((inv) =>
      inv.lines.some((l) => l.paymentTransferId === tid),
    );
    if (alreadyPaid) {
      throw new MockHttpError(409, 'CONFLICT', 'Khoản chuyển đã được thanh toán.');
    }
    invoiceLines.push({
      id: nextMockUuid(0x0626),
      reservationRoomId: t.fromReservationRoomId,
      roomNightId: null,
      paymentTransferId: tid,
      description: 'Transferred payable',
      amountVnd: t.amountVnd,
    });
  }

  if (invoiceLines.length === 0) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Không có đêm hoặc khoản chuyển cần thanh toán.');
  }

  const seenDepositIds = new Set<string>();
  for (const depReq of input.deposits) {
    if (seenDepositIds.has(depReq.depositId)) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Cọc bị lặp.');
    }
    seenDepositIds.add(depReq.depositId);
    const credit = depositsState.find((d) => d.id === depReq.depositId);
    if (
      !credit ||
      credit.reservationId !== input.reservationId ||
      credit.status === 'CANCELLED' ||
      availableDepositVndBigInt(credit) < BigInt(depReq.appliedVnd)
    ) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Cọc không đủ hoặc không thuộc đặt phòng.');
    }
    if (
      credit.reservationRoomId &&
      !selectedLines.some((l) => l.reservationRoomId === credit.reservationRoomId)
    ) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Cọc phòng chỉ áp dụng cho phòng đó.');
    }
  }

  const lineSum = invoiceLines.reduce((acc, l) => acc + BigInt(l.amountVnd), BigInt(0));
  const appliedSum = input.deposits.reduce((acc, d) => acc + BigInt(d.appliedVnd), BigInt(0));
  const computedTotal = lineSum - appliedSum;
  if (computedTotal < BigInt(0) || computedTotal !== BigInt(input.totalVnd)) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      'Tổng hóa đơn phải bằng tiền dòng trừ cọc, sai lệch 0 đồng.',
    );
  }

  const payments: Invoice['payments'] = input.payments.map((p) => {
    if (!mockCatalog.paymentMethods.some((m) => m.id === p.paymentMethodId)) {
      throw new MockHttpError(422, 'BUSINESS_RULE', 'Phương thức thanh toán không tồn tại.');
    }
    const amtVnd = Number(
      moneyInputToVndBigInt({
        currencyCode: p.currencyCode,
        amount: p.amount,
        amountUsd: p.amountUsd,
        exchangeRate: p.exchangeRate,
      }),
    );
    return {
      id: nextMockUuid(0x0627),
      amount: p.amount,
      amountUsd: p.amountUsd,
      exchangeRate: p.exchangeRate,
      amountVnd: amtVnd,
      currencyCode: p.currencyCode,
      paymentMethodId: p.paymentMethodId,
    };
  });

  const paidSum = payments.reduce((acc, p) => acc + BigInt(p.amountVnd), BigInt(0));
  const availableCredit = computeAvailableCreditBigInt(paidInvoicesForRes);
  if (paidSum + availableCredit < computedTotal) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Thanh toán chưa đủ tổng hóa đơn.');
  }
  const creditNeeded = computedTotal > paidSum ? computedTotal - paidSum : BigInt(0);
  const creditApplied = creditNeeded < availableCredit ? creditNeeded : availableCredit;
  if (
    lineSum > BigInt(0) &&
    payments.length === 0 &&
    appliedSum === BigInt(0) &&
    creditApplied === BigInt(0)
  ) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      'Vui lòng nhập số tiền thanh toán hoặc áp dụng tiền cọc.',
    );
  }

  const actor = mockActor();
  const code = `P${String(nextInvoiceCodeSeq).padStart(6, '0')}`;
  nextInvoiceCodeSeq += 1;
  const now = nowMockIso();

  const created = Invoice.parse({
    id: nextMockUuid(0x0624),
    code,
    reservationId: input.reservationId,
    receiptType: input.receiptType,
    customerName: input.customerName ?? null,
    companyId: input.companyId ?? res.companyId,
    taxCode: input.taxCode ?? null,
    address: input.address ?? null,
    status: 'PAID',
    paidAt: now,
    cashierId: actor.id,
    cashierName: actor.fullName,
    printFlags: input.printFlags,
    lines: invoiceLines,
    payments,
    deposits: input.deposits,
    totalVnd: Number(computedTotal),
    paidVnd: Number(paidSum),
    remainingVnd: Number(computedTotal - paidSum - creditApplied),
    createdAt: now,
    createdBy: actor.id,
    createdByName: actor.fullName,
    cancelReason: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelledByName: null,
  });

  if (creditApplied > BigInt(0)) {
    creditAppliedByInvoiceId.set(created.id, creditApplied);
  }
  invoicesState = [created, ...invoicesState];

  for (const depId of seenDepositIds) {
    const depIdx = depositsState.findIndex((d) => d.id === depId);
    if (depIdx >= 0) {
      const cur = depositsState[depIdx]!;
      const avail = availableDepositVndBigInt(cur);
      depositsState[depIdx] = hydrateDeposit({
        ...cur,
        status: avail === BigInt(0) ? 'APPLIED' : 'ACTIVE',
      });
    }
  }

  syncReservationBalances(input.reservationId);
  return created;
}

export function cancelMockInvoice(id: string, reason: string): Invoice {
  const idx = invoicesState.findIndex((inv) => inv.id === id);
  if (idx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy hóa đơn.');
  }
  const row = invoicesState[idx]!;
  if (row.status !== 'PAID') {
    throw new MockHttpError(409, 'CONFLICT', 'Hóa đơn đã bị hủy trước đó.');
  }
  const actor = mockActor();
  const updated = Invoice.parse({
    ...row,
    status: 'CANCELLED',
    cancelReason: reason,
    cancelledAt: nowMockIso(),
    cancelledBy: actor.id,
    cancelledByName: actor.fullName,
  });
  invoicesState[idx] = updated;
  creditAppliedByInvoiceId.delete(updated.id);

  for (const depApp of row.deposits) {
    const depIdx = depositsState.findIndex((d) => d.id === depApp.depositId);
    if (depIdx >= 0) {
      const cur = depositsState[depIdx]!;
      const avail = availableDepositVndBigInt(cur);
      depositsState[depIdx] = hydrateDeposit({
        ...cur,
        status: avail > BigInt(0) ? 'ACTIVE' : 'REFUNDED',
      });
    }
  }

  syncReservationBalances(row.reservationId);
  return updated;
}

export function getMockInvoice(id: string): Invoice {
  const found = invoicesState.find((inv) => inv.id === id);
  if (!found) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy hóa đơn.');
  }
  return Invoice.parse(found);
}

export function getMockDeposit(id: string): Deposit {
  const found = depositsState.find((d) => d.id === id);
  if (!found) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu đặt cọc.');
  }
  return Deposit.parse(found);
}

export function getMockReservationRoomPair(rid: string): {
  reservation: Reservation;
  room: ReservationRoom;
} {
  const { resIdx, roomIdx } = findReservationIndexByRoomId(rid);
  const res = reservationsState[resIdx]!;
  const room = res.rooms[roomIdx]!;
  return {
    reservation: cloneReservation(res),
    room: { ...room },
  };
}

export function searchMockInvoices(
  query: z.infer<typeof InvoiceSearchQuery>,
): z.infer<typeof InvoiceSearchResponse> {
  validateMockDateRange(query.createdFrom, query.createdTo);
  validateMockDateRange(query.paidFrom, query.paidTo);
  validateMockDateRange(query.arrivalFrom, query.arrivalTo);
  validateMockDateRange(query.departureFrom, query.departureTo);

  const resById = new Map(reservationsState.map((r) => [r.id, r]));
  const filtered = invoicesState.filter((inv) => {
    const res = resById.get(inv.reservationId);
    if (query.code && !normalizeSearchText(inv.code).includes(normalizeSearchText(query.code))) {
      return false;
    }
    if (query.reservationId && inv.reservationId !== query.reservationId) {
      return false;
    }
    if (
      query.reservationCode &&
      !normalizeSearchText(res?.code ?? '').includes(normalizeSearchText(query.reservationCode))
    ) {
      return false;
    }
    if (
      query.groupName &&
      !normalizeSearchText(res?.groupName ?? '').includes(normalizeSearchText(query.groupName))
    ) {
      return false;
    }
    if (query.companyId && inv.companyId !== query.companyId) return false;
    if (query.status && inv.status !== query.status) return false;
    if (query.createdBy && inv.createdBy !== query.createdBy) return false;
    if (!dateInFilterRange(inv.createdAt, query.createdFrom, query.createdTo)) return false;
    if (!dateInFilterRange(inv.paidAt, query.paidFrom, query.paidTo)) return false;
    if (
      query.paymentMethodId &&
      !inv.payments.some((p) => p.paymentMethodId === query.paymentMethodId)
    ) {
      return false;
    }

    const lineRoomIds = new Set(inv.lines.map((l) => l.reservationRoomId));
    const matchedRooms = (res?.rooms ?? []).filter((rm) => lineRoomIds.has(rm.id));
    if (query.roomId && !matchedRooms.some((rm) => rm.roomId === query.roomId)) {
      return false;
    }
    if (query.arrivalFrom || query.arrivalTo) {
      if (
        !matchedRooms.some((rm) => dateInFilterRange(rm.arrivalAt, query.arrivalFrom, query.arrivalTo))
      ) {
        return false;
      }
    }
    if (query.departureFrom || query.departureTo) {
      if (
        !matchedRooms.some((rm) =>
          dateInFilterRange(rm.departureAt, query.departureFrom, query.departureTo),
        )
      ) {
        return false;
      }
    }
    if (query.guestName) {
      const needle = normalizeSearchText(query.guestName);
      const matchesGuest =
        matchedRooms.some((rm) =>
          rm.guests.some((g) => normalizeSearchText(g.guest.fullName).includes(needle)),
        ) || normalizeSearchText(inv.customerName ?? '').includes(needle);
      if (!matchesGuest) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    const tDiff = Date.parse(b.paidAt) - Date.parse(a.paidAt);
    return tDiff !== 0 ? tDiff : a.id.localeCompare(b.id);
  });

  const total = filtered.length;
  const start = (query.page - 1) * query.pageSize;
  const items = filtered.slice(start, start + query.pageSize);
  return InvoiceSearchResponse.parse({
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
  });
}

export function createMockPaymentTransfer(
  input: z.infer<typeof CreatePaymentTransfer>,
): PaymentTransfer {
  const { resIdx, roomIdx } = findReservationIndexByRoomId(input.fromReservationRoomId);
  const sourceRes = reservationsState[resIdx]!;
  const sourceRoom = sourceRes.rooms[roomIdx]!;

  if (sourceRes.id === input.toReservationId) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Chọn đặt phòng nhận khác.');
  }
  const targetRes = reservationsState.find((r) => r.id === input.toReservationId);
  if (!targetRes) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy đặt phòng nhận.');
  }
  if (!targetRes.rooms.some((rm) => rm.status !== 'CANCELLED' && rm.status !== 'NO_SHOW')) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Đặt phòng nhận không còn phòng hợp lệ.');
  }
  if (sourceRoom.status === 'CANCELLED' || sourceRoom.status === 'NO_SHOW') {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phòng nguồn không hợp lệ.');
  }

  const folio = computeMockFolio(sourceRes.id, sourceRoom.id);
  const folioRoom = folio.rooms[0]!;
  const paidInvoices = invoicesState.filter(
    (inv) => inv.reservationId === sourceRes.id && inv.status === 'PAID',
  );
  const effectiveMap = computeRoomNightEffectiveAmounts(folioRoom, folio.lines, paidInvoices);
  let unbilledAvailable = BigInt(0);
  for (const l of folio.lines) {
    if (!l.invoiced) {
      unbilledAvailable += BigInt(effectiveMap.get(l.roomNightId)?.effectiveAmountVnd ?? l.amountVnd);
    }
  }
  if (BigInt(input.amountVnd) > unbilledAvailable) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Khoản chuyển vượt tiền đêm chưa xuất hóa đơn.');
  }
  if (BigInt(input.amountVnd) > BigInt(folio.remainingVnd)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Khoản chuyển vượt số phải trả.');
  }

  const actor = mockActor();
  const created = PaymentTransfer.parse({
    id: nextMockUuid(0x0640),
    fromReservationRoomId: input.fromReservationRoomId,
    toReservationId: input.toReservationId,
    amountVnd: input.amountVnd,
    status: 'ACTIVE',
    createdAt: nowMockIso(),
    createdBy: actor.id,
    createdByName: actor.fullName,
    cancelReason: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelledByName: null,
  });

  transfersState = [created, ...transfersState];
  syncReservationBalances(sourceRes.id);
  syncReservationBalances(targetRes.id);
  return created;
}

export function cancelMockPaymentTransfer(id: string, reason: string): PaymentTransfer {
  const idx = transfersState.findIndex((t) => t.id === id);
  if (idx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy khoản chuyển thanh toán.');
  }
  const row = transfersState[idx]!;
  if (row.status !== 'ACTIVE') {
    throw new MockHttpError(409, 'CONFLICT', 'Khoản chuyển đã bị hủy trước đó.');
  }

  const { resIdx } = findReservationIndexByRoomId(row.fromReservationRoomId);
  const sourceRes = reservationsState[resIdx]!;

  const blocked = invoicesState.some((inv) => {
    if (inv.status !== 'PAID') return false;
    return inv.lines.some(
      (l) =>
        l.paymentTransferId === id ||
        (l.reservationRoomId === row.fromReservationRoomId &&
          inv.reservationId === sourceRes.id),
    );
  });
  if (blocked) {
    throw new MockHttpError(
      422,
      'BUSINESS_RULE',
      'Hủy hóa đơn liên quan trước khi hủy chuyển thanh toán.',
    );
  }

  const actor = mockActor();
  const updated = PaymentTransfer.parse({
    ...row,
    status: 'CANCELLED',
    cancelReason: reason,
    cancelledAt: nowMockIso(),
    cancelledBy: actor.id,
    cancelledByName: actor.fullName,
  });
  transfersState[idx] = updated;
  syncReservationBalances(sourceRes.id);
  syncReservationBalances(row.toReservationId);
  return updated;
}

export function searchMockPaymentVouchers(
  query: z.infer<typeof PaymentVoucherSearchQuery>,
): z.infer<typeof PaymentVoucherSearchResponse> {
  validateMockDateRange(query.createdFrom, query.createdTo);
  validateMockDateRange(query.accountingFrom, query.accountingTo);

  const filtered = vouchersState
    .filter((v) => {
      if (query.code && !normalizeSearchText(v.code).includes(normalizeSearchText(query.code))) {
        return false;
      }
      if (query.reasonId && v.reasonId !== query.reasonId) return false;
      if (query.deleted ? !v.deletedAt : Boolean(v.deletedAt)) return false;
      if (!dateInFilterRange(v.createdAt, query.createdFrom, query.createdTo)) return false;
      if (query.accountingFrom && v.accountingDate < query.accountingFrom) return false;
      if (query.accountingTo && v.accountingDate > query.accountingTo) return false;
      return true;
    })
    .sort((a, b) => {
      const tDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      return tDiff !== 0 ? tDiff : a.id.localeCompare(b.id);
    });

  const total = filtered.length;
  const start = (query.page - 1) * query.pageSize;
  const items = filtered.slice(start, start + query.pageSize);
  return PaymentVoucherSearchResponse.parse({
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
  });
}

export function getMockPaymentVoucher(id: string): PaymentVoucher {
  const found = vouchersState.find((v) => v.id === id);
  if (!found) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu chi.');
  }
  return PaymentVoucher.parse(found);
}

export function createMockPaymentVoucher(
  input: z.infer<typeof CreatePaymentVoucher>,
): PaymentVoucher {
  if (!mockCatalog.paymentMethods.some((m) => m.id === input.paymentMethodId)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phương thức thanh toán không tồn tại.');
  }
  if (!mockCatalog.voucherReasons.some((r) => r.id === input.reasonId)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Lý do chi không thuộc danh mục.');
  }
  const actor = mockActor();
  const code = String(nextVoucherCodeSeq).padStart(6, '0');
  nextVoucherCodeSeq += 1;

  const created = PaymentVoucher.parse({
    ...input,
    id: nextMockUuid(0x0631),
    code,
    address: input.address ?? null,
    note: input.note ?? null,
    createdAt: nowMockIso(),
    createdBy: actor.id,
    createdByName: actor.fullName,
    deletedAt: null,
    deletedBy: null,
    deletedByName: null,
    cancelReason: null,
    cancelledAt: null,
    cancelledBy: null,
    cancelledByName: null,
  });
  vouchersState = [created, ...vouchersState];
  return created;
}

export function updateMockPaymentVoucher(
  id: string,
  input: z.infer<typeof UpdatePaymentVoucher>,
): PaymentVoucher {
  const idx = vouchersState.findIndex((v) => v.id === id);
  if (idx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu chi.');
  }
  const row = vouchersState[idx]!;
  if (row.deletedAt || row.cancelledAt) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phiếu đã hủy/xóa.');
  }
  const nextMethodId = input.paymentMethodId ?? row.paymentMethodId;
  const nextReasonId = input.reasonId ?? row.reasonId;
  if (!mockCatalog.paymentMethods.some((m) => m.id === nextMethodId)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Phương thức thanh toán không tồn tại.');
  }
  if (!mockCatalog.voucherReasons.some((r) => r.id === nextReasonId)) {
    throw new MockHttpError(422, 'BUSINESS_RULE', 'Lý do chi không thuộc danh mục.');
  }

  const updated = PaymentVoucher.parse({
    ...row,
    ...input,
    paymentMethodId: nextMethodId,
    reasonId: nextReasonId,
  });
  vouchersState[idx] = updated;
  return updated;
}

export function removeMockPaymentVoucher(
  id: string,
  reason: string,
  cancel = false,
): PaymentVoucher {
  const idx = vouchersState.findIndex((v) => v.id === id);
  if (idx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiếu chi.');
  }
  const row = vouchersState[idx]!;
  if (row.deletedAt || row.cancelledAt) {
    throw new MockHttpError(409, 'CONFLICT', 'Phiếu chi đã bị xóa hoặc hủy trước đó.');
  }
  const actor = mockActor();
  const now = nowMockIso();
  const updated = PaymentVoucher.parse({
    ...row,
    cancelReason: reason,
    ...(cancel
      ? { cancelledAt: now, cancelledBy: actor.id, cancelledByName: actor.fullName }
      : { deletedAt: now, deletedBy: actor.id, deletedByName: actor.fullName }),
  });
  vouchersState[idx] = updated;
  return updated;
}

export function computeMockDebts(companyId?: string): z.infer<typeof DebtResponse> {
  const companyMap = new Map(companiesState.map((c) => [c.id, c.name]));
  const methodById = new Map(mockCatalog.paymentMethods.map((m) => [m.id, m]));
  const totals = new Map<
    string,
    { companyId: string | null; companyName: string | null; amount: bigint }
  >();

  const add = (id: string | null, name: string | null, amount: bigint) => {
    if (amount <= BigInt(0)) return;
    const key = id ?? '';
    const existing = totals.get(key) ?? { companyId: id, companyName: name, amount: BigInt(0) };
    existing.amount += amount;
    totals.set(key, existing);
  };

  for (const res of reservationsState) {
    if (companyId && res.companyId !== companyId) continue;
    const isDebtMethod = Boolean(methodById.get(res.paymentMethodId)?.isDebt);
    if (!res.companyPaysRoom && !isDebtMethod) continue;
    const folio = computeMockFolio(res.id);
    add(
      res.companyId,
      res.companyId ? (companyMap.get(res.companyId) ?? null) : null,
      BigInt(folio.remainingVnd),
    );
  }

  for (const inv of invoicesState) {
    if (inv.status !== 'PAID') continue;
    if (companyId && inv.companyId !== companyId) continue;
    for (const p of inv.payments) {
      if (!methodById.get(p.paymentMethodId)?.isDebt) continue;
      add(
        inv.companyId,
        inv.companyId ? (companyMap.get(inv.companyId) ?? null) : null,
        BigInt(p.amountVnd),
      );
    }
  }

  return {
    items: Array.from(totals.values()).map((x) => ({
      companyId: x.companyId,
      companyName: x.companyName,
      amountVnd: Number(x.amount),
    })),
  };
}

/* ---------- Housekeeping state & helpers (FE-08 / BE-08 parity) ---------- */

function touchRoomHkMeta(
  roomIds: readonly string[],
  actor?: { id: string; fullName: string } | null,
) {
  const user = mockActor(actor);
  const updatedAt =
    toHotelDayjs(new Date().toISOString())?.format('YYYY-MM-DDTHH:mm:ss+07:00') ?? nowMockIso();
  for (const roomId of roomIds) {
    roomHkMetaState.set(roomId, {
      hkUpdatedAt: updatedAt,
      hkUpdatedBy: user.fullName,
    });
  }
}

export function getMockHousekeepingBoard(
  query: z.infer<typeof HousekeepingBoardQuery>,
): z.infer<typeof HousekeepingBoardResponse> {
  const date = todayHotelIso();
  const nextDate = addDaysIso(date, 1);
  const windowStartMs = Date.parse(`${date}T00:00:00+07:00`);
  const windowEndMs = Date.parse(`${nextDate}T00:00:00+07:00`);
  const roomClassById = new Map(roomClassesState.map((rc) => [rc.id, rc]));

  const toHotelDate = (iso: string) =>
    toHotelDayjs(iso)?.format('YYYY-MM-DD') ?? iso.slice(0, 10);

  const staysByRoomId = new Map<
    string,
    Array<{ res: Reservation; slot: ReservationRoom }>
  >();

  for (const res of reservationsState) {
    for (const slot of res.rooms) {
      if (!slot.roomId) continue;
      if (slot.status !== 'TENTATIVE' && slot.status !== 'CONFIRMED' && slot.status !== 'IN_HOUSE') {
        continue;
      }
      const arrMs = Date.parse(slot.arrivalAt);
      const depMs = Date.parse(slot.departureAt);
      if (slot.status !== 'IN_HOUSE' && !(arrMs < windowEndMs && depMs > windowStartMs)) {
        continue;
      }
      const list = staysByRoomId.get(slot.roomId) ?? [];
      list.push({ res, slot });
      staysByRoomId.set(slot.roomId, list);
    }
  }

  for (const list of staysByRoomId.values()) {
    list.sort((a, b) => {
      const diff = Date.parse(b.slot.arrivalAt) - Date.parse(a.slot.arrivalAt);
      if (diff !== 0) return diff;
      return a.slot.id.localeCompare(b.slot.id);
    });
  }

  const filteredRooms = roomsState
    .filter((room) => {
      if (room.hidden) return false;
      if (query.floor !== undefined && room.floor !== query.floor) return false;
      if (query.status !== undefined && room.hkStatus !== query.status) return false;
      return true;
    })
    .sort((a, b) => a.floor - b.floor || a.number.localeCompare(b.number, 'en'));

  return HousekeepingBoardResponse.parse({
    date,
    rooms: filteredRooms.map((room) => {
      const candidates = staysByRoomId.get(room.id) ?? [];
      const stay = candidates.find((c) => c.slot.status === 'IN_HOUSE') ?? candidates[0];
      const occupancy = !stay
        ? 'VACANT'
        : stay.slot.status === 'IN_HOUSE'
          ? toHotelDate(stay.slot.departureAt) <= date
            ? 'DEPARTURE'
            : 'IN_HOUSE'
          : toHotelDate(stay.slot.arrivalAt) === date
            ? 'ARRIVAL'
            : 'VACANT';
      const repGuest =
        stay?.slot.guests.find((g) => g.isRepresentative)?.guest ?? stay?.slot.guests[0]?.guest;
      const guestName =
        occupancy === 'VACANT' ? null : (repGuest?.fullName ?? stay?.res.bookerName ?? null);
      const meta = roomHkMetaState.get(room.id);

      return {
        roomId: room.id,
        number: room.number,
        floor: room.floor,
        roomClassCode: room.roomClassCode,
        roomClassName: roomClassById.get(room.roomClassId)?.name ?? room.roomClassCode,
        isVirtual: room.isVirtual,
        hkStatus: room.hkStatus,
        note: room.hkNote,
        occupancy,
        guestName,
        hkUpdatedAt: meta?.hkUpdatedAt ?? null,
        hkUpdatedBy: meta?.hkUpdatedBy ?? null,
      };
    }),
  });
}

export function setMockRoomsHkStatus(
  ids: readonly string[],
  input: z.infer<typeof SetHkStatusRequest>,
): { count: number; roomIds: string[] } {
  const idSet = new Set(ids);
  const existing = roomsState.filter((r) => idSet.has(r.id));
  if (existing.length !== ids.length) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phòng yêu cầu.');
  }

  if (UNBOOKABLE_HK_STATUSES.has(input.status)) {
    const nowMs = Date.now();
    const conflicts: Array<{
      id: string;
      roomId: string | null;
      reservationId: string;
      reservation: { code: string };
    }> = [];

    for (const res of reservationsState) {
      for (const slot of res.rooms) {
        if (!slot.roomId || !idSet.has(slot.roomId)) continue;
        if (slot.status !== 'TENTATIVE' && slot.status !== 'CONFIRMED' && slot.status !== 'IN_HOUSE') {
          continue;
        }
        if (slot.status === 'IN_HOUSE' || Date.parse(slot.departureAt) > nowMs) {
          conflicts.push({
            id: slot.id,
            roomId: slot.roomId,
            reservationId: res.id,
            reservation: { code: res.code },
          });
        }
      }
    }

    conflicts.sort((a, b) => a.id.localeCompare(b.id));
    if (conflicts.length > 0) {
      throw new MockHttpError(409, 'CONFLICT', 'Phòng có đặt phòng đang ở hoặc sắp đến.', {
        reservations: conflicts,
      });
    }
  }

  roomsState = roomsState.map((room) => {
    if (!idSet.has(room.id)) return room;
    return {
      ...room,
      hkStatus: input.status,
      hkNote: input.note !== undefined ? input.note : room.hkNote,
    };
  });
  touchRoomHkMeta(ids);
  return { count: ids.length, roomIds: [...ids] };
}

export function cleanMockFloor(floor: number): z.infer<typeof CleanFloorResponse> {
  const floorRooms = roomsState.filter((r) => r.floor === floor && !r.hidden);
  if (floorRooms.length === 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy tầng yêu cầu.');
  }

  const targetIds = floorRooms
    .filter((r) => r.hkStatus === 'DIRTY' || r.hkStatus === 'CLEANING')
    .map((r) => r.id);
  const targetSet = new Set(targetIds);

  if (targetIds.length > 0) {
    roomsState = roomsState.map((room) =>
      targetSet.has(room.id) ? { ...room, hkStatus: 'CLEAN' } : room,
    );
    touchRoomHkMeta(targetIds);
  }

  return CleanFloorResponse.parse({
    floor,
    count: targetIds.length,
    roomIds: targetIds,
  });
}

export function getMockReportsContext() {
  const actor = mockActor();
  return {
    generatedByName: actor.fullName,
    generatedAt: nowMockIso(),
    reservations: reservationsState,
    invoices: invoicesState,
    deposits: depositsState,
    vouchers: vouchersState,
    rooms: roomsState,
    roomClasses: roomClassesState,
    companies: companiesState,
    computeFolio: computeMockFolio,
  };
}

/* ---------- Portal Sync (BE-16 parity) ---------- */
function nowRealtimeHotelIso(): string {
  return (
    toHotelDayjs(new Date().toISOString())?.format('YYYY-MM-DDTHH:mm:ss+07:00') ?? nowMockIso()
  );
}

function normalizePortalGender(raw: string | null | undefined): 'MALE' | 'FEMALE' | null {
  if (!raw) return null;
  const upper = raw.trim().toUpperCase();
  if (upper === 'M' || upper === 'MALE' || upper === 'NAM') return 'MALE';
  if (upper === 'F' || upper === 'FEMALE' || upper === 'NU' || upper === 'NỮ') return 'FEMALE';
  return null;
}

function normalizePortalDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const parsed = toHotelDayjs(raw);
  return parsed ? parsed.format('YYYY-MM-DD') : null;
}

function normalizePortalDateTime(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const parsed = toHotelDayjs(raw);
  return parsed ? parsed.format('YYYY-MM-DDTHH:mm:ss+07:00') : null;
}

export function getMockPortalSyncStatus(): z.infer<typeof PortalSyncStatus> {
  const sortedRuns = [...portalSyncRunsState].sort(
    (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt),
  );
  const lastRun = sortedRuns[0] ?? null;
  const lastSuccessRun = sortedRuns.find((r) => r.status === 'SUCCESS') ?? null;
  const lastSuccessAt = lastSuccessRun?.finishedAt ?? lastSuccessRun?.startedAt ?? null;
  const fetchFrom = lastSuccessAt
    ? addDaysIso(toHotelDayjs(lastSuccessAt)?.format('YYYY-MM-DD') ?? todayHotelIso(), -3)
    : '2025-01-01';

  let vnCount = 0;
  let foreignCount = 0;
  for (const row of portalDeclarationsState) {
    if (row.kind === 'VN') vnCount += 1;
    else foreignCount += 1;
  }

  return PortalSyncStatus.parse({
    lastRun,
    lastSuccessAt,
    fetchFrom,
    intervalMinutes: 60,
    counts: {
      VN: vnCount,
      FOREIGN: foreignCount,
    },
  });
}

export function startMockPortalSyncRun(
  input: z.infer<typeof PortalSyncRunStartRequest>,
): z.infer<typeof PortalSyncRun> {
  const now = nowRealtimeHotelIso();
  const staleCutoffMs = Date.now() - 30 * 60_000;
  portalSyncRunsState = portalSyncRunsState.map((run) => {
    if (run.status === 'RUNNING' && Date.parse(run.startedAt) < staleCutoffMs) {
      return {
        ...run,
        status: 'FAILED',
        finishedAt: now,
        error: 'Timed out after 30 minutes',
      };
    }
    return run;
  });

  const actor = mockActor();
  const run = PortalSyncRun.parse({
    id: nextMockUuid(0x0911),
    trigger: input.trigger,
    status: 'RUNNING',
    startedAt: now,
    finishedAt: null,
    startedByName: actor.fullName,
    received: 0,
    created: 0,
    updated: 0,
    staysCreated: 0,
    skipped: 0,
    error: null,
  });
  portalSyncRunsState = [run, ...portalSyncRunsState];
  return run;
}

export function ingestMockPortalSyncBatch(
  runId: string,
  input: z.infer<typeof PortalSyncBatchRequest>,
): z.infer<typeof PortalSyncBatchResponse> {
  const runIdx = portalSyncRunsState.findIndex((r) => r.id === runId);
  if (runIdx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiên đồng bộ.');
  }
  const run = portalSyncRunsState[runIdx]!;
  if (run.status !== 'RUNNING') {
    throw new MockHttpError(409, 'CONFLICT', 'Phiên đồng bộ đã kết thúc.');
  }

  const knownRoomNumbers = new Set(roomsState.map((r) => r.number));
  const now = nowRealtimeHotelIso();
  let created = 0;
  let updated = 0;
  let staysCreated = 0;
  const skipped: Array<{ portalId: string; reason: string }> = [];

  for (const row of input.rows) {
    const roomNumber = row.soPhong?.trim() || null;
    if (roomNumber && !knownRoomNumbers.has(roomNumber)) {
      skipped.push({ portalId: row.id, reason: 'UNKNOWN_ROOM' });
      continue;
    }

    const existingIdx = portalDeclarationsState.findIndex(
      (d) => d.kind === input.kind && d.portalId === row.id,
    );
    const arrivalAt = normalizePortalDateTime(row.ngayDenCslt);
    const expectedDepartureAt = normalizePortalDateTime(row.ngayDiDuKien);
    const departedAt = normalizePortalDateTime(row.ngayDiCslt);
    const registeredAt = normalizePortalDateTime(row.regDate);
    const dob = normalizePortalDate(row.ngayThangNamSinh);
    const gender = normalizePortalGender(row.gioiTinh);

    const existing = existingIdx >= 0 ? portalDeclarationsState[existingIdx]! : null;
    const matchedReservation = roomNumber
      ? reservationsState.find((res) =>
          res.rooms.some((slot) => slot.roomNumber === roomNumber),
        )
      : undefined;

    const reservationId = existing?.reservationId ?? matchedReservation?.id ?? null;
    let reservationCode = existing?.reservationCode ?? matchedReservation?.code ?? null;
    if (!reservationCode && roomNumber) {
      reservationCode = `K${String(nextPortalReservationSeq).padStart(6, '0')}`;
      nextPortalReservationSeq += 1;
      staysCreated += 1;
    } else if (!existing && reservationCode) {
      staysCreated += 1;
    }

    const rawRecord = row as Record<string, unknown>;
    const rawDoc = input.kind === 'VN' ? rawRecord.soGiayTo : rawRecord.soHoChieu;
    const rawPortalStatus = input.kind === 'FOREIGN' ? rawRecord.trangThai : null;

    const nextRow = PortalDeclarationRow.parse({
      id: existing?.id ?? nextMockUuid(0x0912),
      kind: input.kind,
      portalId: row.id,
      fullName: row.hoTen.trim() || 'Khách khai báo',
      dob,
      gender,
      nationalityIso3:
        row.quocTich?.trim().toUpperCase() || (input.kind === 'VN' ? 'VNM' : null),
      documentNumber: typeof rawDoc === 'string' && rawDoc.trim() ? rawDoc.trim() : null,
      roomNumber,
      arrivalAt,
      expectedDepartureAt,
      departedAt,
      registeredAt,
      enteredBy: row.tenNguoiNhap?.trim() || null,
      portalStatus:
        input.kind === 'FOREIGN'
          ? typeof rawPortalStatus === 'string' && rawPortalStatus.trim()
            ? rawPortalStatus.trim()
            : null
          : 'DA_KHAI_BAO',
      reservationId,
      reservationCode,
      syncedAt: now,
    });

    if (existingIdx >= 0) {
      portalDeclarationsState[existingIdx] = nextRow;
      updated += 1;
    } else {
      portalDeclarationsState = [nextRow, ...portalDeclarationsState];
      created += 1;
    }
  }

  portalSyncRunsState[runIdx] = {
    ...run,
    received: run.received + input.rows.length,
    created: run.created + created,
    updated: run.updated + updated,
    staysCreated: run.staysCreated + staysCreated,
    skipped: run.skipped + skipped.length,
  };

  return PortalSyncBatchResponse.parse({
    received: input.rows.length,
    created,
    updated,
    staysCreated,
    skipped,
  });
}

export function finishMockPortalSyncRun(
  runId: string,
  input: z.infer<typeof PortalSyncFinishRequest>,
): z.infer<typeof PortalSyncRun> {
  const runIdx = portalSyncRunsState.findIndex((r) => r.id === runId);
  if (runIdx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiên đồng bộ.');
  }
  const run = portalSyncRunsState[runIdx]!;
  const updatedRun = PortalSyncRun.parse({
    ...run,
    status: input.status,
    finishedAt: nowRealtimeHotelIso(),
    error: input.status === 'FAILED' ? (input.error ?? 'Sync failed') : null,
  });
  portalSyncRunsState[runIdx] = updatedRun;
  return updatedRun;
}

export function listMockPortalDeclarations(
  query: z.infer<typeof PortalDeclarationQuery>,
): z.infer<typeof PortalDeclarationPage> {
  const needle = query.q ? normalizeSearchText(query.q) : '';
  const roomNeedle = query.room ? query.room.trim().toLowerCase() : '';

  const filtered = portalDeclarationsState
    .filter((row) => {
      if (query.kind && row.kind !== query.kind) return false;
      if (query.stayStatus === 'IN_HOUSE' && row.departedAt !== null) return false;
      if (query.stayStatus === 'CHECKED_OUT' && row.departedAt === null) return false;
      if (roomNeedle && !(row.roomNumber ?? '').toLowerCase().includes(roomNeedle)) {
        return false;
      }
      if (query.from || query.to) {
        const arrivalDate = row.arrivalAt
          ? (toHotelDayjs(row.arrivalAt)?.format('YYYY-MM-DD') ?? row.arrivalAt.slice(0, 10))
          : null;
        if (!arrivalDate) return false;
        if (query.from && arrivalDate < query.from) return false;
        if (query.to && arrivalDate > query.to) return false;
      }
      if (needle) {
        const hayName = normalizeSearchText(row.fullName);
        const hayDoc = normalizeSearchText(row.documentNumber ?? '');
        if (!hayName.includes(needle) && !hayDoc.includes(needle)) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const timeA = a.arrivalAt ? Date.parse(a.arrivalAt) : 0;
      const timeB = b.arrivalAt ? Date.parse(b.arrivalAt) : 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.syncedAt.localeCompare(a.syncedAt);
    });

  const total = filtered.length;
  const start = (query.page - 1) * query.pageSize;
  const items = filtered.slice(start, start + query.pageSize);

  return PortalDeclarationPage.parse({
    items,
    total,
    page: query.page,
    pageSize: query.pageSize,
  });
}

/* ---------- One Hotel Sync (BE-17 parity) ---------- */
export function getMockOneHotelSyncStatus(): z.infer<typeof OneHotelSyncStatus> {
  const sortedRuns = [...oneHotelSyncRunsState].sort(
    (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt),
  );
  const lastRun = sortedRuns[0] ?? null;
  const lastSuccessRun = sortedRuns.find((r) => r.status === 'SUCCESS') ?? null;
  const lastSuccessAt = lastSuccessRun?.finishedAt ?? lastSuccessRun?.startedAt ?? null;

  return OneHotelSyncStatus.parse({
    lastRun,
    lastSuccessAt,
    syncFrom: todayHotelIso(),
    intervalMinutes: 60,
    activeImported: oneHotelActiveImportedIds.size,
  });
}

export function startMockOneHotelSyncRun(
  input: z.infer<typeof OneHotelSyncRunStartRequest>,
): z.infer<typeof OneHotelSyncRun> {
  const now = nowRealtimeHotelIso();
  const staleCutoffMs = Date.now() - 30 * 60_000;
  oneHotelSyncRunsState = oneHotelSyncRunsState.map((run) => {
    if (run.status === 'RUNNING' && Date.parse(run.startedAt) < staleCutoffMs) {
      return {
        ...run,
        status: 'FAILED',
        finishedAt: now,
        error: 'Timed out after 30 minutes',
      };
    }
    return run;
  });

  const actor = mockActor();
  const run = OneHotelSyncRun.parse({
    id: nextMockUuid(0x0921),
    trigger: input.trigger,
    status: 'RUNNING',
    syncFrom: input.syncFrom,
    startedAt: now,
    finishedAt: null,
    startedByName: actor.fullName,
    received: 0,
    created: 0,
    updated: 0,
    cancelled: 0,
    skipped: 0,
    error: null,
  });
  oneHotelSyncRunsState = [run, ...oneHotelSyncRunsState];
  oneHotelRunSeenIds.set(run.id, new Set());
  return run;
}

function hasKbttConflictForRoom(
  roomNumber: string,
  startIso: string,
  endIso: string,
): boolean {
  const startMs = Date.parse(`${startIso}T14:00:00+07:00`);
  const endMs = Date.parse(`${endIso}T12:00:00+07:00`);
  for (const decl of portalDeclarationsState) {
    if (decl.roomNumber !== roomNumber || !decl.arrivalAt) continue;
    const declEndIso =
      decl.departedAt ??
      decl.expectedDepartureAt ??
      `${addDaysIso(decl.arrivalAt.slice(0, 10), 1)}T12:00:00+07:00`;
    const declStartMs = Date.parse(decl.arrivalAt);
    const declEndMs = Date.parse(declEndIso);
    if (
      Number.isFinite(declStartMs) &&
      Number.isFinite(declEndMs) &&
      intervalsOverlap(startMs, endMs, declStartMs, declEndMs)
    ) {
      return true;
    }
  }
  return false;
}

function buildMockReservationFromOneHotel(
  booking: OneHotelBooking,
  existingReservationId?: string,
): Reservation {
  const cashMethodId =
    mockCatalog.paymentMethods.find((p) => p.code === 'CASH')?.id ??
    mockCatalog.paymentMethods[0]!.id;
  const cbPriceTypeId =
    mockCatalog.priceTypes.find((p) => p.code === 'CB')?.id ??
    mockCatalog.priceTypes[0]!.id;
  const fallbackRoomClass = roomClassesState[0]!;
  const matchedClass = booking.roomClassName
    ? roomClassesState.find(
        (rc) =>
          rc.code.toLowerCase() === booking.roomClassName!.trim().toLowerCase() ||
          rc.name.toLowerCase() === booking.roomClassName!.trim().toLowerCase(),
      )
    : undefined;

  const existingRes = existingReservationId
    ? reservationsState.find((r) => r.id === existingReservationId)
    : undefined;
  const resId = existingRes?.id ?? nextMockUuid(0x0922);

  const usedCodes = new Set(reservationsState.filter((r) => r.id !== resId).map((r) => r.code));
  const code = existingRes?.code ?? (usedCodes.has(booking.code) ? `OH-${booking.reservationId}` : booking.code);

  const guestName = booking.guestName?.trim() || booking.bookerName?.trim() || 'Khách One Hotel';
  const guestId = existingRes?.rooms[0]?.guests[0]?.guest.id ?? nextMockUuid(0x0924);
  const guestObj: Guest = {
    id: guestId,
    fullName: guestName,
    gender: null,
    isAdult: true,
    dob: null,
    nationalityIso3: null,
    idType: null,
    idNumber: null,
    phone: null,
    email: null,
    addressLine: null,
    ward: null,
    province: null,
    visaType: null,
    visaNumber: null,
    entryDate: null,
    entryPort: null,
    entryPurpose: null,
    note: null,
  };

  const rooms = booking.assignments.map((assignment, idx) => {
    const physicalRoom = roomsState.find((r) => r.number === assignment.roomNumber)!;
    const rc =
      roomClassesState.find((c) => c.id === physicalRoom.roomClassId) ??
      matchedClass ??
      fallbackRoomClass;
    const departureDate = addDaysIso(assignment.from, assignment.nights);
    const arrivalAt = `${assignment.from}T14:00:00+07:00`;
    const departureAt = `${departureDate}T12:00:00+07:00`;
    const isInHouse =
      assignment.statusClass.includes('bg-purple') || assignment.statusClass.includes('bg-blue');
    const unitVnd = booking.rate !== null && booking.rate >= 0 ? booking.rate : rc.rackRateVnd;
    const roomNights: RoomNightData[] = [];
    for (let n = 0; n < assignment.nights; n += 1) {
      roomNights.push({
        id: nextMockUuid(0x0925),
        stayDate: addDaysIso(assignment.from, n),
        priceVnd: unitVnd,
        priceUsd: rc.rackRateUsd,
        source: booking.rate !== null ? 'MANUAL' : 'RACK',
      });
    }
    const totalVnd = unitVnd * assignment.nights;
    return {
      id: existingRes?.rooms[idx]?.id ?? nextMockUuid(0x0923),
      roomClassId: rc.id,
      roomClassCode: rc.code,
      roomId: physicalRoom.id,
      roomNumber: physicalRoom.number,
      arrivalAt,
      departureAt,
      nights: assignment.nights,
      adults: 2,
      children: 0,
      breakfast: 0,
      priceTypeId: cbPriceTypeId,
      fixedPrice: booking.rate !== null,
      discountPercent: 0,
      discountAmountVnd: 0,
      status: isInHouse ? ('IN_HOUSE' as const) : ('CONFIRMED' as const),
      checkedInAt: isInHouse ? arrivalAt : null,
      checkedOutAt: null,
      roomNights,
      totalVnd,
      depositVnd: 0,
      paidVnd: 0,
      remainingVnd: totalVnd,
      guests: idx === 0 ? [{ isRepresentative: true, guest: guestObj }] : [],
    };
  });

  return Reservation.parse({
    id: resId,
    code,
    kind: booking.groupCode ? 'GROUP' : 'INDIVIDUAL',
    createdAt: booking.createdDate ? `${booking.createdDate}T08:00:00+07:00` : nowRealtimeHotelIso(),
    createdBy: booking.createdBy ?? mockActor().fullName,
    companyId: null,
    contactId: null,
    customerTypeId: null,
    marketId: null,
    provinceId: null,
    salePlaceId: null,
    bookerName: booking.bookerName,
    bookerPhone: null,
    bookerEmail: null,
    fax: null,
    groupCode: booking.groupCode,
    groupName: booking.groupCode ? `Đoàn ${booking.groupCode}` : null,
    otaRef: null,
    paymentMethodId: cashMethodId,
    currency: 'VND',
    exchangeRate: 1,
    companyPaysRoom: false,
    companyPaysService: false,
    hidePriceOnInvoice: false,
    showGuestName: true,
    confirmed: true,
    note: booking.note,
    rooms,
  });
}

export function ingestMockOneHotelSyncBatch(
  runId: string,
  input: z.infer<typeof OneHotelSyncBatchRequest>,
): z.infer<typeof OneHotelSyncBatchResponse> {
  const runIdx = oneHotelSyncRunsState.findIndex((r) => r.id === runId);
  if (runIdx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiên đồng bộ One Hotel.');
  }
  const run = oneHotelSyncRunsState[runIdx]!;
  if (run.status !== 'RUNNING') {
    throw new MockHttpError(409, 'CONFLICT', 'Phiên đồng bộ One Hotel đã kết thúc.');
  }

  const seenSet = oneHotelRunSeenIds.get(runId) ?? new Set<string>();
  oneHotelRunSeenIds.set(runId, seenSet);

  const roomByNumber = new Map(roomsState.map((r) => [r.number, r]));
  let created = 0;
  let updated = 0;
  const skipped: Array<{
    code: string;
    roomNumber: string | null;
    reason: z.infer<typeof OneHotelSkipReason>;
  }> = [];

  for (const booking of input.bookings) {
    if (booking.arrivalDate < run.syncFrom) {
      skipped.push({
        code: booking.code,
        roomNumber: booking.assignments[0]?.roomNumber ?? null,
        reason: 'BEFORE_SYNC_FROM',
      });
      continue;
    }

    if (booking.assignments.length === 0) {
      skipped.push({
        code: booking.code,
        roomNumber: null,
        reason: 'NO_ASSIGNMENT',
      });
      continue;
    }

    const unknownAssignment = booking.assignments.find((a) => !roomByNumber.has(a.roomNumber));
    if (unknownAssignment) {
      skipped.push({
        code: booking.code,
        roomNumber: unknownAssignment.roomNumber,
        reason: 'UNKNOWN_ROOM',
      });
      continue;
    }

    const kbttConflict = booking.assignments.find((a) =>
      hasKbttConflictForRoom(a.roomNumber, a.from, addDaysIso(a.from, a.nights)),
    );
    if (kbttConflict) {
      skipped.push({
        code: booking.code,
        roomNumber: kbttConflict.roomNumber,
        reason: 'KBTT_CONFLICT',
      });
      continue;
    }

    const existingResId = oneHotelReservationIds.get(booking.reservationId);
    const existingRes = existingResId
      ? reservationsState.find((r) => r.id === existingResId)
      : undefined;
    const excludeRoomIds = new Set(existingRes?.rooms.map((rm) => rm.id) ?? []);
    const activeIntervals = getAllActiveRoomIntervals().filter(
      (item) => !excludeRoomIds.has(item.reservationRoomId),
    );

    const roomConflict = booking.assignments.find((a) => {
      const physical = roomByNumber.get(a.roomNumber)!;
      const startMs = Date.parse(`${a.from}T14:00:00+07:00`);
      const endMs = Date.parse(`${addDaysIso(a.from, a.nights)}T12:00:00+07:00`);
      return activeIntervals.some(
        (interval) =>
          interval.roomId === physical.id &&
          intervalsOverlap(startMs, endMs, interval.arrivalMs, interval.departureMs),
      );
    });

    if (roomConflict) {
      skipped.push({
        code: booking.code,
        roomNumber: roomConflict.roomNumber,
        reason: 'ROOM_CONFLICT',
      });
      continue;
    }

    const nextReservation = buildMockReservationFromOneHotel(booking, existingResId);
    if (existingResId && existingRes) {
      reservationsState = reservationsState.map((r) =>
        r.id === existingResId ? nextReservation : r,
      );
      updated += 1;
    } else if (oneHotelActiveImportedIds.has(booking.reservationId)) {
      reservationsState = [nextReservation, ...reservationsState];
      updated += 1;
    } else {
      reservationsState = [nextReservation, ...reservationsState];
      created += 1;
    }
    mutatedReservationIds.add(nextReservation.id);
    oneHotelReservationIds.set(booking.reservationId, nextReservation.id);
    oneHotelActiveImportedIds.add(booking.reservationId);
    seenSet.add(booking.reservationId);
  }

  oneHotelSyncRunsState[runIdx] = {
    ...run,
    received: run.received + input.bookings.length,
    created: run.created + created,
    updated: run.updated + updated,
    skipped: run.skipped + skipped.length,
  };

  return OneHotelSyncBatchResponse.parse({
    received: input.bookings.length,
    created,
    updated,
    skipped,
  });
}

export function finishMockOneHotelSyncRun(
  runId: string,
  input: z.infer<typeof OneHotelSyncFinishRequest>,
): z.infer<typeof OneHotelSyncRun> {
  const runIdx = oneHotelSyncRunsState.findIndex((r) => r.id === runId);
  if (runIdx < 0) {
    throw new MockHttpError(404, 'NOT_FOUND', 'Không tìm thấy phiên đồng bộ One Hotel.');
  }
  const run = oneHotelSyncRunsState[runIdx]!;
  let cancelled = run.cancelled;

  if (input.status === 'SUCCESS' && input.complete) {
    const seenSet = oneHotelRunSeenIds.get(runId) ?? new Set<string>();
    const missingIds = Array.from(oneHotelActiveImportedIds).filter((id) => !seenSet.has(id));
    for (const missingId of missingIds) {
      oneHotelActiveImportedIds.delete(missingId);
      const resId = oneHotelReservationIds.get(missingId);
      if (resId) {
        reservationsState = reservationsState.map((res) =>
          res.id === resId
            ? {
                ...res,
                rooms: res.rooms.map((rm) =>
                  rm.status === 'CONFIRMED' || rm.status === 'TENTATIVE'
                    ? { ...rm, status: 'CANCELLED' as const }
                    : rm,
                ),
              }
            : res,
        );
        mutatedReservationIds.add(resId);
      }
      cancelled += 1;
    }
  }

  const updatedRun = OneHotelSyncRun.parse({
    ...run,
    status: input.status,
    finishedAt: nowRealtimeHotelIso(),
    cancelled,
    error: input.status === 'FAILED' ? (input.error ?? 'Sync failed') : null,
  });
  oneHotelSyncRunsState[runIdx] = updatedRun;
  oneHotelRunSeenIds.delete(runId);
  return updatedRun;
}
