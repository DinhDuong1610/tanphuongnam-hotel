'use client';

import { useTranslations } from 'next-intl';
import { Globe } from 'lucide-react';
import { cn } from '@tpn/ui';
import { type AppLocale, useAppLocale } from '@/i18n/locale-provider';

export interface LanguageSwitcherProps {
  className?: string;
}

const LOCALE_OPTIONS: readonly AppLocale[] = ['vi', 'en'];

export function LanguageSwitcher({ className }: LanguageSwitcherProps) {
  const { locale, setLocale } = useAppLocale();
  const t = useTranslations('common');

  return (
    <div
      role="group"
      aria-label={t('language')}
      className={cn(
        'inline-flex h-8 max-xl:h-auto items-center gap-0.5 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-0.5',
        className,
      )}
    >
      <Globe
        className="hidden sm:block ml-1.5 mr-0.5 h-3.5 w-3.5 text-[var(--color-text-muted)]"
        aria-hidden="true"
      />
      {LOCALE_OPTIONS.map((code) => {
        const active = locale === code;
        const actionLabel = code === 'vi' ? t('switchToVi') : t('switchToEn');
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLocale(code)}
            aria-pressed={active}
            aria-label={`${code.toUpperCase()} — ${actionLabel}`}
            title={actionLabel}
            data-testid={`lang-switch-${code}`}
            className={cn(
              'inline-flex h-6 max-xl:min-h-[44px] max-xl:min-w-[44px] items-center justify-center rounded-[calc(var(--radius-sm)-2px)] px-2 text-xs font-semibold uppercase tracking-wide transition-colors cursor-pointer',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
              active
                ? 'bg-[var(--color-surface)] text-[var(--color-brand-700)] shadow-[var(--shadow-xs)]'
                : 'text-[var(--color-text-muted)] hover:text-[var(--color-text)]',
            )}
          >
            {code.toUpperCase()}
          </button>
        );
      })}
    </div>
  );
}
