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
import { AlertTriangle, ExternalLink, Printer } from 'lucide-react';

export interface PrintPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  toolbar?: React.ReactNode;
  children?: React.ReactNode;
  testId?: string;
  serverHtml?: string | null;
  serverHtmlUrl?: string | null;
  pdfUrl?: string | null;
  landscape?: boolean;
  iframeTestId?: string;
}

export function PrintPreviewDialog({
  open,
  onOpenChange,
  title,
  description,
  toolbar,
  children,
  testId = 'print-preview-dialog',
  serverHtml = null,
  serverHtmlUrl = null,
  pdfUrl = null,
  landscape = false,
  iframeTestId,
}: PrintPreviewDialogProps) {
  const t = useTranslations('finance.common');
  const tCommon = useTranslations('common');
  const iframeRef = React.useRef<HTMLIFrameElement | null>(null);
  const [popupBlocked, setPopupBlocked] = React.useState(false);

  React.useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    document.body.setAttribute('data-tpn-print-active', 'true');
    return () => {
      document.body.removeAttribute('data-tpn-print-active');
    };
  }, [open]);

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setPopupBlocked(false);
    }
    onOpenChange(nextOpen);
  };

  const openUrlInNewTab = (url: string): Window | null => {
    if (typeof window === 'undefined') return null;
    // Do not pass noopener/noreferrer in features: those force window.open to return null.
    const opened = window.open(url, '_blank');
    if (!opened) {
      setPopupBlocked(true);
      return null;
    }
    try {
      opened.opener = null;
    } catch {
      // Ignore read-only opener restrictions
    }
    setPopupBlocked(false);
    return opened;
  };

  const handleOpenNewTab = () => {
    if (typeof window === 'undefined') return;
    if (pdfUrl) {
      openUrlInNewTab(pdfUrl);
      return;
    }
    if (serverHtml) {
      const blobUrl = URL.createObjectURL(new Blob([serverHtml], { type: 'text/html;charset=utf-8' }));
      const opened = openUrlInNewTab(blobUrl);
      if (opened) {
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
      } else {
        URL.revokeObjectURL(blobUrl);
      }
      return;
    }
    if (serverHtmlUrl) {
      openUrlInNewTab(serverHtmlUrl);
    }
  };

  const handlePrint = () => {
    if (pdfUrl) {
      try {
        if (iframeRef.current?.contentWindow) {
          iframeRef.current.contentWindow.focus();
          iframeRef.current.contentWindow.print();
          return;
        }
      } catch {
        // Fallback when PDF viewer plugin restricts scripted iframe print
      }
      openUrlInNewTab(pdfUrl);
      return;
    }
    if (serverHtml && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.focus();
      iframeRef.current.contentWindow.print();
      return;
    }
    window.print();
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        size="xl"
        closeLabel={tCommon('close')}
        data-tpn-print-dialog="true"
        data-testid={testId}
        className={landscape ? 'max-w-5xl' : 'max-w-4xl'}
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

        {open && popupBlocked ? (
          <div
            role="alert"
            data-print-hidden="true"
            data-testid={`${testId}-popup-blocked`}
            className="mx-5 mt-3 flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-2 text-xs font-medium text-[var(--color-warning-700)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('popupBlockedNotice')}</span>
          </div>
        ) : null}

        <DialogBody
          data-tpn-print-body="true"
          className="bg-slate-100/70 p-4 sm:p-6 print:bg-white print:p-0"
        >
          {pdfUrl ? (
            <iframe
              ref={iframeRef}
              title={title}
              src={pdfUrl}
              data-testid={iframeTestId}
              className="mx-auto block h-[70vh] min-h-[480px] w-full max-w-[297mm] rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white shadow-[var(--shadow-sm)]"
            />
          ) : serverHtml ? (
            <iframe
              ref={iframeRef}
              title={title}
              srcDoc={serverHtml}
              sandbox="allow-same-origin allow-modals"
              data-testid={iframeTestId}
              className="mx-auto block h-[68vh] min-h-[480px] w-full max-w-[210mm] rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white shadow-[var(--shadow-sm)]"
            />
          ) : (
            <div className="tpn-print-sheet mx-auto max-w-[210mm] rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-white p-6 text-slate-900 shadow-[var(--shadow-sm)] sm:p-8">
              {children}
            </div>
          )}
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
          {pdfUrl || serverHtml || serverHtmlUrl ? (
            <Button
              type="button"
              variant="outline"
              onClick={handleOpenNewTab}
              leftIcon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
              data-testid={`${testId}-newtab-btn`}
            >
              {t('openNewTab')}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="primary"
            onClick={handlePrint}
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
