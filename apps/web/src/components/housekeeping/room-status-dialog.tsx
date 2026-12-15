'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { type HousekeepingStatus, SetHkStatusRequest } from '@tpn/contracts';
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
  FormField,
  HOUSEKEEPING_STATUS_META,
  HousekeepingBadge,
  Textarea,
  cn,
  toast,
} from '@tpn/ui';
import { AlertTriangle } from 'lucide-react';
import {
  type HousekeepingRoomData,
  formatApiErrorMessage,
  isApiClientError,
  parseHousekeepingConflictDetails,
  useSetRoomHkStatus,
} from '@/lib/api';
import {
  HousekeepingConflictAlert,
  type HousekeepingErrorModel,
} from './housekeeping-conflict-alert';
import {
  HK_STATUS_ORDER,
  OCCUPANCY_BADGE_CLASSES,
  isBlockingHkStatus,
} from './housekeeping-helpers';

export interface RoomStatusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  room: HousekeepingRoomData | null;
  roomById: ReadonlyMap<string, HousekeepingRoomData>;
  locale: 'vi' | 'en';
}

export function RoomStatusDialog({
  open,
  onOpenChange,
  room,
  roomById,
  locale,
}: RoomStatusDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {room ? (
        <RoomStatusDialogInner
          key={`${room.roomId}-${open ? 'open' : 'closed'}`}
          open={open}
          onOpenChange={onOpenChange}
          room={room}
          roomById={roomById}
          locale={locale}
        />
      ) : null}
    </Dialog>
  );
}

interface InnerProps extends RoomStatusDialogProps {
  room: HousekeepingRoomData;
}

function RoomStatusDialogInner({
  onOpenChange,
  room,
  roomById,
  locale,
}: InnerProps) {
  const t = useTranslations('housekeeping');
  const tCommon = useTranslations('common');
  const tErrors = useTranslations('apiErrors');
  const setStatusMutation = useSetRoomHkStatus();

  const [selectedStatus, setSelectedStatus] = React.useState<HousekeepingStatus>(room.hkStatus);
  const [note, setNote] = React.useState(room.note ?? '');
  const [submitError, setSubmitError] = React.useState<HousekeepingErrorModel | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    const trimmed = note.trim();
    const hadNote = Boolean(room.note?.trim());
    const payloadInput =
      trimmed.length > 0 || hadNote ? { status: selectedStatus, note: trimmed } : { status: selectedStatus };

    const parsed = SetHkStatusRequest.safeParse(payloadInput);
    if (!parsed.success) {
      setSubmitError({
        message: tErrors('VALIDATION_ERROR'),
        reservations: [],
      });
      return;
    }

    try {
      await setStatusMutation.mutateAsync({
        roomId: room.roomId,
        input: parsed.data,
      });
      toast({
        title: t('dialog.successToast', {
          room: room.number,
          status: t(`statuses.${selectedStatus}`),
        }),
        variant: 'success',
      });
      onOpenChange(false);
    } catch (err) {
      const reservations = isApiClientError(err)
        ? parseHousekeepingConflictDetails(err.details)
        : [];
      setSubmitError({
        message: formatApiErrorMessage(err, tErrors, {
          context: 'housekeeping',
          locale,
        }),
        reservations,
      });
    }
  };

  return (
    <DialogContent size="md" closeLabel={tCommon('close')} data-testid="hk-room-status-dialog">
      <DialogHeader>
        <DialogTitle>{t('dialog.title', { room: room.number })}</DialogTitle>
        <DialogDescription>
          {t('dialog.description', { room: room.number, roomClass: room.roomClassName })}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={(e) => void handleSubmit(e)} noValidate>
        <DialogBody className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-[var(--font-mono)]">
                {room.roomClassCode}
              </Badge>
              <span
                className={cn(
                  'inline-flex items-center rounded-[var(--radius-sm)] border px-2 py-0.5 font-medium',
                  OCCUPANCY_BADGE_CLASSES[room.occupancy],
                )}
              >
                {t(`occupancy.${room.occupancy}`)}
              </span>
              {room.guestName ? (
                <span className="font-medium text-[var(--color-text)]">{room.guestName}</span>
              ) : null}
            </div>
            <HousekeepingBadge status={room.hkStatus} locale={locale} />
          </div>

          {submitError ? (
            <HousekeepingConflictAlert
              error={submitError}
              roomById={roomById}
              testId="hk-dialog-conflict-error"
            />
          ) : null}

          <div className="space-y-2">
            <div className="text-[var(--text-sm)] font-semibold text-[var(--color-text)]">
              {t('dialog.statusLabel')}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {HK_STATUS_ORDER.map((status) => {
                const meta = HOUSEKEEPING_STATUS_META[status];
                const active = selectedStatus === status;
                return (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={active}
                    data-testid={`hk-status-option-${status}`}
                    onClick={() => {
                      setSelectedStatus(status);
                      setSubmitError(null);
                    }}
                    className={cn(
                      'flex min-h-[48px] items-center justify-center rounded-[var(--radius-md)] border px-3 py-2 text-xs font-semibold transition-all cursor-pointer text-center',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)]',
                      active
                        ? cn(meta.colorClass, 'ring-2 ring-[var(--color-brand)] ring-offset-1 shadow-[var(--shadow-xs)]')
                        : 'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)]',
                    )}
                  >
                    {t(`statuses.${status}`)}
                  </button>
                );
              })}
            </div>
          </div>

          {isBlockingHkStatus(selectedStatus) ? (
            <div
              role="note"
              className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-2 text-xs text-[var(--color-warning-800)]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{t('dialog.blockingWarning')}</span>
            </div>
          ) : null}

          <FormField label={t('dialog.noteLabel')} htmlFor="hk-status-note-input">
            <Textarea
              id="hk-status-note-input"
              data-testid="hk-status-note-input"
              maxLength={2000}
              rows={3}
              value={note}
              placeholder={t('dialog.notePlaceholder')}
              onChange={(e) => setNote(e.target.value)}
            />
          </FormField>
        </DialogBody>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => onOpenChange(false)}
            disabled={setStatusMutation.isPending}
          >
            {tCommon('cancel')}
          </Button>
          <Button
            type="submit"
            variant="primary"
            className="min-h-[44px]"
            loading={setStatusMutation.isPending}
            data-testid="hk-status-submit-btn"
          >
            {t('dialog.submitBtn')}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  );
}
