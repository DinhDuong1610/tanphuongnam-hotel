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
import { Printer } from 'lucide-react';

export interface PrintPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  toolbar?: React.ReactNode;
  children: React.ReactNode;
  testId?: string;
}

export function PrintPreviewDialog({
  open,
  onOpenChange,
  title,
  description,
  toolbar,
  children,
  testId = 'print-preview-dialog',
}: PrintPreviewDialogProps) {
  const t = useTranslations('finance.common');
  const tCommon = useTranslations('common');

  React.useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    document.body.setAttribute('data-tpn-print-active', 'true');
    return () => {
      document.body.removeAttribute('data-tpn-print-active');
    };
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="xl"
        closeLabel={tCommon('close')}
        data-tpn-print-dialog="true"
        data-testid={testId}
        className="max-w-4xl"
      >
        <DialogHeader data-print-hidden="true">
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>

        {toolbar ? (
          <div
            data-print-hidden="true"
            className="border-b border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-5 py-2.5"
          >
            {toolbar}
          </div>
        ) : null}

        <DialogBody
          data-tpn-print-body="true"
          className="bg-slate-100/70 p-4 sm:p-6 print:bg-white print:p-0"
        >
          <div className="tpn-print-sheet mx-auto max-w-[210mm] rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white p-6 text-slate-900 shadow-[var(--shadow-sm)] sm:p-8">
            {children}
          </div>
        </DialogBody>

        <DialogFooter data-print-hidden="true">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            data-testid={`${testId}-close`}
          >
            {tCommon('close')}
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => window.print()}
            leftIcon={<Printer className="h-4 w-4" aria-hidden="true" />}
            data-testid={`${testId}-print-btn`}
          >
            {t('printA4')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
