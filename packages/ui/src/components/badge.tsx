import type * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import type { BoardStatus, HousekeepingStatus } from '@tpn/contracts';
import { cn } from '../lib/cn.js';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-[var(--radius-full)] border font-medium whitespace-nowrap select-none',
  {
    variants: {
      variant: {
        default: 'border-[var(--color-border)] bg-[var(--color-surface-subtle)] text-[var(--color-text-secondary)]',
        brand: 'border-[var(--color-brand-200)] bg-[var(--color-brand-50)] text-[var(--color-brand-700)]',
        success: 'border-[var(--color-success-200)] bg-[var(--color-success-50)] text-[var(--color-success-700)]',
        warning: 'border-[var(--color-warning-200)] bg-[var(--color-warning-50)] text-[var(--color-warning-700)]',
        danger: 'border-[var(--color-danger-200)] bg-[var(--color-danger-50)] text-[var(--color-danger-700)]',
        info: 'border-[var(--color-info-200)] bg-[var(--color-info-50)] text-[var(--color-info-700)]',
        outline: 'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text)]',
      },
      size: {
        sm: 'px-2 py-0.5 text-[11px] leading-tight',
        md: 'px-2.5 py-0.5 text-xs leading-snug',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, size, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, size }), className)} {...props} />;
}

/* ---------- StatusBadge (11 BoardStatus values + EMPTY, legacy PMS legend) ---------- */
export type BoardStatusOrEmpty = BoardStatus | 'EMPTY';

export interface BoardStatusMeta {
  status: BoardStatusOrEmpty;
  labelVi: string;
  labelEn: string;
  colorClass: string;
  dotClass: string;
}

export const BOARD_STATUS_META: Record<BoardStatusOrEmpty, BoardStatusMeta> = {
  CONFIRMED: {
    status: 'CONFIRMED',
    labelVi: 'Đã xác nhận',
    labelEn: 'Confirmed',
    colorClass:
      'bg-[var(--status-confirmed-bg)] border-[var(--status-confirmed-border)] text-[var(--status-confirmed-fg)]',
    dotClass: 'bg-[var(--status-confirmed-dot)]',
  },
  TENTATIVE: {
    status: 'TENTATIVE',
    labelVi: 'Chờ xác nhận',
    labelEn: 'Tentative',
    colorClass:
      'border-dashed bg-[var(--status-tentative-bg)] border-[var(--status-tentative-border)] text-[var(--status-tentative-fg)]',
    dotClass: 'bg-[var(--status-tentative-dot)]',
  },
  DEPOSITED: {
    status: 'DEPOSITED',
    labelVi: 'Đã đặt cọc',
    labelEn: 'Deposited',
    colorClass:
      'bg-[var(--status-deposited-bg)] border-[var(--status-deposited-border)] text-[var(--status-deposited-fg)]',
    dotClass: 'bg-[var(--status-deposited-dot)]',
  },
  EXP_ARRIVAL: {
    status: 'EXP_ARRIVAL',
    labelVi: 'Dự kiến đến',
    labelEn: 'Exp Arrival',
    colorClass:
      'bg-[var(--status-exp-arrival-bg)] border-[var(--status-exp-arrival-border)] text-[var(--status-exp-arrival-fg)]',
    dotClass: 'bg-[var(--status-exp-arrival-dot)]',
  },
  NO_SHOW: {
    status: 'NO_SHOW',
    labelVi: 'Không đến (No show)',
    labelEn: 'No show',
    colorClass:
      'bg-[var(--status-no-show-bg)] border-[var(--status-no-show-border)] text-[var(--status-no-show-fg)]',
    dotClass: 'bg-[var(--status-no-show-dot)]',
  },
  FOC: {
    status: 'FOC',
    labelVi: 'Miễn phí (F.O.C)',
    labelEn: 'F.O.C',
    colorClass:
      'bg-[var(--status-foc-bg)] border-[var(--status-foc-border)] text-[var(--status-foc-fg)]',
    dotClass: 'bg-[var(--status-foc-dot)]',
  },
  IN_HOUSE: {
    status: 'IN_HOUSE',
    labelVi: 'Đang ở',
    labelEn: 'In house',
    colorClass:
      'bg-[var(--status-in-house-bg)] border-[var(--status-in-house-border)] text-[var(--status-in-house-fg)]',
    dotClass: 'bg-[var(--status-in-house-dot)]',
  },
  EXP_DEPARTURE: {
    status: 'EXP_DEPARTURE',
    labelVi: 'Dự kiến đi',
    labelEn: 'Exp Departure',
    colorClass:
      'bg-[var(--status-exp-departure-bg)] border-[var(--status-exp-departure-border)] text-[var(--status-exp-departure-fg)]',
    dotClass: 'bg-[var(--status-exp-departure-dot)]',
  },
  CHECKED_OUT: {
    status: 'CHECKED_OUT',
    labelVi: 'Đã trả phòng',
    labelEn: 'Checked Out',
    colorClass:
      'bg-[var(--status-checked-out-bg)] border-[var(--status-checked-out-border)] text-[var(--status-checked-out-fg)]',
    dotClass: 'bg-[var(--status-checked-out-dot)]',
  },
  LATE_CHECKED_OUT: {
    status: 'LATE_CHECKED_OUT',
    labelVi: 'Trả phòng muộn',
    labelEn: 'Late checked out',
    colorClass:
      'bg-[var(--status-late-checked-out-bg)] border-[var(--status-late-checked-out-border)] text-[var(--status-late-checked-out-fg)]',
    dotClass: 'bg-[var(--status-late-checked-out-dot)]',
  },
  LOCK: {
    status: 'LOCK',
    labelVi: 'Khóa phòng',
    labelEn: 'Lock',
    colorClass:
      'bg-[var(--status-lock-bg)] border-[var(--status-lock-border)] text-[var(--status-lock-fg)]',
    dotClass: 'bg-[var(--status-lock-dot)]',
  },
  EMPTY: {
    status: 'EMPTY',
    labelVi: 'Phòng trống',
    labelEn: 'Empty',
    colorClass:
      'bg-[var(--status-empty-bg)] border-[var(--status-empty-border)] text-[var(--status-empty-fg)]',
    dotClass: 'bg-[var(--status-empty-dot)] border border-[var(--color-border-strong)]',
  },
};

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: BoardStatusOrEmpty;
  count?: number;
  locale?: 'vi' | 'en';
  showDot?: boolean;
  size?: 'sm' | 'md';
}

export function StatusBadge({
  status,
  count,
  locale = 'vi',
  showDot = true,
  size = 'md',
  className,
  children,
  ...props
}: StatusBadgeProps) {
  const meta = BOARD_STATUS_META[status];
  const label = children ?? (locale === 'en' ? meta.labelEn : meta.labelVi);

  return (
    <span
      data-status={status}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border font-semibold whitespace-nowrap select-none',
        size === 'sm' ? 'px-2 py-0.5 text-[11px] leading-tight' : 'px-2.5 py-1 text-xs leading-tight',
        meta.colorClass,
        className,
      )}
      {...props}
    >
      {showDot ? (
        <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', meta.dotClass)} />
      ) : null}
      <span>{label}</span>
      {count !== undefined ? (
        <span className="ml-0.5 rounded-[var(--radius-xs)] bg-black/10 px-1 py-0.2 font-[var(--font-mono)] text-[11px] tabular-nums">
          {count}
        </span>
      ) : null}
    </span>
  );
}

/* ---------- HousekeepingBadge ---------- */
export interface HousekeepingStatusMeta {
  status: HousekeepingStatus;
  labelVi: string;
  labelEn: string;
  colorClass: string;
}

export const HOUSEKEEPING_STATUS_META: Record<HousekeepingStatus, HousekeepingStatusMeta> = {
  CLEAN: {
    status: 'CLEAN',
    labelVi: 'Sạch',
    labelEn: 'Clean',
    colorClass: 'bg-[var(--hk-clean-bg)] border-[var(--hk-clean-border)] text-[var(--hk-clean-fg)]',
  },
  DIRTY: {
    status: 'DIRTY',
    labelVi: 'Bẩn',
    labelEn: 'Dirty',
    colorClass: 'bg-[var(--hk-dirty-bg)] border-[var(--hk-dirty-border)] text-[var(--hk-dirty-fg)]',
  },
  CLEANING: {
    status: 'CLEANING',
    labelVi: 'Đang dọn',
    labelEn: 'Cleaning',
    colorClass:
      'bg-[var(--hk-cleaning-bg)] border-[var(--hk-cleaning-border)] text-[var(--hk-cleaning-fg)]',
  },
  OUT_OF_ORDER: {
    status: 'OUT_OF_ORDER',
    labelVi: 'Không kinh doanh',
    labelEn: 'Out of order',
    colorClass:
      'bg-[var(--hk-out-of-order-bg)] border-[var(--hk-out-of-order-border)] text-[var(--hk-out-of-order-fg)]',
  },
  REPAIR: {
    status: 'REPAIR',
    labelVi: 'Sửa chữa',
    labelEn: 'Repair',
    colorClass:
      'bg-[var(--hk-repair-bg)] border-[var(--hk-repair-border)] text-[var(--hk-repair-fg)]',
  },
  LOCKED: {
    status: 'LOCKED',
    labelVi: 'Khóa phòng',
    labelEn: 'Locked',
    colorClass:
      'bg-[var(--hk-locked-bg)] border-[var(--hk-locked-border)] text-[var(--hk-locked-fg)]',
  },
};

export interface HousekeepingBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  status: HousekeepingStatus;
  locale?: 'vi' | 'en';
  size?: 'sm' | 'md';
}

export function HousekeepingBadge({
  status,
  locale = 'vi',
  size = 'md',
  className,
  children,
  ...props
}: HousekeepingBadgeProps) {
  const meta = HOUSEKEEPING_STATUS_META[status];
  const label = children ?? (locale === 'en' ? meta.labelEn : meta.labelVi);

  return (
    <span
      data-hk-status={status}
      className={cn(
        'inline-flex items-center rounded-[var(--radius-sm)] border font-medium whitespace-nowrap select-none',
        size === 'sm' ? 'px-1.5 py-0.5 text-[11px] leading-tight' : 'px-2 py-0.5 text-xs leading-snug',
        meta.colorClass,
        className,
      )}
      {...props}
    >
      {label}
    </span>
  );
}
