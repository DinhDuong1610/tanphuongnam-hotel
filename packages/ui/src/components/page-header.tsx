import type * as React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../lib/cn.js';

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export interface PageHeaderProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  breadcrumbs?: readonly BreadcrumbItem[];
  actions?: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  breadcrumbs,
  actions,
  badge,
  className,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        'flex flex-col gap-3 border-b border-[var(--color-border)] bg-[var(--color-surface)] px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between',
        className,
      )}
    >
      <div className="min-w-0 flex-1 space-y-1">
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
            {breadcrumbs.map((item, idx) => (
              <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1">
                {idx > 0 ? <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" /> : null}
                {item.href ? (
                  <a
                    href={item.href}
                    className="hover:text-[var(--color-brand)] transition-colors"
                  >
                    {item.label}
                  </a>
                ) : (
                  <span className={idx === breadcrumbs.length - 1 ? 'font-medium text-[var(--color-text-secondary)]' : ''}>
                    {item.label}
                  </span>
                )}
              </span>
            ))}
          </nav>
        ) : null}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[var(--text-xl)] font-bold tracking-tight text-[var(--color-text)]">
            {title}
          </h1>
          {badge}
        </div>
        {description ? (
          <p className="text-[var(--text-sm)] text-[var(--color-text-muted)]">{description}</p>
        ) : null}
      </div>

      {actions ? (
        <div role="toolbar" aria-label="Thanh công cụ trang" className="flex flex-wrap items-center gap-2 lg:justify-end">
          {actions}
        </div>
      ) : null}
    </header>
  );
}
