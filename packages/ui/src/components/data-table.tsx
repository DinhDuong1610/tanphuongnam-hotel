'use client';

import * as React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../lib/cn.js';
import { Button } from './button.js';
import { Checkbox } from './checkbox.js';
import { EmptyState } from './empty-state.js';
import { Skeleton } from './skeleton.js';

export type SortDirection = 'asc' | 'desc';

export interface DataTableSort {
  columnId: string;
  direction: SortDirection;
}

export interface DataTableColumn<TData> {
  id: string;
  header: React.ReactNode;
  accessorKey?: keyof TData;
  accessorFn?: (row: TData) => string | number | boolean | null | undefined;
  cell?: (row: TData, rowIndex: number) => React.ReactNode;
  sortable?: boolean;
  sortFn?: (a: TData, b: TData) => number;
  align?: 'left' | 'center' | 'right';
  width?: string | number;
  sticky?: 'left' | 'right';
  headerClassName?: string;
  cellClassName?: string;
}

export interface DataTablePagination {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  pageSizeOptions?: number[];
  onPageSizeChange?: (pageSize: number) => void;
}

export interface DataTableProps<TData> {
  columns: readonly DataTableColumn<TData>[];
  data: readonly TData[];
  getRowId?: (row: TData, index: number) => string;
  sort?: DataTableSort | null;
  defaultSort?: DataTableSort | null;
  onSortChange?: (sort: DataTableSort | null) => void;
  manualSorting?: boolean;
  stickyHeader?: boolean;
  /** Pin the first data column on horizontal scroll (only when not `selectable` and more than 2 columns). Default true. */
  stickyFirstColumn?: boolean;
  /** Pin the column with id `actions` to the right on horizontal scroll (more than 2 columns). Default true. */
  stickyActionsColumn?: boolean;
  maxHeight?: string | number;
  selectable?: boolean;
  selectedRowIds?: readonly string[];
  defaultSelectedRowIds?: readonly string[];
  onSelectedRowIdsChange?: (selectedIds: string[]) => void;
  dense?: boolean;
  loading?: boolean;
  loadingRows?: number;
  emptyTitle?: React.ReactNode;
  emptyDescription?: React.ReactNode;
  emptyAction?: React.ReactNode;
  emptyState?: React.ReactNode;
  pagination?: DataTablePagination;
  onRowClick?: (row: TData) => void;
  onRowDoubleClick?: (row: TData) => void;
  className?: string;
  caption?: string;
}

function defaultGetRowId<TData>(row: TData, index: number): string {
  if (typeof row === 'object' && row !== null && 'id' in row) {
    const idVal = (row as { id?: unknown }).id;
    if (typeof idVal === 'string' || typeof idVal === 'number') {
      return String(idVal);
    }
  }
  return String(index);
}

function defaultCompareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') {
    return a - b;
  }
  if (typeof a === 'boolean' && typeof b === 'boolean') {
    return Number(a) - Number(b);
  }
  return String(a).localeCompare(String(b), 'vi', { numeric: true, sensitivity: 'base' });
}

export function DataTable<TData>({
  columns,
  data,
  getRowId = defaultGetRowId,
  sort,
  defaultSort = null,
  onSortChange,
  manualSorting = false,
  stickyHeader = false,
  stickyFirstColumn = true,
  stickyActionsColumn = true,
  maxHeight,
  selectable = false,
  selectedRowIds,
  defaultSelectedRowIds = [],
  onSelectedRowIdsChange,
  dense = false,
  loading = false,
  loadingRows = 5,
  emptyTitle = 'Không có dữ liệu',
  emptyDescription = 'Thử thay đổi bộ lọc hoặc tạo mới bản ghi.',
  emptyAction,
  emptyState,
  pagination,
  onRowClick,
  onRowDoubleClick,
  className,
  caption,
}: DataTableProps<TData>) {
  const isSortControlled = sort !== undefined;
  const [uncontrolledSort, setUncontrolledSort] = React.useState<DataTableSort | null>(defaultSort);
  const activeSort = isSortControlled ? sort : uncontrolledSort;

  const isSelectionControlled = selectedRowIds !== undefined;
  const [uncontrolledSelection, setUncontrolledSelection] =
    React.useState<readonly string[]>(defaultSelectedRowIds);
  const currentSelectedIds = isSelectionControlled ? selectedRowIds : uncontrolledSelection;

  const selectedSet = React.useMemo(() => new Set(currentSelectedIds), [currentSelectedIds]);

  const setSort = (next: DataTableSort | null) => {
    if (!isSortControlled) setUncontrolledSort(next);
    onSortChange?.(next);
  };

  const setSelection = (nextIds: string[]) => {
    if (!isSelectionControlled) setUncontrolledSelection(nextIds);
    onSelectedRowIdsChange?.(nextIds);
  };

  const handleHeaderSortClick = (columnId: string) => {
    if (activeSort?.columnId !== columnId) {
      setSort({ columnId, direction: 'asc' });
    } else if (activeSort.direction === 'asc') {
      setSort({ columnId, direction: 'desc' });
    } else {
      setSort(null);
    }
  };

  const sortedData = React.useMemo(() => {
    if (manualSorting || !activeSort) {
      return data;
    }
    const targetCol = columns.find((c) => c.id === activeSort.columnId);
    if (!targetCol) {
      return data;
    }
    const copy = [...data];
    copy.sort((a, b) => {
      let result: number;
      if (targetCol.sortFn) {
        result = targetCol.sortFn(a, b);
      } else {
        const valA = targetCol.accessorFn
          ? targetCol.accessorFn(a)
          : targetCol.accessorKey
            ? a[targetCol.accessorKey]
            : undefined;
        const valB = targetCol.accessorFn
          ? targetCol.accessorFn(b)
          : targetCol.accessorKey
            ? b[targetCol.accessorKey]
            : undefined;
        result = defaultCompareValues(valA, valB);
      }
      return activeSort.direction === 'asc' ? result : -result;
    });
    return copy;
  }, [data, columns, activeSort, manualSorting]);

  const visibleRowIds = React.useMemo(
    () => sortedData.map((row, index) => getRowId(row, index)),
    [sortedData, getRowId],
  );

  const selectedVisibleCount = visibleRowIds.filter((id) => selectedSet.has(id)).length;
  const allVisibleSelected =
    visibleRowIds.length > 0 && selectedVisibleCount === visibleRowIds.length;
  const someVisibleSelected =
    selectedVisibleCount > 0 && selectedVisibleCount < visibleRowIds.length;

  const toggleAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleRowIds);
      setSelection(currentSelectedIds.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...currentSelectedIds, ...visibleRowIds]);
      setSelection(Array.from(merged));
    }
  };

  const toggleOneRow = (rowId: string) => {
    if (selectedSet.has(rowId)) {
      setSelection(currentSelectedIds.filter((id) => id !== rowId));
    } else {
      setSelection([...currentSelectedIds, rowId]);
    }
  };

  const resolveSticky = (col: DataTableColumn<TData>, colIdx: number, explicitClassName?: string) => {
    const pinnable = !explicitClassName?.includes('sticky') && columns.length > 2;
    return {
      left:
        pinnable && (col.sticky === 'left' || (stickyFirstColumn && !selectable && colIdx === 0)),
      right: pinnable && (col.sticky === 'right' || (stickyActionsColumn && col.id === 'actions')),
    };
  };

  const cellPadding = dense ? 'px-2.5 py-1.5 text-[var(--text-sm)]' : 'px-3 py-2.5 text-[var(--text-base)]';
  const headerPadding = dense ? 'px-2.5 py-2 text-xs' : 'px-3 py-2.5 text-xs';

  const totalPages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.pageSize)) : 1;
  const startItem = pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.pageSize + 1 : 0;
  const endItem = pagination ? Math.min(pagination.total, pagination.page * pagination.pageSize) : 0;

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] shadow-[var(--shadow-xs)]',
        className,
      )}
    >
      <div
        className="w-full overflow-auto"
        style={maxHeight !== undefined ? { maxHeight } : undefined}
      >
        <table className="w-full border-collapse text-left">
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead>
            <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]">
              {selectable ? (
                <th
                  scope="col"
                  className={cn(
                    'w-10 text-center font-semibold text-[var(--color-text-secondary)]',
                    headerPadding,
                    'sticky left-0 z-[calc(var(--z-sticky)+1)] bg-[var(--color-surface-muted)] shadow-[inset_-1px_0_0_var(--color-border-subtle),inset_0_-1px_0_var(--color-border)]',
                    stickyHeader && 'top-0',
                  )}
                >
                  <Checkbox
                    aria-label="Chọn tất cả dòng hiện tại"
                    checked={allVisibleSelected ? true : someVisibleSelected ? 'indeterminate' : false}
                    onCheckedChange={toggleAllVisible}
                    disabled={loading || visibleRowIds.length === 0}
                  />
                </th>
              ) : null}

              {columns.map((col, colIdx) => {
                const isSorted = activeSort?.columnId === col.id;
                const ariaSort = col.sortable
                  ? isSorted
                    ? activeSort.direction === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                  : undefined;
                const { left: isStickyLeft, right: isStickyRight } = resolveSticky(
                  col,
                  colIdx,
                  col.headerClassName,
                );

                return (
                  <th
                    key={col.id}
                    scope="col"
                    aria-sort={ariaSort}
                    style={col.width !== undefined ? { width: col.width } : undefined}
                    className={cn(
                      'font-semibold uppercase tracking-wide text-[var(--color-text-secondary)] whitespace-nowrap select-none',
                      headerPadding,
                      col.align === 'right' && 'text-right',
                      col.align === 'center' && 'text-center',
                      stickyHeader && 'sticky top-0 z-[var(--z-sticky)] bg-[var(--color-surface-muted)] shadow-[inset_0_-1px_0_var(--color-border)]',
                      isStickyLeft &&
                        'sticky left-0 z-[calc(var(--z-sticky)+1)] bg-[var(--color-surface-muted)] shadow-[inset_-1px_0_0_var(--color-border-subtle),inset_0_-1px_0_var(--color-border)]',
                      isStickyRight &&
                        'sticky -right-px z-[calc(var(--z-sticky)+1)] bg-[var(--color-surface-muted)] shadow-[inset_1px_0_0_var(--color-border-subtle),inset_0_-1px_0_var(--color-border)]',
                      col.headerClassName,
                    )}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => handleHeaderSortClick(col.id)}
                        className={cn(
                          'inline-flex max-xl:min-h-[44px] items-center gap-1 rounded-[var(--radius-xs)] font-semibold uppercase tracking-wide text-[var(--color-text-secondary)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] cursor-pointer',
                          col.align === 'right' && 'flex-row-reverse',
                        )}
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          activeSort.direction === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-[var(--color-brand)]" aria-hidden="true" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 text-[var(--color-brand)]" aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown className="h-3.5 w-3.5 opacity-45" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-[var(--color-border-subtle)]">
            {loading ? (
              Array.from({ length: loadingRows }).map((_, rIdx) => (
                <tr key={`skeleton-${rIdx}`}>
                  {selectable ? (
                    <td className={cellPadding}>
                      <Skeleton className="mx-auto h-4 w-4" />
                    </td>
                  ) : null}
                  {columns.map((col) => (
                    <td key={col.id} className={cellPadding}>
                      <Skeleton variant="text" className="h-4 w-4/5" />
                    </td>
                  ))}
                </tr>
              ))
            ) : sortedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (selectable ? 1 : 0)} className="p-4">
                  {emptyState ?? (
                    <EmptyState
                      title={emptyTitle}
                      description={emptyDescription}
                      action={emptyAction}
                    />
                  )}
                </td>
              </tr>
            ) : (
              sortedData.map((row, rowIndex) => {
                const rowId = getRowId(row, rowIndex);
                const isSelected = selectedSet.has(rowId);

                return (
                  <tr
                    key={rowId}
                    data-selected={isSelected || undefined}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    onDoubleClick={onRowDoubleClick ? () => onRowDoubleClick(row) : undefined}
                    className={cn(
                      'group/row transition-colors',
                      isSelected
                        ? 'bg-[var(--color-brand-50)]'
                        : 'hover:bg-[var(--color-surface-hover)]',
                      (onRowClick || onRowDoubleClick) && 'cursor-pointer',
                    )}
                  >
                    {selectable ? (
                      <td
                        className={cn(
                          'sticky left-0 z-10 w-10 text-center shadow-[inset_-1px_0_0_var(--color-border-subtle)]',
                          isSelected
                            ? 'bg-[var(--color-brand-50)]'
                            : 'bg-[var(--color-surface)] group-hover/row:bg-[var(--color-surface-hover)]',
                          cellPadding,
                        )}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Checkbox
                          aria-label={`Chọn dòng ${rowId}`}
                          checked={isSelected}
                          onCheckedChange={() => toggleOneRow(rowId)}
                        />
                      </td>
                    ) : null}

                    {columns.map((col, colIdx) => {
                      let content: React.ReactNode = null;
                      if (col.cell) {
                        content = col.cell(row, rowIndex);
                      } else if (col.accessorFn) {
                        content = col.accessorFn(row);
                      } else if (col.accessorKey) {
                        const rawVal = row[col.accessorKey];
                        content = rawVal === null || rawVal === undefined ? '—' : String(rawVal);
                      }

                      const { left: isStickyLeft, right: isStickyRight } = resolveSticky(
                        col,
                        colIdx,
                        col.cellClassName,
                      );

                      return (
                        <td
                          key={col.id}
                          className={cn(
                            'text-[var(--color-text)] align-middle',
                            cellPadding,
                            isStickyLeft &&
                              (isSelected
                                ? 'sticky left-0 z-10 bg-[var(--color-brand-50)] shadow-[inset_-1px_0_0_var(--color-border-subtle)]'
                                : 'sticky left-0 z-10 bg-[var(--color-surface)] group-hover/row:bg-[var(--color-surface-hover)] shadow-[inset_-1px_0_0_var(--color-border-subtle)]'),
                            isStickyRight &&
                              (isSelected
                                ? 'sticky -right-px z-10 bg-[var(--color-brand-50)] shadow-[inset_1px_0_0_var(--color-border-subtle)]'
                                : 'sticky -right-px z-10 bg-[var(--color-surface)] group-hover/row:bg-[var(--color-surface-hover)] shadow-[inset_1px_0_0_var(--color-border-subtle)]'),
                            col.align === 'right' && 'text-right tabular-nums',
                            col.align === 'center' && 'text-center',
                            col.cellClassName,
                          )}
                        >
                          {content}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {pagination ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3.5 py-2 text-[var(--text-sm)] text-[var(--color-text-secondary)]">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              Hiển thị <strong>{startItem}</strong>–<strong>{endItem}</strong> /{' '}
              <strong>{pagination.total}</strong>
            </span>
            {pagination.onPageSizeChange && pagination.pageSizeOptions ? (
              <label className="inline-flex items-center gap-1.5 text-xs">
                <span>Số dòng:</span>
                <select
                  aria-label="Số dòng mỗi trang"
                  value={pagination.pageSize}
                  onChange={(e) =>
                    pagination.onPageSizeChange?.(Number.parseInt(e.target.value, 10))
                  }
                  className="h-7 max-xl:min-h-[44px] rounded-[var(--radius-xs)] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-1.5 text-xs"
                >
                  {pagination.pageSizeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="xs"
              disabled={pagination.page <= 1}
              onClick={() => pagination.onPageChange(pagination.page - 1)}
              leftIcon={<ChevronLeft className="h-3.5 w-3.5" />}
            >
              Trước
            </Button>
            <span className="px-2 font-[var(--font-mono)] text-xs tabular-nums">
              Trang {pagination.page} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="xs"
              disabled={pagination.page >= totalPages}
              onClick={() => pagination.onPageChange(pagination.page + 1)}
              rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
            >
              Sau
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
