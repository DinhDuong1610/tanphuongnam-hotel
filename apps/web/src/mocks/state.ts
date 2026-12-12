import type { CurrentUser } from '@tpn/contracts';
import { MOCK_STAFF_USERS } from './data/catalog';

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

let usersState = buildInitialUsers();
let activeUsername: string | null = null;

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
