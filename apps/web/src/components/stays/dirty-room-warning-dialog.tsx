'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { HousekeepingStatus } from '@tpn/contracts';
import {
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
import { AlertTriangle } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';

export interface DirtyRoomSummary {
  roomNumber: string;
  roomClassCode: string;
  hkStatus: HousekeepingStatus;
}

export interface DirtyRoomWarningDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dirtyRooms: readonly DirtyRoomSummary[];
  loading?: boolean;
  onConfirm: () => void;
}

export function DirtyRoomWarningDialog({
  open,
  onOpenChange,
  dirtyRooms,
  loading = false,
  onConfirm,
}: DirtyRoomWarningDialogProps) {
  const tStays = useTranslations('stays.common');
  const tCommon = useTranslations('common');
  const { locale } = useAppLocale();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="sm"
        closeLabel={tCommon('close')}
        data-testid="dirty-room-warning-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[var(--color-warning-700)]">
            <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>{tStays('dirtyWarningTitle')}</span>
          </DialogTitle>
          <DialogDescription>{tStays('dirtyWarningDesc')}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ul className="space-y-1.5">
            {dirtyRooms.map((rm) => (
              <li
                key={`${rm.roomNumber}-${rm.roomClassCode}`}
                className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-2 text-[var(--text-sm)]"
              >
                <span className="font-semibold text-[var(--color-text)]">
                  {rm.roomNumber} ({rm.roomClassCode})
                </span>
                <HousekeepingBadge status={rm.hkStatus} locale={locale} size="sm" />
              </li>
            ))}
          </ul>
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
            data-testid="dirty-warning-cancel"
          >
            {tCommon('cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={loading}
            onClick={onConfirm}
            data-testid="dirty-warning-confirm"
          >
            {tStays('dirtyWarningConfirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
