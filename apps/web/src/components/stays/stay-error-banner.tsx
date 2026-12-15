'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { Button, formatVnd } from '@tpn/ui';
import { AlertCircle, CreditCard, UserCheck } from 'lucide-react';
import { features } from '@/lib/features';
import type { StayErrorBannerModel } from './stay-helpers';

const KNOWN_FIELD_KEYS = new Set([
  'guests',
  'fullName',
  'gender',
  'dob',
  'nationalityIso3',
  'idType',
  'idNumber',
  'addressLine',
  'ward',
  'province',
  'visaType',
  'visaNumber',
  'entryDate',
  'entryPort',
  'entryPurpose',
]);

export interface StayErrorBannerProps {
  error: StayErrorBannerModel;
  onJumpToGuests?: (reservationRoomId: string, fieldPaths: string[]) => void;
  testId?: string;
}

export function StayErrorBanner({
  error,
  onJumpToGuests,
  testId = 'stay-error-banner',
}: StayErrorBannerProps) {
  const tStays = useTranslations('stays');
  const tDetail = useTranslations('reservations.detail');

  const formatFieldLabel = (fieldKey: string): string =>
    KNOWN_FIELD_KEYS.has(fieldKey) ? tDetail(`fieldNames.${fieldKey as 'fullName'}`) : fieldKey;

  const targetRid = error.missing?.reservationRoomId ?? error.reservationRoomId;
  const guestEditHref =
    error.reservationId && targetRid
      ? `/reservations/${error.reservationId}?tab=guests&roomId=${targetRid}`
      : error.reservationId
        ? `/reservations/${error.reservationId}?tab=guests`
        : null;
  const paymentHref = error.reservationId ? `/payments/${error.reservationId}` : null;

  return (
    <div
      role="alert"
      data-testid={testId}
      className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3 text-[var(--text-sm)] text-[var(--color-danger-700)]"
    >
      <div className="flex items-start gap-2 font-semibold">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5">
          <div>{error.message}</div>
          {error.missing ? (
            <div className="text-xs font-medium">{tStays('checkIn.rollbackBannerTitle')}</div>
          ) : null}
          {(error.roomLabel || error.reservationCode) && (error.missing || error.debt) ? (
            <div className="text-xs font-medium">
              {tStays('checkIn.rollbackRoomContext', {
                room: error.roomLabel ?? '—',
                code: error.reservationCode ?? '—',
              })}
            </div>
          ) : null}
        </div>
      </div>

      {error.missing ? (
        <div className="space-y-1.5 pl-6">
          <p className="text-xs font-medium">
            {features.residence
              ? tStays('checkIn.missingFieldsHint')
              : tStays('checkIn.missingRequiredFieldsHint')}
          </p>
          <ul className="list-disc space-y-0.5 pl-4 text-xs">
            {error.missing.fields.map((item, i) => (
              <li key={`${item.pathKey}-${i}`}>
                <strong>{formatFieldLabel(item.fieldKey)}</strong>
              </li>
            ))}
          </ul>
          {onJumpToGuests && targetRid ? (
            <Button
              type="button"
              size="xs"
              variant="outline"
              data-testid="go-to-guests-missing-btn"
              onClick={() =>
                onJumpToGuests(
                  targetRid,
                  error.missing!.fields.map((f) => f.pathKey),
                )
              }
              leftIcon={<UserCheck className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              {tStays('common.goToGuests')}
            </Button>
          ) : guestEditHref ? (
            <Button
              asChild
              size="xs"
              variant="outline"
              data-testid="go-to-guests-missing-link"
            >
              <Link href={guestEditHref}>
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tStays('common.goToGuests')}</span>
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}

      {error.debt ? (
        <div className="space-y-2 pl-6">
          <p className="text-xs font-medium" data-testid="checkout-debt-amount">
            {tStays('checkOut.blockedBalanceDesc', {
              room: error.roomLabel ?? '—',
              code: error.reservationCode ?? '—',
              amount: formatVnd(error.debt.remainingVnd),
            })}
          </p>
          {paymentHref ? (
            <Button
              asChild
              size="xs"
              variant="primary"
              data-testid="checkout-payment-link"
            >
              <Link href={paymentHref}>
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tStays('common.goToPayment')}</span>
              </Link>
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
