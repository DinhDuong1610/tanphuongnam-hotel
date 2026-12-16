'use client';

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
import { FileText, Puzzle } from 'lucide-react';

export function ExtensionInstallDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations('portalSync.installDialog');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" data-testid="extension-install-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Puzzle className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('title')}</span>
          </DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-3 text-sm text-[var(--color-text)]">
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3">
            <p className="font-semibold">{t('step1Title')}</p>
            <p className="mt-1 text-[var(--color-text-secondary)]">{t('step1Body')}</p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3">
            <p className="font-semibold">{t('step2Title')}</p>
            <p className="mt-1 text-[var(--color-text-secondary)]">{t('step2Body')}</p>
          </div>
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3">
            <p className="font-semibold">{t('step3Title')}</p>
            <p className="mt-1 text-[var(--color-text-secondary)]">{t('step3Body')}</p>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="font-[var(--font-mono)]">{t('readmeNote')}</span>
          </p>
        </DialogBody>

        <DialogFooter>
          <Button type="button" variant="primary" size="sm" onClick={() => onOpenChange(false)}>
            {t('close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
