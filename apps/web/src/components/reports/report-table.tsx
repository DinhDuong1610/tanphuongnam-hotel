'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { EmptyState, cn } from '@tpn/ui';
import { FileSpreadsheet } from 'lucide-react';

export interface ReportTableColumn<T> {
  id: string;
  header: React.ReactNode;
  align?: 'left' | 'center' | 'right';
  nowrap?: boolean;
  cell: (row: T, index: number) => React.ReactNode;
  footerCell?: () => React.ReactNode;
  headerClassName?: string;
  cellClassName?: string;
}

export interface ReportTableProps<T> {
  columns: readonly ReportTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T, index: number) => string;
  footerLabel?: React.ReactNode;
  hasFooter?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  testId?: string;
  maxHeightClassName?: string;
}

export function ReportTable<T>({
  columns,
  rows,
  getRowKey,
  footerLabel,
  hasFooter = false,
  emptyTitle,
  emptyDescription,
  testId,
  maxHeightClassName = 'max-h-[62vh]',
}: ReportTableProps<T>) {
  const t = useTranslations('reports.detail');

  if (rows.length === 0) {
    return (
      <div
        data-testid={testId ? `${testId}-empty` : undefined}
        className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-[var(--shadow-xs)]"
      >
        <EmptyState
          icon={<FileSpreadsheet className="h-6 w-6 text-[var(--color-text-muted)]" />}
          title={emptyTitle ?? t('emptyFallbackTitle')}
          description={emptyDescription}
        />
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-xs)]"
    >
      <div className={cn('w-full overflow-x-auto overflow-y-auto', maxHeightClassName)}>
        <table className="w-full min-w-max border-collapse text-left text-[var(--text-sm)]">
          <thead>
            <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]">
              {columns.map((col) => (
                <th
                  key={col.id}
                  scope="col"
                  className={cn(
                    'sticky top-0 z-10 whitespace-nowrap bg-[var(--color-surface-muted)] px-3 py-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)] shadow-[inset_0_-1px_0_var(--color-border)]',
                    col.align === 'right' && 'text-right',
                    col.align === 'center' && 'text-center',
                    col.headerClassName,
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--color-border-subtle)]">
            {rows.map((row, idx) => (
              <tr
                key={getRowKey(row, idx)}
                className="transition-colors hover:bg-[var(--color-surface-hover)]"
              >
                {columns.map((col) => (
                  <td
                    key={col.id}
                    className={cn(
                      'px-3 py-2 align-middle text-[var(--color-text)]',
                      col.nowrap && 'whitespace-nowrap',
                      col.align === 'right' && 'text-right tabular-nums',
                      col.align === 'center' && 'text-center',
                      col.cellClassName,
                    )}
                  >
                    {col.cell(row, idx)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>

          {hasFooter ? (
            <tfoot>
              <tr className="border-t-2 border-[var(--color-border)] bg-[var(--color-surface-muted)] font-bold text-[var(--color-text)]">
                {columns.map((col, colIdx) => (
                  <td
                    key={col.id}
                    className={cn(
                      'whitespace-nowrap px-3 py-2.5 align-middle',
                      col.align === 'right' && 'text-right tabular-nums',
                      col.align === 'center' && 'text-center',
                      col.cellClassName,
                    )}
                  >
                    {col.footerCell
                      ? col.footerCell()
                      : colIdx === 0 && footerLabel
                        ? footerLabel
                        : null}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}
