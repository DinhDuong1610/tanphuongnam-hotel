'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { Room, RoomClass } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  MoneyInput,
  NumberInput,
  PageHeader,
  Skeleton,
  Switch,
  cn,
  formatDisplayDateTime,
  formatVnd,
  toast,
} from '@tpn/ui';
import {
  AlertCircle,
  ArrowLeft,
  BedDouble,
  Check,
  DoorOpen,
  Pencil,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  isApiClientError,
  useCatalog,
  useRoomClasses,
  useUpdateRoomClassPrice,
  useUpdateRoomVisibility,
} from '@/lib/api';

const USD_NONNEG_RE = /^\d{1,10}(\.\d{1,2})?$/;

interface RateDraft {
  rackRateVnd: number | null;
  rackRateUsd: string;
  stdPersons: number | null;
}

interface PendingConfirmPayload {
  roomClass: RoomClass;
  rackRateVnd: number;
  rackRateUsd: string;
  stdPersons: number;
}

function normalizeUsd2(raw: string): string {
  const num = Number.parseFloat(raw.trim());
  return Number.isFinite(num) ? num.toFixed(2) : raw.trim();
}

export function RatesView() {
  const t = useTranslations('rates');
  const tPages = useTranslations('pages.rates');
  const tNav = useTranslations('nav.items');
  const tCommon = useTranslations('common');

  const roomClassesQuery = useRoomClasses();
  const catalogQuery = useCatalog();
  const updatePriceMutation = useUpdateRoomClassPrice();
  const updateVisibilityMutation = useUpdateRoomVisibility();
  const [pendingRoomIds, setPendingRoomIds] = React.useState<Record<string, boolean>>({});

  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<RateDraft>({
    rackRateVnd: 0,
    rackRateUsd: '0.00',
    stdPersons: 2,
  });
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = React.useState<PendingConfirmPayload | null>(null);

  const startEdit = (rc: RoomClass) => {
    setEditingId(rc.id);
    setDraft({
      rackRateVnd: rc.rackRateVnd,
      rackRateUsd: rc.rackRateUsd,
      stdPersons: rc.stdPersons,
    });
    setValidationError(null);
  };

  const cancelEdit = () => {
    setEditingId(null);
    setValidationError(null);
  };

  const handleRequestSave = (rc: RoomClass) => {
    if (draft.rackRateVnd === null || !Number.isInteger(draft.rackRateVnd) || draft.rackRateVnd < 0) {
      setValidationError(t('validationVnd'));
      return;
    }
    const trimmedUsd = draft.rackRateUsd.trim();
    if (!USD_NONNEG_RE.test(trimmedUsd)) {
      setValidationError(t('validationUsd'));
      return;
    }
    const normalizedUsd = normalizeUsd2(trimmedUsd);
    const stdPersons = draft.stdPersons ?? rc.stdPersons;
    if (!Number.isInteger(stdPersons) || stdPersons < 1 || stdPersons > 10) {
      setValidationError(t('validationStdPersons'));
      return;
    }

    setValidationError(null);
    setPendingConfirm({
      roomClass: rc,
      rackRateVnd: draft.rackRateVnd,
      rackRateUsd: normalizedUsd,
      stdPersons,
    });
  };

  const handleConfirmSave = async () => {
    if (!pendingConfirm) return;
    try {
      const updated = await updatePriceMutation.mutateAsync({
        id: pendingConfirm.roomClass.id,
        input: {
          rackRateVnd: pendingConfirm.rackRateVnd,
          rackRateUsd: pendingConfirm.rackRateUsd,
          stdPersons: pendingConfirm.stdPersons,
        },
      });
      toast({
        title: t('saveSuccessToast', { code: updated.code }),
        variant: 'success',
      });
      setPendingConfirm(null);
      setEditingId(null);
    } catch (err) {
      setValidationError(isApiClientError(err) ? err.message : t('validationVnd'));
      setPendingConfirm(null);
    }
  };

  const roomsByClass = React.useMemo(() => {
    const catalog = catalogQuery.data;
    if (!catalog) return [];
    const grouped = new Map<string, Room[]>();
    for (const room of catalog.rooms) {
      const list = grouped.get(room.roomClassId) ?? [];
      list.push(room);
      grouped.set(room.roomClassId, list);
    }

    const classes = [...catalog.roomClasses].sort((a, b) => a.sort - b.sort);
    return classes
      .map((roomClass) => {
        const rooms = [...(grouped.get(roomClass.id) ?? [])].sort((a, b) =>
          a.number.localeCompare(b.number, 'en', { numeric: true }),
        );
        return {
          roomClass,
          rooms,
          visibleCount: rooms.filter((r) => !r.hidden).length,
        };
      })
      .filter((group) => group.rooms.length > 0);
  }, [catalogQuery.data]);

  const totalRoomsCount = catalogQuery.data?.rooms.length ?? 0;
  const visibleRoomsCount = React.useMemo(
    () => (catalogQuery.data?.rooms ?? []).filter((r) => !r.hidden).length,
    [catalogQuery.data?.rooms],
  );

  const handleToggleVisibility = async (room: Room, showRoom: boolean) => {
    const nextHidden = !showRoom;
    setPendingRoomIds((prev) => ({ ...prev, [room.id]: true }));
    try {
      const updated = await updateVisibilityMutation.mutateAsync({
        id: room.id,
        hidden: nextHidden,
      });
      toast({
        title: updated.hidden
          ? t('visibility.hiddenToast', { room: updated.number })
          : t('visibility.shownToast', { room: updated.number }),
        variant: 'success',
      });
    } catch (err) {
      toast({
        title: isApiClientError(err) ? err.message : t('visibility.errorToast'),
        variant: 'danger',
      });
    } finally {
      setPendingRoomIds((prev) => {
        const next = { ...prev };
        delete next[room.id];
        return next;
      });
    }
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: tNav('rates') },
        ]}
        badge={<Badge variant="brand">{t('summaryBadge')}</Badge>}
        actions={
          <Button variant="outline" size="sm" asChild leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
            <Link href="/frontdesk">{tCommon('backToFrontdesk')}</Link>
          </Button>
        }
      />

      <div className="mx-auto w-full max-w-[1440px] space-y-4 px-4 py-4 sm:px-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
              <BedDouble className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
              <span>{t('tableTitle')}</span>
            </CardTitle>
            <CardDescription>{t('tableDescription')}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {validationError ? (
              <div
                role="alert"
                data-testid="rates-validation-error"
                className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{validationError}</span>
              </div>
            ) : null}

            {roomClassesQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : roomClassesQuery.isError || !roomClassesQuery.data ? (
              <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3 text-[var(--text-sm)] text-[var(--color-danger-700)]">
                <span>
                  {isApiClientError(roomClassesQuery.error)
                    ? roomClassesQuery.error.message
                    : tCommon('retry')}
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void roomClassesQuery.refetch()}
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  {tCommon('retry')}
                </Button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                <table className="w-full border-collapse text-left text-[var(--text-sm)]">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                      <th scope="col" className="px-3 py-2.5">{t('colCode')}</th>
                      <th scope="col" className="px-3 py-2.5">{t('colName')}</th>
                      <th scope="col" className="px-3 py-2.5 text-right">{t('colRackVnd')}</th>
                      <th scope="col" className="px-3 py-2.5 text-right">{t('colRackUsd')}</th>
                      <th scope="col" className="px-3 py-2.5 text-center">{t('colStdPersons')}</th>
                      <th scope="col" className="px-3 py-2.5">{t('colUpdatedInfo')}</th>
                      <th scope="col" className="px-3 py-2.5 text-right">{t('colActions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roomClassesQuery.data.map((rc) => {
                      const isEditing = editingId === rc.id;
                      return (
                        <tr
                          key={rc.id}
                          data-testid={`rate-row-${rc.code}`}
                          className="border-b border-[var(--color-border-subtle)] last:border-b-0 hover:bg-[var(--color-surface-hover)]"
                        >
                          <td className="px-3 py-2.5 font-[var(--font-mono)] font-bold">
                            {rc.code}
                          </td>
                          <td className="px-3 py-2.5 font-medium">{rc.name}</td>
                          <td className="px-3 py-2.5 text-right">
                            {isEditing ? (
                              <div className="ml-auto max-w-[170px]">
                                <MoneyInput
                                  aria-label={`${t('colRackVnd')} ${rc.code}`}
                                  data-testid={`rate-vnd-input-${rc.code}`}
                                  size="sm"
                                  currency="VND"
                                  min={0}
                                  value={draft.rackRateVnd}
                                  onValueChange={(val) =>
                                    setDraft((prev) => ({ ...prev, rackRateVnd: val }))
                                  }
                                />
                              </div>
                            ) : (
                              <span
                                data-testid={`rate-vnd-value-${rc.code}`}
                                className="font-[var(--font-mono)] font-semibold tabular-nums"
                              >
                                {formatVnd(rc.rackRateVnd)} ₫
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {isEditing ? (
                              <div className="ml-auto max-w-[120px]">
                                <Input
                                  aria-label={`${t('colRackUsd')} ${rc.code}`}
                                  data-testid={`rate-usd-input-${rc.code}`}
                                  size="sm"
                                  value={draft.rackRateUsd}
                                  onChange={(e) =>
                                    setDraft((prev) => ({ ...prev, rackRateUsd: e.target.value }))
                                  }
                                  className="text-right font-[var(--font-mono)] tabular-nums"
                                />
                              </div>
                            ) : (
                              <span
                                data-testid={`rate-usd-value-${rc.code}`}
                                className="font-[var(--font-mono)] text-[var(--color-text-secondary)] tabular-nums"
                              >
                                ${rc.rackRateUsd}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {isEditing ? (
                              <div className="mx-auto max-w-[90px]">
                                <NumberInput
                                  aria-label={`${t('colStdPersons')} ${rc.code}`}
                                  data-testid={`rate-persons-input-${rc.code}`}
                                  size="sm"
                                  min={1}
                                  max={10}
                                  value={draft.stdPersons}
                                  onValueChange={(val) =>
                                    setDraft((prev) => ({ ...prev, stdPersons: val }))
                                  }
                                />
                              </div>
                            ) : (
                              <span className="font-[var(--font-mono)] tabular-nums">
                                {rc.stdPersons}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-xs text-[var(--color-text-muted)]">
                            {rc.priceUpdatedAt && rc.priceUpdatedBy
                              ? t('updatedByAt', {
                                  user: rc.priceUpdatedBy,
                                  time: formatDisplayDateTime(rc.priceUpdatedAt),
                                })
                              : t('neverUpdated')}
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            {isEditing ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="primary"
                                  onClick={() => handleRequestSave(rc)}
                                  leftIcon={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                                  data-testid={`save-rate-${rc.code}`}
                                >
                                  {t('saveButton')}
                                </Button>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="ghost"
                                  onClick={cancelEdit}
                                  leftIcon={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                                  data-testid={`cancel-rate-${rc.code}`}
                                >
                                  {t('cancelEditButton')}
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                disabled={Boolean(editingId && editingId !== rc.id)}
                                onClick={() => startEdit(rc)}
                                leftIcon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                                data-testid={`edit-rate-${rc.code}`}
                              >
                                {t('editButton')}
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="room-visibility-section">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
                <DoorOpen className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                <span>{t('visibility.title')}</span>
              </CardTitle>
              {catalogQuery.data ? (
                <Badge variant="info" data-testid="room-visibility-summary-badge">
                  {t('visibility.summaryBadge', {
                    visible: visibleRoomsCount,
                    total: totalRoomsCount,
                  })}
                </Badge>
              ) : null}
            </div>
            <CardDescription>{t('visibility.description')}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {catalogQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : catalogQuery.isError || !catalogQuery.data ? (
              <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] p-3 text-[var(--text-sm)] text-[var(--color-danger-700)]">
                <span>
                  {isApiClientError(catalogQuery.error)
                    ? catalogQuery.error.message
                    : tCommon('retry')}
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void catalogQuery.refetch()}
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  {tCommon('retry')}
                </Button>
              </div>
            ) : (
              <div className="space-y-3">
                {roomsByClass.map(({ roomClass, rooms, visibleCount }) => (
                  <section
                    key={roomClass.id}
                    data-testid={`room-visibility-group-${roomClass.code}`}
                    className="space-y-2.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-[var(--font-mono)] text-xs font-bold text-[var(--color-text)]">
                          {roomClass.code}
                        </span>
                        <span className="text-[var(--text-sm)] font-medium text-[var(--color-text-secondary)]">
                          {roomClass.name}
                        </span>
                      </div>
                      <Badge variant={visibleCount > 0 ? 'default' : 'warning'} size="sm">
                        {t('visibility.classCount', {
                          visible: visibleCount,
                          total: rooms.length,
                        })}
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                      {rooms.map((room) => {
                        const isShown = !room.hidden;
                        const isPending = Boolean(pendingRoomIds[room.id]);
                        return (
                          <div
                            key={room.id}
                            data-testid={`room-visibility-item-${room.number}`}
                            data-hidden={room.hidden ? 'true' : 'false'}
                            className={cn(
                              'flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-2.5 py-2 transition-colors',
                              isShown
                                ? 'border-[var(--color-border)] bg-[var(--color-surface)]'
                                : 'border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)]',
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    'font-[var(--font-mono)] text-[var(--text-sm)] font-bold',
                                    isShown
                                      ? 'text-[var(--color-text)]'
                                      : 'text-[var(--color-text-muted)]',
                                  )}
                                >
                                  {room.number}
                                </span>
                                {room.isVirtual ? (
                                  <Badge variant="outline" size="sm">
                                    {t('visibility.virtualBadge')}
                                  </Badge>
                                ) : null}
                              </div>
                              {!isShown ? (
                                <div className="text-[11px] font-medium text-[var(--color-text-muted)]">
                                  {t('visibility.hiddenBadge')}
                                </div>
                              ) : null}
                            </div>

                            <Switch
                              size="sm"
                              checked={isShown}
                              disabled={isPending}
                              aria-label={t('visibility.switchAria', {
                                room: room.number,
                                roomClass: roomClass.code,
                              })}
                              data-testid={`room-visibility-switch-${room.number}`}
                              onCheckedChange={(checked) => {
                                void handleToggleVisibility(room, checked);
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Confirmation dialog before PATCH /room-classes/:id */}
      <Dialog
        open={Boolean(pendingConfirm)}
        onOpenChange={(open) => {
          if (!open && !updatePriceMutation.isPending) {
            setPendingConfirm(null);
          }
        }}
      >
        <DialogContent
          size="sm"
          closeLabel={tCommon('close')}
          data-testid="confirm-rate-dialog"
        >
          <DialogHeader>
            <DialogTitle>{t('confirmTitle')}</DialogTitle>
            <DialogDescription>
              {pendingConfirm
                ? t('confirmDesc', {
                    code: pendingConfirm.roomClass.code,
                    name: pendingConfirm.roomClass.name,
                  })
                : ''}
            </DialogDescription>
          </DialogHeader>
          {pendingConfirm ? (
            <DialogBody className="space-y-2 text-[var(--text-sm)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-text-muted)]">{t('confirmPriceVnd')}</span>
                <span className="font-[var(--font-mono)] font-bold tabular-nums">
                  {formatVnd(pendingConfirm.roomClass.rackRateVnd)} ₫ →{' '}
                  <span className="text-[var(--color-brand-700)]">
                    {formatVnd(pendingConfirm.rackRateVnd)} ₫
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-text-muted)]">{t('confirmPriceUsd')}</span>
                <span className="font-[var(--font-mono)] font-bold tabular-nums">
                  ${pendingConfirm.roomClass.rackRateUsd} →{' '}
                  <span className="text-[var(--color-brand-700)]">
                    ${pendingConfirm.rackRateUsd}
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--color-text-muted)]">{t('confirmStdPersons')}</span>
                <span className="font-[var(--font-mono)] font-semibold tabular-nums">
                  {pendingConfirm.roomClass.stdPersons} → {pendingConfirm.stdPersons}
                </span>
              </div>
            </DialogBody>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={updatePriceMutation.isPending}
              onClick={() => setPendingConfirm(null)}
              data-testid="confirm-rate-cancel"
            >
              {tCommon('cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              loading={updatePriceMutation.isPending}
              onClick={() => void handleConfirmSave()}
              data-testid="confirm-rate-submit"
            >
              {t('confirmSaveButton')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
