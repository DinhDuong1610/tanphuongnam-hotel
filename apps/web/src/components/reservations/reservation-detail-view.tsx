'use client';

import * as React from 'react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReservationRoom } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  FormField,
  Input,
  PageHeader,
  Select,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  formatDisplayDate,
  formatDisplayDateTime,
  formatVnd,
  toast,
} from '@tpn/ui';
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  BedDouble,
  CheckCircle2,
  Coins,
  CreditCard,
  DoorOpen,
  FileText,
  Pencil,
  Printer,
  RefreshCw,
  Save,
  Search,
  Users,
} from 'lucide-react';
import {
  isApiClientError,
  useCancelReservation,
  useCatalog,
  useConfirmReservation,
  useReservation,
  useUpdateReservationHeader,
  useUpdateReservationRoom,
} from '@/lib/api';
import { EditRoomDialog } from './edit-room-dialog';
import { RegistrationCardPrintDialog } from './registration-card-print-dialog';
import { toRoomGuestInputs } from './group-reservation-schema';
import { GuestsEditor } from './guests-editor';
import {
  type GuestFormRow,
  guestToFormRow,
} from './individual-reservation-schema';
import { ReservationAssignTab } from './reservation-assign-tab';
import {
  computeReservationTotals,
  getRoomStatusBadgeVariant,
} from './reservation-detail-helpers';
import { ReservationStayTab } from './reservation-stay-tab';

type DetailTabKey = 'overview' | 'assign' | 'guests' | 'stay';

export interface ReservationDetailViewProps {
  reservationId: string;
  initialTab?: string | null;
  initialRoomId?: string | null;
}

function parseInitialDetailTab(raw?: string | null): DetailTabKey {
  if (raw === 'assign' || raw === 'guests' || raw === 'stay' || raw === 'overview') {
    return raw;
  }
  return 'overview';
}

export function ReservationDetailView({
  reservationId,
  initialTab,
  initialRoomId,
}: ReservationDetailViewProps) {
  const t = useTranslations('reservations.detail');
  const tCommon = useTranslations('common');

  const reservationQuery = useReservation(reservationId);
  const catalogQuery = useCatalog();
  const confirmMutation = useConfirmReservation(reservationId);
  const cancelReservationMutation = useCancelReservation(reservationId);
  const updateHeaderMutation = useUpdateReservationHeader(reservationId);
  const updateRoomMutation = useUpdateReservationRoom(reservationId);

  const [activeTab, setActiveTab] = React.useState<DetailTabKey>(() =>
    parseInitialDetailTab(initialTab),
  );
  const [selectedRoomIdForGuests, setSelectedRoomIdForGuests] = React.useState<string>(
    () => initialRoomId ?? '',
  );
  const [guestDraft, setGuestDraft] = React.useState<{
    roomId: string;
    rows: GuestFormRow[];
  } | null>(null);
  const [missingHighlight, setMissingHighlight] = React.useState<{
    roomId: string;
    paths: Set<string>;
  } | null>(null);

  const [headerDraft, setHeaderDraft] = React.useState<{
    resId: string;
    bookerName: string;
    bookerPhone: string;
    note: string;
  } | null>(null);

  const [cancelDialogOpen, setCancelDialogOpen] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState('');
  const [editRoomSlot, setEditRoomSlot] = React.useState<ReservationRoom | null>(null);
  const [regCardSlot, setRegCardSlot] = React.useState<ReservationRoom | null>(null);

  const reservation = reservationQuery.data;

  const activeGuestRoom = React.useMemo(
    () =>
      (selectedRoomIdForGuests
        ? reservation?.rooms.find((r) => r.id === selectedRoomIdForGuests)
        : null) ??
      reservation?.rooms[0] ??
      null,
    [reservation, selectedRoomIdForGuests],
  );

  const headerValues = React.useMemo(
    () =>
      headerDraft && reservation && headerDraft.resId === reservation.id
        ? headerDraft
        : {
            resId: reservation?.id ?? '',
            bookerName: reservation?.bookerName ?? '',
            bookerPhone: reservation?.bookerPhone ?? '',
            note: reservation?.note ?? '',
          },
    [headerDraft, reservation],
  );

  const guestRows = React.useMemo(() => {
    if (!activeGuestRoom) return [];
    if (guestDraft && guestDraft.roomId === activeGuestRoom.id) {
      return guestDraft.rows;
    }
    return activeGuestRoom.guests.map((item) =>
      guestToFormRow(item.guest, item.isRepresentative),
    );
  }, [activeGuestRoom, guestDraft]);

  const handleConfirmBooking = async () => {
    try {
      await confirmMutation.mutateAsync();
      toast({ title: t('header.confirmSuccessToast'), variant: 'success' });
    } catch (err) {
      toast({
        title: isApiClientError(err) ? err.message : t('notFoundTitle'),
        variant: 'danger',
      });
    }
  };

  const handleCancelBooking = async () => {
    try {
      await cancelReservationMutation.mutateAsync(cancelReason.trim() || undefined);
      toast({ title: t('header.cancelSuccessToast'), variant: 'success' });
      setCancelDialogOpen(false);
      setCancelReason('');
    } catch (err) {
      toast({
        title: isApiClientError(err) ? err.message : t('notFoundTitle'),
        variant: 'danger',
      });
    }
  };

  const handleSaveHeader = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateHeaderMutation.mutateAsync({
        bookerName: headerValues.bookerName.trim() || null,
        bookerPhone: headerValues.bookerPhone.trim() || null,
        note: headerValues.note.trim() || null,
      });
      setHeaderDraft(null);
      toast({ title: t('header.headerSavedToast'), variant: 'success' });
    } catch (err) {
      toast({
        title: isApiClientError(err) ? err.message : t('notFoundTitle'),
        variant: 'danger',
      });
    }
  };

  const handleSaveGuests = async () => {
    if (!activeGuestRoom) return;
    if (guestRows.some((g) => !g.fullName.trim())) {
      toast({ title: t('fieldNames.fullName'), variant: 'danger' });
      return;
    }
    try {
      await updateRoomMutation.mutateAsync({
        rid: activeGuestRoom.id,
        input: { guests: toRoomGuestInputs(guestRows) },
      });
      setGuestDraft(null);
      setMissingHighlight(null);
      toast({ title: t('header.guestsSavedToast'), variant: 'success' });
    } catch (err) {
      toast({
        title: isApiClientError(err) ? err.message : t('notFoundTitle'),
        variant: 'danger',
      });
    }
  };

  if (reservationQuery.isLoading || catalogQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <Spinner size="md" />
        <p className="text-[var(--text-sm)] text-[var(--color-text-muted)]">
          {tCommon('loading')}
        </p>
      </div>
    );
  }

  if (reservationQuery.isError || !reservation || !catalogQuery.data) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Card>
          <CardContent className="py-8">
            <EmptyState
              icon={<AlertCircle className="h-6 w-6 text-[var(--color-danger-600)]" />}
              title={t('notFoundTitle')}
              description={
                isApiClientError(reservationQuery.error)
                  ? reservationQuery.error.message
                  : t('notFoundDesc')
              }
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void reservationQuery.refetch()}
                    leftIcon={<RefreshCw className="h-4 w-4" />}
                  >
                    {tCommon('retry')}
                  </Button>
                  <Button asChild variant="primary">
                    <Link href="/reservations">{t('backToSearch')}</Link>
                  </Button>
                </div>
              }
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const catalog = catalogQuery.data;
  const totals = computeReservationTotals(reservation);
  const unassignedCount = totals.activeCount - totals.assignedCount;
  const companyName = reservation.companyId
    ? catalog.companies.find((c) => c.id === reservation.companyId)?.name ?? '—'
    : '—';
  const paymentMethodName =
    catalog.paymentMethods.find((p) => p.id === reservation.paymentMethodId)?.name ?? '—';

  const hasTentativeRoom = reservation.rooms.some((r) => r.status === 'TENTATIVE');
  const canCancelReservation =
    reservation.rooms.length > 0 &&
    reservation.rooms.every((r) =>
      ['TENTATIVE', 'CONFIRMED', 'NO_SHOW', 'CANCELLED'].includes(r.status),
    ) &&
    reservation.rooms.some((r) => r.status !== 'CANCELLED');

  return (
    <div className="flex flex-col">
      <PageHeader
        title={`${reservation.code}${reservation.groupName ? ` — ${reservation.groupName}` : ''}`}
        description={t('header.createdMeta', {
          date: formatDisplayDateTime(reservation.createdAt),
          user: reservation.createdBy,
        })}
        breadcrumbs={[
          { label: tCommon('home'), href: '/frontdesk' },
          { label: t('backToSearch'), href: '/reservations' },
          { label: reservation.code },
        ]}
        badge={
          <div className="flex items-center gap-1.5">
            <Badge variant="brand">
              {reservation.kind === 'GROUP' ? t('badgeGroup') : t('badgeIndividual')}
            </Badge>
            <Badge variant={unassignedCount > 0 ? 'warning' : 'success'}>
              {t('header.totalRoomsCount', {
                assigned: totals.assignedCount,
                total: totals.activeCount,
              })}
            </Badge>
          </div>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {hasTentativeRoom ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={confirmMutation.isPending}
                onClick={() => void handleConfirmBooking()}
                leftIcon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="detail-confirm-button"
              >
                {confirmMutation.isPending ? t('actions.confirming') : t('actions.confirm')}
              </Button>
            ) : null}
            {canCancelReservation ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-[var(--color-danger-600)]"
                onClick={() => setCancelDialogOpen(true)}
                leftIcon={<Ban className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="detail-cancel-button"
              >
                {t('actions.cancelGroup')}
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              asChild
              data-testid="detail-payment-button"
            >
              <Link href={`/payments/${reservation.id}`}>
                <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('actions.payment')}</span>
              </Link>
            </Button>
            <Button
              variant="outline"
              size="sm"
              asChild
              data-testid="detail-deposits-button"
            >
              <Link href={`/deposits?reservationId=${reservation.id}`}>
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('actions.deposits')}</span>
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild leftIcon={<Search className="h-3.5 w-3.5" />}>
              <Link href="/reservations">{t('backToSearch')}</Link>
            </Button>
            <Button variant="outline" size="sm" asChild leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
              <Link href="/frontdesk">{tCommon('backToFrontdesk')}</Link>
            </Button>
          </div>
        }
      />

      <div className="mx-auto w-full max-w-[1440px] space-y-4 px-4 py-4 sm:px-6">
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as DetailTabKey)}>
          <TabsList className="w-full overflow-x-auto">
            <TabsTrigger value="overview" data-testid="detail-tab-overview">
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>{t('tabs.overview')}</span>
            </TabsTrigger>
            <TabsTrigger value="assign" data-testid="detail-tab-assign">
              <DoorOpen className="h-4 w-4" aria-hidden="true" />
              <span>{t('tabs.assign')}</span>
              {unassignedCount > 0 ? (
                <Badge variant="warning" className="ml-1" data-testid="detail-unassigned-badge">
                  {unassignedCount}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="guests" data-testid="detail-tab-guests">
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>{t('tabs.guests')}</span>
            </TabsTrigger>
            <TabsTrigger value="stay" data-testid="detail-tab-stay">
              <BedDouble className="h-4 w-4" aria-hidden="true" />
              <span>{t('tabs.stay')}</span>
            </TabsTrigger>
          </TabsList>

          {/* Overview Tab */}
          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-[var(--text-md)]">{t('header.infoTitle')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveHeader} className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 text-[var(--text-sm)] sm:grid-cols-2 lg:grid-cols-3">
                      <div>
                        <div className="text-xs text-[var(--color-text-muted)]">{t('header.companyLabel')}</div>
                        <div className="font-medium">{companyName}</div>
                      </div>
                      <div>
                        <div className="text-xs text-[var(--color-text-muted)]">{t('header.paymentLabel')}</div>
                        <div className="font-medium">{paymentMethodName}</div>
                      </div>
                      <div>
                        <div className="text-xs text-[var(--color-text-muted)]">{t('header.currencyLabel')}</div>
                        <div className="font-[var(--font-mono)] font-medium">
                          {reservation.currency} (×{formatVnd(reservation.exchangeRate)})
                        </div>
                      </div>
                      {reservation.groupCode ? (
                        <div>
                          <div className="text-xs text-[var(--color-text-muted)]">{t('header.groupCodeLabel')}</div>
                          <div className="font-[var(--font-mono)] font-semibold">{reservation.groupCode}</div>
                        </div>
                      ) : null}
                      {reservation.groupName ? (
                        <div>
                          <div className="text-xs text-[var(--color-text-muted)]">{t('header.groupNameLabel')}</div>
                          <div className="font-semibold">{reservation.groupName}</div>
                        </div>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-1 gap-3 border-t border-[var(--color-border-subtle)] pt-3 sm:grid-cols-2">
                      <FormField label={t('header.bookerLabel')} htmlFor="det-booker-name">
                        <Input
                          id="det-booker-name"
                          value={headerValues.bookerName}
                          onChange={(e) =>
                            setHeaderDraft({ ...headerValues, bookerName: e.target.value })
                          }
                        />
                      </FormField>
                      <FormField label={t('header.bookerPhoneLabel')} htmlFor="det-booker-phone">
                        <Input
                          id="det-booker-phone"
                          value={headerValues.bookerPhone}
                          onChange={(e) =>
                            setHeaderDraft({ ...headerValues, bookerPhone: e.target.value })
                          }
                        />
                      </FormField>
                    </div>

                    <FormField label={t('header.noteLabel')} htmlFor="det-note">
                      <Textarea
                        id="det-note"
                        rows={2}
                        value={headerValues.note}
                        onChange={(e) =>
                          setHeaderDraft({ ...headerValues, note: e.target.value })
                        }
                      />
                    </FormField>

                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        size="sm"
                        loading={updateHeaderMutation.isPending}
                        leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                      >
                        {updateHeaderMutation.isPending ? t('actions.savingHeader') : t('actions.saveHeader')}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-[var(--text-md)]">{t('header.nightsTitle')}</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-[var(--text-sm)]">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--color-text-muted)]">{t('header.totalVnd')}</span>
                    <span className="font-[var(--font-mono)] font-semibold tabular-nums">
                      {formatVnd(totals.totalVnd)} ₫
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--color-text-muted)]">{t('header.depositVnd')}</span>
                    <span className="font-[var(--font-mono)] tabular-nums">
                      {formatVnd(totals.depositVnd)} ₫
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--color-text-muted)]">{t('header.paidVnd')}</span>
                    <span className="font-[var(--font-mono)] tabular-nums">
                      {formatVnd(totals.paidVnd)} ₫
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--color-border-subtle)] pt-2 text-[var(--text-base)] font-bold">
                    <span>{t('header.remainingVnd')}</span>
                    <span className="font-[var(--font-mono)] text-[var(--color-brand-700)] tabular-nums">
                      {formatVnd(totals.remainingVnd)} ₫
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button asChild size="sm" variant="primary" className="flex-1">
                      <Link href={`/payments/${reservation.id}`}>
                        <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('actions.payment')}</span>
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline" className="flex-1">
                      <Link href={`/payments/${reservation.id}?tab=deposits`}>
                        <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('actions.deposits')}</span>
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Rooms list summary table */}
            <Card>
              <CardContent className="pt-4">
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--color-border)]">
                  <table className="w-full border-collapse text-left text-[var(--text-sm)]">
                    <thead>
                      <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--color-text-secondary)]">
                        <th scope="col" className="px-3 py-2">{t('assign.roomCol')}</th>
                        <th scope="col" className="px-3 py-2">{t('assign.classCol')}</th>
                        <th scope="col" className="px-3 py-2">{t('assign.assignedRoomCol')}</th>
                        <th scope="col" className="px-3 py-2">{t('assign.datesCol')}</th>
                        <th scope="col" className="px-3 py-2">{t('assign.statusCol')}</th>
                        <th scope="col" className="px-3 py-2 text-right">{t('header.totalVnd')}</th>
                        <th scope="col" className="px-3 py-2 text-right">{t('header.remainingVnd')}</th>
                        <th scope="col" className="px-3 py-2 text-right">{t('assign.actionCol')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reservation.rooms.map((rm, idx) => (
                        <tr
                          key={rm.id}
                          className="border-b border-[var(--color-border-subtle)] last:border-b-0"
                        >
                          <td className="px-3 py-2 font-medium">#{idx + 1}</td>
                          <td className="px-3 py-2">
                            <Badge variant="outline" className="font-[var(--font-mono)]">
                              {rm.roomClassCode}
                            </Badge>
                          </td>
                          <td className="px-3 py-2">
                            {rm.roomNumber ? (
                              <Badge variant="success" className="font-[var(--font-mono)]">
                                {rm.roomNumber}
                              </Badge>
                            ) : (
                              <Badge variant="warning">{t('assign.unassignedBadge')}</Badge>
                            )}
                          </td>
                          <td className="px-3 py-2 font-[var(--font-mono)] text-xs tabular-nums">
                            {formatDisplayDate(rm.arrivalAt)} – {formatDisplayDate(rm.departureAt)} ({rm.nights})
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant={getRoomStatusBadgeVariant(rm.status)} size="sm">
                              {t(`statuses.${rm.status}`)}
                            </Badge>
                          </td>
                          <td className="px-3 py-2 text-right font-[var(--font-mono)] tabular-nums">
                            {formatVnd(rm.totalVnd)} ₫
                          </td>
                          <td className="px-3 py-2 text-right font-[var(--font-mono)] font-semibold tabular-nums">
                            {formatVnd(rm.remainingVnd)} ₫
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {rm.status === 'TENTATIVE' ||
                              rm.status === 'CONFIRMED' ||
                              rm.status === 'IN_HOUSE' ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  onClick={() => setEditRoomSlot(rm)}
                                  leftIcon={<Pencil className="h-3 w-3" aria-hidden="true" />}
                                  data-testid={`overview-edit-room-${idx}`}
                                >
                                  {t('actions.editRoom')}
                                </Button>
                              ) : null}
                              {rm.status !== 'CANCELLED' && rm.status !== 'NO_SHOW' ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  onClick={() => setRegCardSlot(rm)}
                                  leftIcon={<Printer className="h-3 w-3" aria-hidden="true" />}
                                  data-testid={`overview-registration-card-${idx}`}
                                >
                                  {t('actions.registrationCard')}
                                </Button>
                              ) : null}
                              {rm.status === 'CANCELLED' || rm.status === 'NO_SHOW' ? (
                                <span className="text-xs text-[var(--color-text-muted)]">—</span>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Assign Rooms Tab */}
          <TabsContent value="assign">
            <ReservationAssignTab reservation={reservation} catalog={catalog} />
          </TabsContent>

          {/* Guests Tab */}
          <TabsContent value="guests" className="space-y-4">
            {reservation.rooms.length > 1 ? (
              <Card>
                <CardContent className="pt-4">
                  <FormField
                    label={t('header.selectRoomToEditGuests')}
                    htmlFor="det-guest-room-select"
                  >
                    <Select
                      id="det-guest-room-select"
                      value={activeGuestRoom?.id ?? null}
                      onValueChange={(v) => setSelectedRoomIdForGuests(v ?? '')}
                      options={reservation.rooms.map((rm, idx) => ({
                        value: rm.id,
                        label: `#${idx + 1} · ${rm.roomNumber ? `${t('header.roomLabelPrefix')} ${rm.roomNumber}` : t('header.unassignedSlot')} (${rm.roomClassCode})`,
                      }))}
                    />
                  </FormField>
                </CardContent>
              </Card>
            ) : null}

            <GuestsEditor
              guests={guestRows}
              onChange={(next) => {
                if (activeGuestRoom) {
                  setGuestDraft({ roomId: activeGuestRoom.id, rows: next });
                }
                setMissingHighlight(null);
              }}
              catalog={catalog}
              highlightedFieldPaths={
                missingHighlight && activeGuestRoom && missingHighlight.roomId === activeGuestRoom.id
                  ? missingHighlight.paths
                  : undefined
              }
              footerAction={
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={updateRoomMutation.isPending}
                  onClick={() => void handleSaveGuests()}
                  leftIcon={<Save className="h-3.5 w-3.5" aria-hidden="true" />}
                  data-testid="detail-save-guests"
                >
                  {updateRoomMutation.isPending ? t('actions.savingGuests') : t('actions.saveGuests')}
                </Button>
              }
            />
          </TabsContent>

          {/* Stay & Dated Pricing Tab */}
          <TabsContent value="stay">
            <ReservationStayTab
              reservation={reservation}
              catalog={catalog}
              onHighlightMissingFields={(rid, paths) => {
                setSelectedRoomIdForGuests(rid);
                setMissingHighlight({ roomId: rid, paths: new Set(paths) });
                setActiveTab('guests');
              }}
            />
          </TabsContent>
        </Tabs>
      </div>

      <EditRoomDialog
        open={Boolean(editRoomSlot)}
        onOpenChange={(open) => !open && setEditRoomSlot(null)}
        reservationId={reservation.id}
        slot={editRoomSlot}
        catalog={catalog}
      />

      <RegistrationCardPrintDialog
        open={Boolean(regCardSlot)}
        onOpenChange={(open) => !open && setRegCardSlot(null)}
        reservationCode={reservation.code}
        slot={regCardSlot}
      />

      {/* Cancel reservation dialog */}
      <Dialog open={cancelDialogOpen} onOpenChange={setCancelDialogOpen}>
        <DialogContent size="sm" closeLabel={tCommon('close')}>
          <DialogHeader>
            <DialogTitle>{t('dialogs.cancelReservationTitle')}</DialogTitle>
            <DialogDescription>
              {t('dialogs.cancelReservationDesc', { code: reservation.code })}
            </DialogDescription>
          </DialogHeader>
          <DialogBody>
            <FormField label={t('dialogs.cancelReasonLabel')} htmlFor="cancel-res-reason">
              <Textarea
                id="cancel-res-reason"
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder={t('dialogs.cancelReasonPlaceholder')}
              />
            </FormField>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelDialogOpen(false)}
              disabled={cancelReservationMutation.isPending}
            >
              {tCommon('cancel')}
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={cancelReservationMutation.isPending}
              onClick={() => void handleCancelBooking()}
              data-testid="confirm-cancel-reservation"
            >
              {t('dialogs.confirmCancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
