'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import type { ReservationRoom } from '@tpn/contracts';
import { Spinner } from '@tpn/ui';
import { AlertCircle } from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  formatApiErrorMessage,
  reservationsApi,
  useRegistrationCardHtml,
} from '@/lib/api';
import { PrintPreviewDialog } from '@/components/finance/print-preview-dialog';

export interface RegistrationCardPrintDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reservationCode: string;
  slot: ReservationRoom | null;
}

export function RegistrationCardPrintDialog({
  open,
  onOpenChange,
  reservationCode,
  slot,
}: RegistrationCardPrintDialogProps) {
  const t = useTranslations('reservations.detail.registrationCard');
  const tErrors = useTranslations('apiErrors');
  const tRoot = useTranslations('common');
  const { locale } = useAppLocale();

  const htmlQuery = useRegistrationCardHtml(slot?.id ?? '', {
    enabled: open && Boolean(slot?.id),
  });

  const roomLabel = slot?.roomNumber ?? slot?.roomClassCode ?? '—';
  const serverHtmlUrl = slot ? reservationsApi.registrationCardHtmlUrl(slot.id) : null;

  return (
    <PrintPreviewDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('title', { code: reservationCode, room: roomLabel })}
      description={t('description')}
      serverHtml={htmlQuery.data ?? null}
      serverHtmlUrl={serverHtmlUrl}
      iframeTestId="registration-card-print-iframe"
      testId="registration-card-print-dialog"
    >
      {htmlQuery.isLoading ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center gap-2">
          <Spinner size="md" />
          <span className="text-xs text-slate-500">{tRoot('loading')}</span>
        </div>
      ) : (
        <div
          role="alert"
          data-testid="registration-card-print-error"
          className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2.5 text-sm font-medium text-[var(--color-danger-700)]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            {htmlQuery.isError
              ? formatApiErrorMessage(htmlQuery.error, tErrors, { context: 'stay', locale })
              : t('notFound')}
          </span>
        </div>
      )}
    </PrintPreviewDialog>
  );
}
