'use client';

import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  Badge,
  Button,
  Drawer,
  DrawerBody,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  EmptyState,
  StatusBadge,
  formatDisplayDate,
} from '@tpn/ui';
import { ExternalLink, Inbox, Users } from 'lucide-react';
import type { BoardUnassignedItem } from './board-layout';

export interface BoardUnassignedDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  unassigned: readonly BoardUnassignedItem[];
  locale: 'vi' | 'en';
}

export function BoardUnassignedDrawer({
  open,
  onOpenChange,
  unassigned,
  locale,
}: BoardUnassignedDrawerProps) {
  const t = useTranslations('frontdesk.unassigned');
  const tTooltip = useTranslations('frontdesk.tooltip');
  const tCommon = useTranslations('common');

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent side="right" size="md" closeLabel={tCommon('close')}>
        <DrawerHeader>
          <DrawerTitle className="flex items-center gap-2">
            <Inbox className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('title')}</span>
            <Badge variant={unassigned.length > 0 ? 'warning' : 'default'} size="sm">
              {unassigned.length}
            </Badge>
          </DrawerTitle>
          <DrawerDescription>{t('description')}</DrawerDescription>
        </DrawerHeader>

        <DrawerBody data-testid="unassigned-drawer-body" className="space-y-3">
          {unassigned.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-6 w-6 text-[var(--color-text-muted)]" />}
              title={t('emptyTitle')}
              description={t('emptyDesc')}
            />
          ) : (
            <ul className="space-y-2.5">
              {unassigned.map((item) => (
                <li
                  key={item.reservationRoomId}
                  data-testid={`unassigned-item-${item.reservationCode}`}
                  className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-[var(--font-mono)] text-xs font-bold text-[var(--color-text)]">
                          {item.reservationCode}
                        </span>
                        <Badge variant="outline" size="sm" className="font-[var(--font-mono)]">
                          {t('roomClass', { code: item.roomClassCode })}
                        </Badge>
                        {item.kind === 'GROUP' ? (
                          <Badge variant="info" size="sm" className="gap-1">
                            <Users className="h-3 w-3" aria-hidden="true" />
                            <span>{tTooltip('group')}</span>
                          </Badge>
                        ) : null}
                      </div>

                      <p className="truncate text-sm font-semibold text-[var(--color-text)]">
                        {item.label}
                      </p>

                      <p className="font-[var(--font-mono)] text-xs tabular-nums text-[var(--color-text-muted)]">
                        {formatDisplayDate(item.arrivalAt)} – {formatDisplayDate(item.departureAt)}
                      </p>

                      <p className="text-xs text-[var(--color-text-secondary)]">
                        {item.companyName ?? tTooltip('none')} ·{' '}
                        {tTooltip('adultsChildren', {
                          adults: item.adults,
                          children: item.children,
                        })}
                      </p>
                    </div>

                    <StatusBadge status={item.status} locale={locale} size="sm" />
                  </div>

                  <div className="mt-2.5 flex justify-end">
                    <Button asChild variant="outline" size="xs">
                      <Link
                        href={`/reservations/${item.reservationId}`}
                        onClick={() => onOpenChange(false)}
                      >
                        <span>{t('openReservation')}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DrawerBody>
      </DrawerContent>
    </Drawer>
  );
}
