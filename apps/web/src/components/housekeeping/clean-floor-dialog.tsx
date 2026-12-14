'use client';

import { useTranslations } from 'next-intl';
import {
  Badge,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  HousekeepingBadge,
} from '@tpn/ui';
import { AlertTriangle, Sparkles } from 'lucide-react';
import type { HousekeepingFloorGroup } from './housekeeping-helpers';

export interface CleanFloorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  floorGroup: HousekeepingFloorGroup | null;
  floorLabel: string;
  locale: 'vi' | 'en';
  isPending: boolean;
  error?: string | null;
  onConfirm: (floor: number) => void;
}

export function CleanFloorDialog({
  open,
  onOpenChange,
  floorGroup,
  floorLabel,
  locale,
  isPending,
  error = null,
  onConfirm,
}: CleanFloorDialogProps) {
  const t = useTranslations('housekeeping');
  const tCommon = useTranslations('common');

  if (!floorGroup) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" closeLabel={tCommon('close')} data-testid="clean-floor-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--color-success-600)]" aria-hidden="true" />
            <span>{t('cleanFloorDialog.title', { floorLabel })}</span>
          </DialogTitle>
          <DialogDescription>{t('cleanFloorDialog.description')}</DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4 text-[var(--text-sm)]">
          {error ? (
            <div
              role="alert"
              data-testid="clean-floor-error"
              className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3 text-xs text-[var(--color-danger-800)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-danger-600)]" aria-hidden="true" />
              <span className="font-medium">{error}</span>
            </div>
          ) : null}

          <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--hk-clean-border)] bg-[var(--hk-clean-bg)] p-3">
            <div className="font-semibold text-[var(--hk-clean-fg)]">
              {floorGroup.cleanableRooms.length > 0
                ? t('cleanFloorDialog.willChangeTitle', { count: floorGroup.cleanableRooms.length })
                : t('cleanFloorDialog.noneWillChange')}
            </div>
            {floorGroup.cleanableRooms.length > 0 ? (
              <div className="flex flex-wrap gap-1.5" data-testid="clean-floor-target-rooms">
                {floorGroup.cleanableRooms.map((room) => (
                  <span
                    key={room.roomId}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs font-medium"
                  >
                    <span className="font-[var(--font-mono)] font-bold">{room.number}</span>
                    <HousekeepingBadge status={room.hkStatus} locale={locale} size="sm" />
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          {floorGroup.lockedRooms.length > 0 ? (
            <div
              data-testid="clean-floor-untouched-rooms"
              className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3"
            >
              <div className="text-xs font-semibold text-[var(--color-text-secondary)]">
                {t('cleanFloorDialog.untouchedTitle', { count: floorGroup.lockedRooms.length })}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {floorGroup.lockedRooms.map((room) => (
                  <span
                    key={room.roomId}
                    className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-2 py-1 text-xs"
                  >
                    <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
                      {room.number}
                    </Badge>
                    <HousekeepingBadge status={room.hkStatus} locale={locale} size="sm" />
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            {tCommon('cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            className="min-h-[44px]"
            loading={isPending}
            disabled={floorGroup.cleanableRooms.length === 0 || isPending}
            data-testid="clean-floor-confirm-btn"
            onClick={() => onConfirm(floorGroup.floor)}
          >
            {t('cleanFloorDialog.confirmBtn', { count: floorGroup.cleanableRooms.length })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
