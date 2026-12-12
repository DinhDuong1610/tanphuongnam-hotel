'use client';

import * as React from 'react';
import { NextIntlClientProvider } from 'next-intl';
import enMessages from './messages/en.json';
import viMessages from './messages/vi.json';

export type AppLocale = 'vi' | 'en';

export const DEFAULT_LOCALE: AppLocale = 'vi';
export const LOCALE_STORAGE_KEY = 'tpn_locale';
export const LOCALE_COOKIE_NAME = 'tpn_locale';

const MESSAGES = {
  vi: viMessages,
  en: enMessages,
} as const;

interface LocaleContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
}

const LocaleContext = React.createContext<LocaleContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
});

function isSupportedLocale(value: string | null | undefined): value is AppLocale {
  return value === 'vi' || value === 'en';
}

function readClientLocale(): AppLocale {
  if (typeof window === 'undefined') return DEFAULT_LOCALE;
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (isSupportedLocale(stored)) {
      return stored;
    }
  } catch {
    // ignore storage access issues
  }

  if (typeof document !== 'undefined') {
    for (const part of document.cookie.split(';')) {
      const [name, val] = part.trim().split('=');
      if (name === LOCALE_COOKIE_NAME && isSupportedLocale(val)) {
        return val;
      }
    }
  }
  return DEFAULT_LOCALE;
}

const localeListeners = new Set<() => void>();

function subscribeLocale(listener: () => void): () => void {
  localeListeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      localeListeners.delete(listener);
    };
  }
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCALE_STORAGE_KEY) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    localeListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function writeClientLocale(next: AppLocale): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }
  if (typeof document !== 'undefined') {
    document.cookie = `${LOCALE_COOKIE_NAME}=${next}; Path=/; SameSite=Lax; Max-Age=31536000`;
    document.documentElement.lang = next;
  }
  for (const listener of localeListeners) {
    listener();
  }
}

export function LocaleProvider({
  children,
  initialLocale,
}: {
  children: React.ReactNode;
  initialLocale?: AppLocale;
}) {
  const [overrideLocale, setOverrideLocale] = React.useState<AppLocale | null>(
    initialLocale ?? null,
  );
  const storeLocale = React.useSyncExternalStore(
    subscribeLocale,
    readClientLocale,
    () => initialLocale ?? DEFAULT_LOCALE,
  );
  const locale = overrideLocale ?? storeLocale;

  React.useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = React.useCallback((next: AppLocale) => {
    setOverrideLocale(next);
    writeClientLocale(next);
  }, []);

  const value = React.useMemo(() => ({ locale, setLocale }), [locale, setLocale]);

  return (
    <LocaleContext.Provider value={value}>
      <NextIntlClientProvider
        locale={locale}
        messages={MESSAGES[locale]}
        timeZone="Asia/Ho_Chi_Minh"
      >
        {children}
      </NextIntlClientProvider>
    </LocaleContext.Provider>
  );
}

export function useAppLocale(): LocaleContextValue {
  return React.useContext(LocaleContext);
}
