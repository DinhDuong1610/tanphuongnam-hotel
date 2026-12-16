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
  footerColSpan?: number;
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
  stickyFirstColumn?: boolean;
  dense?: boolean;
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
  stickyFirstColumn = true,
  dense = false,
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
        <table
          className={cn(
            'w-full border-collapse text-left',
            dense ? 'min-w-full text-xs' : 'min-w-max text-[var(--text-sm)]',
          )}
        >
          <thead>
            <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]">
              {columns.map((col, colIdx) => (
                <th
                  key={col.id}
                  scope="col"
                  className={cn(
                    'sticky top-0 whitespace-nowrap bg-[var(--color-surface-muted)] font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]',
                    dense ? 'px-2 py-2 text-[11px]' : 'px-3 py-2.5 text-xs',
                    stickyFirstColumn && colIdx === 0
                      ? 'left-0 z-20 shadow-[inset_-1px_0_0_var(--color-border-subtle),inset_0_-1px_0_var(--color-border)]'
                      : 'z-10 shadow-[inset_0_-1px_0_var(--color-border)]',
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
                className="group/row transition-colors hover:bg-[var(--color-surface-hover)]"
              >
                {columns.map((col, colIdx) => (
                  <td
                    key={col.id}
                    className={cn(
                      'align-middle text-[var(--color-text)]',
                      dense ? 'px-2 py-1.5 text-xs' : 'px-3 py-2',
                      stickyFirstColumn &&
                        colIdx === 0 &&
                        'sticky left-0 z-[1] bg-[var(--color-surface)] shadow-[inset_-1px_0_0_var(--color-border-subtle)] group-hover/row:bg-[var(--color-surface-hover)]',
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
                {(() => {
                  const cells: React.ReactNode[] = [];
                  let skip = 0;
                  columns.forEach((col, colIdx) => {
                    if (skip > 0) {
                      skip -= 1;
                      return;
                    }
                    const span = col.footerColSpan && col.footerColSpan > 1 ? col.footerColSpan : 1;
                    if (span > 1) {
                      skip = span - 1;
                    }
                    const isStickyFooterCol = stickyFirstColumn && colIdx === 0 && span === 1;
                    cells.push(
                      <td
                        key={col.id}
                        colSpan={span > 1 ? span : undefined}
                        className={cn(
                          'whitespace-nowrap align-middle',
                          dense ? 'px-2 py-2 text-xs' : 'px-3 py-2.5',
                          isStickyFooterCol &&
                            'sticky left-0 z-[1] bg-[var(--color-surface-muted)] shadow-[inset_-1px_0_0_var(--color-border-subtle)]',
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
                      </td>,
                    );
                  });
                  return cells;
                })()}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
    </div>
  );
}
