'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@tpn/ui';
import { RotateCcw } from 'lucide-react';

export type StayRestoreMode = 'restore' | 'revert' | 'bulk-restore';

export interface StayRestoreConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: StayRestoreMode;
  roomLabel?: string;
  reservationCode?: string;
  count?: number;
  loading?: boolean;
  onConfirm: () => void;
}

export function StayRestoreConfirmDialog({
  open,
  onOpenChange,
  mode,
  roomLabel = '—',
  reservationCode = '—',
  count = 0,
  loading = false,
  onConfirm,
}: StayRestoreConfirmDialogProps) {
  const tStays = useTranslations('stays.common');
  const tCommon = useTranslations('common');

  const title =
    mode === 'restore'
      ? tStays('restoreTitle')
      : mode === 'revert'
        ? tStays('revertTitle')
        : tStays('bulkRestoreTitle');

  const description =
    mode === 'restore'
      ? tStays('restoreDesc', { room: roomLabel, code: reservationCode })
      : mode === 'revert'
        ? tStays('revertDesc', { room: roomLabel, code: reservationCode })
        : tStays('bulkRestoreDesc', { count });

  const confirmText =
    mode === 'restore'
      ? tStays('restoreConfirm')
      : mode === 'revert'
        ? tStays('revertConfirm')
        : tStays('bulkRestoreConfirm', { count });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="sm"
        closeLabel={tCommon('close')}
        data-testid="stay-restore-confirm-dialog"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{title}</span>
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogBody className="hidden" />
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
            data-testid="stay-restore-cancel"
          >
            {tCommon('cancel')}
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={loading}
            onClick={onConfirm}
            data-testid="stay-restore-confirm"
          >
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
