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
  FormField,
  Textarea,
} from '@tpn/ui';
import { AlertCircle } from 'lucide-react';

export interface FinanceCancelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  loading?: boolean;
  errorMessage?: string | null;
  testId?: string;
  onConfirm: (reason: string) => void | Promise<void>;
}

function FinanceCancelDialogBody({
  onOpenChange,
  title,
  description,
  confirmLabel,
  reasonLabel,
  reasonPlaceholder,
  loading = false,
  errorMessage = null,
  testId = 'finance-cancel-dialog',
  onConfirm,
}: Omit<FinanceCancelDialogProps, 'open'>) {
  const t = useTranslations('finance.common');
  const tCommon = useTranslations('common');
  const [reason, setReason] = React.useState('');
  const [localError, setLocalError] = React.useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setLocalError(t('reasonRequired'));
      return;
    }
    setLocalError(null);
    await onConfirm(trimmed);
  };

  const activeError = localError ?? errorMessage;

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      <DialogBody className="space-y-3">
        {activeError ? (
          <div
            role="alert"
            data-testid={`${testId}-error`}
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-xs font-medium text-[var(--color-danger-700)]"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{activeError}</span>
          </div>
        ) : null}

        <FormField
          label={reasonLabel ?? t('cancelReasonLabel')}
          required
          htmlFor={`${testId}-reason`}
        >
          <Textarea
            id={`${testId}-reason`}
            data-testid={`${testId}-reason`}
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              if (localError) setLocalError(null);
            }}
            placeholder={reasonPlaceholder ?? t('cancelReasonPlaceholder')}
          />
        </FormField>
      </DialogBody>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={loading}
          onClick={() => onOpenChange(false)}
        >
          {tCommon('cancel')}
        </Button>
        <Button
          type="submit"
          variant="danger"
          loading={loading}
          data-testid={`${testId}-confirm`}
        >
          {confirmLabel ?? t('confirmCancel')}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function FinanceCancelDialog({
  open,
  onOpenChange,
  loading = false,
  testId = 'finance-cancel-dialog',
  ...bodyProps
}: FinanceCancelDialogProps) {
  const tCommon = useTranslations('common');

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!loading) onOpenChange(next);
      }}
    >
      <DialogContent size="sm" closeLabel={tCommon('close')} data-testid={testId}>
        {open ? (
          <FinanceCancelDialogBody
            key={bodyProps.title}
            onOpenChange={onOpenChange}
            loading={loading}
            testId={testId}
            {...bodyProps}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
