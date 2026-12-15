'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Controller, type FieldErrors, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import type { Company } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  PageHeader,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  formatDisplayDate,
  formatVnd,
  toast,
} from '@tpn/ui';
import {
  AlertCircle,
  ArrowLeft,
  BedDouble,
  FileText,
  RefreshCw,
  Save,
  Users,
} from 'lucide-react';
import {
  type ContactData,
  isApiClientError,
  reservationsApi,
  useAvailability,
  useCatalog,
  useCreateGroupReservation,
} from '@/lib/api';
import { features } from '@/lib/features';
import { GroupInfoTab } from './group-info-tab';
import { GroupRoomsTab } from './group-rooms-tab';
import {
  type GroupReservationFormValues,
  type GroupTabKey,
  buildGroupFormSchema,
  computeGroupTotalsSummary,
  countGroupTabErrors,
  createInitialGroupFormValues,
  getFirstGroupErrorTab,
  toCreateGroupPayload,
  toRoomGuestInputs,
} from './group-reservation-schema';
import { GuestsEditor, type GuestRowFieldErrors } from './guests-editor';
import {
  computeStayNights,
  isDayUseStay,
  isValidIsoCalendarDate,
  parseReservationPrefillQuery,
} from './individual-reservation-schema';
import { QuickCompanyDialog, QuickContactDialog } from './quick-company-dialog';

export interface GroupReservationFormProps {
  initialRoomId?: string | null;
  initialFrom?: string | null;
  initialTo?: string | null;
  onNavigate?: (path: string) => void;
}

export function GroupReservationForm({
  initialRoomId,
  initialFrom,
  initialTo,
  onNavigate,
}: GroupReservationFormProps) {
  const router = useRouter();
  const t = useTranslations('reservations.group');
  const tPages = useTranslations('pages.newGroup');
  const tNav = useTranslations('nav.items');
  const tCommon = useTranslations('common');

  const catalogQuery = useCatalog();
  const createGroupMutation = useCreateGroupReservation();

  const [activeTab, setActiveTab] = React.useState<GroupTabKey>('info');
  const [quickCompanyOpen, setQuickCompanyOpen] = React.useState(false);
  const [quickContactCompany, setQuickContactCompany] = React.useState<Company | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const initialPrefill = React.useMemo(
    () =>
      parseReservationPrefillQuery(
        { roomId: initialRoomId, from: initialFrom, to: initialTo },
        catalogQuery.data,
      ),
    // Run only once for initial URL prefill
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialRoomId, initialFrom, initialTo],
  );

  const isFocPriceType = React.useCallback(
    (priceTypeId: string) =>
      Boolean(catalogQuery.data?.priceTypes.find((pt) => pt.id === priceTypeId)?.isFoc),
    [catalogQuery.data?.priceTypes],
  );

  const formSchema = React.useMemo(
    () =>
      buildGroupFormSchema(
        {
          groupNameRequired: t('validation.groupNameRequired'),
          arrivalDateRequired: t('validation.arrivalDateRequired'),
          departureDateRequired: t('validation.departureDateRequired'),
          departureBeforeArrival: t('validation.departureBeforeArrival'),
          departureTimeBeforeArrival: t('validation.departureTimeBeforeArrival'),
          invalidTime: t('validation.invalidTime'),
          paymentMethodRequired: t('validation.paymentMethodRequired'),
          exchangeRateMin: t('validation.exchangeRateMin'),
          linesRequired: t('validation.linesRequired'),
          lineClassRequired: t('validation.lineClassRequired'),
          lineQuantityRange: t('validation.lineQuantityRange'),
          linePersonsRange: t('validation.linePersonsRange'),
          linePriceTypeRequired: t('validation.linePriceTypeRequired'),
          lineFixedPriceRequired: t('validation.lineFixedPriceRequired'),
          invalidUsd: t('validation.invalidUsd'),
          discountPercentRange: t('validation.discountPercentRange'),
          discountAmountMin: t('validation.discountAmountMin'),
          guestFullNameRequired: t('validation.guestFullNameRequired'),
          representativeMaxOne: t('validation.representativeMaxOne'),
          invalidEmail: t('validation.invalidEmail'),
          invalidDate: t('validation.invalidDate'),
        },
        isFocPriceType,
      ),
    [t, isFocPriceType],
  );

  const {
    control,
    register,
    handleSubmit,
    setValue,
    clearErrors,
    getValues,
    formState: { errors },
  } = useForm<GroupReservationFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: createInitialGroupFormValues(initialPrefill),
    mode: 'onBlur',
  });

  const groupName = useWatch({ control, name: 'groupName' });
  const arrivalDate = useWatch({ control, name: 'arrivalDate' });
  const arrivalTime = useWatch({ control, name: 'arrivalTime' });
  const departureDate = useWatch({ control, name: 'departureDate' });
  const departureTime = useWatch({ control, name: 'departureTime' });
  const companyId = useWatch({ control, name: 'companyId' });
  const currency = useWatch({ control, name: 'currency' });
  const exchangeRate = useWatch({ control, name: 'exchangeRate' });
  const lines = useWatch({ control, name: 'lines' }) ?? [];
  const guests = useWatch({ control, name: 'guests' }) ?? [];

  const validDateRange =
    isValidIsoCalendarDate(arrivalDate) &&
    isValidIsoCalendarDate(departureDate) &&
    departureDate >= arrivalDate;

  const availabilityQuery = useAvailability(
    validDateRange ? arrivalDate : '',
    validDateRange ? departureDate : '',
  );

  const defaultsInitializedRef = React.useRef(false);
  React.useEffect(() => {
    const catalog = catalogQuery.data;
    if (!catalog || defaultsInitializedRef.current) return;
    defaultsInitializedRef.current = true;

    const current = getValues();
    if (!current.paymentMethodId) {
      const cashMethod =
        catalog.paymentMethods.find((pm) => pm.code === 'CASH') ?? catalog.paymentMethods[0];
      if (cashMethod) {
        setValue('paymentMethodId', cashMethod.id);
      }
    }

    const defaultPt =
      catalog.priceTypes.find((pt) => !pt.isFoc && pt.code === 'CB') ??
      catalog.priceTypes.find((pt) => !pt.isFoc) ??
      catalog.priceTypes[0];

    const firstClass =
      (initialPrefill.roomId
        ? catalog.rooms.find((r) => r.id === initialPrefill.roomId)?.roomClassId
        : null) ??
      catalog.roomClasses.find((rc) => rc.code !== 'DOOM')?.id ??
      catalog.roomClasses[0]?.id ??
      '';

    if (current.lines.length > 0) {
      current.lines.forEach((line, idx) => {
        if (!line.roomClassId && firstClass) {
          setValue(`lines.${idx}.roomClassId`, firstClass);
        }
        if (!line.priceTypeId && defaultPt) {
          setValue(`lines.${idx}.priceTypeId`, defaultPt.id);
        }
      });
    }
  }, [catalogQuery.data, getValues, initialPrefill.roomId, setValue]);

  const navigateTo = React.useCallback(
    (path: string) => {
      if (onNavigate) {
        onNavigate(path);
      } else {
        router.push(path);
      }
    },
    [onNavigate, router],
  );

  const nights = computeStayNights(arrivalDate, departureDate);
  const dayUse = isDayUseStay(arrivalDate, departureDate);
  const tabErrors = countGroupTabErrors(errors);

  const guestRowErrors = React.useMemo<Record<number, GuestRowFieldErrors>>(() => {
    const result: Record<number, GuestRowFieldErrors> = {};
    if (Array.isArray(errors.guests)) {
      errors.guests.forEach((err, idx) => {
        if (!err || typeof err !== 'object') return;
        result[idx] = {
          fullName: err.fullName?.message,
          dob: err.dob?.message,
          email: err.email?.message,
          entryDate: err.entryDate?.message,
        };
      });
    }
    return result;
  }, [errors.guests]);

  const onValidSubmit = async (values: GroupReservationFormValues) => {
    setSubmitError(null);
    try {
      const payload = toCreateGroupPayload(values, isFocPriceType);
      const created = await createGroupMutation.mutateAsync(payload);

      if (values.guests.length > 0 && created.rooms[0]) {
        try {
          await reservationsApi.updateRoom(created.rooms[0].id, {
            guests: toRoomGuestInputs(values.guests),
          });
        } catch {
          toast({
            title: t('errors.guestAttachWarning'),
            variant: 'warning',
          });
        }
      }

      toast({
        title: t('successToastTitle', { code: created.code }),
        description: t('successToastDesc', {
          rooms: created.rooms.length,
          groupName: created.groupName ?? created.code,
        }),
        variant: 'success',
        actionLabel: t('openDetailAction'),
        onAction: () => navigateTo(`/reservations/${created.id}`),
      });
      navigateTo('/frontdesk');
    } catch (err) {
      const message = isApiClientError(err) ? err.message : t('errors.generic');
      setSubmitError(message);
      toast({
        title: t('errors.submitFailedTitle'),
        description: message,
        variant: 'danger',
      });
    }
  };

  const onInvalidSubmit = (formErrors: FieldErrors<GroupReservationFormValues>) => {
    const counts = countGroupTabErrors(formErrors);
    setActiveTab(getFirstGroupErrorTab(counts, activeTab));
  };

  if (catalogQuery.isLoading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <Spinner size="md" />
        <p className="text-[var(--text-sm)] text-[var(--color-text-muted)]">
          {tCommon('loading')}
        </p>
      </div>
    );
  }

  if (catalogQuery.isError || !catalogQuery.data) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <AlertCircle className="h-8 w-8 text-[var(--color-danger-600)]" aria-hidden="true" />
            <p className="font-semibold text-[var(--color-text)]">{t('errors.catalogLoadFailed')}</p>
            <Button
              type="button"
              variant="outline"
              onClick={() => void catalogQuery.refetch()}
              leftIcon={<RefreshCw className="h-4 w-4" />}
            >
              {tCommon('retry')}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const catalog = catalogQuery.data;
  const totals = computeGroupTotalsSummary(lines, nights, catalog);

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tNav('frontdesk'), href: '/frontdesk' },
          { label: tNav('newGroup') },
        ]}
        badge={<Badge variant="brand">B — {t('badgeGroup')}</Badge>}
        actions={
          <Button variant="outline" size="sm" asChild leftIcon={<ArrowLeft className="h-3.5 w-3.5" />}>
            <Link href="/frontdesk">{tCommon('backToFrontdesk')}</Link>
          </Button>
        }
      />

      <form
        onSubmit={handleSubmit(onValidSubmit, onInvalidSubmit)}
        noValidate
        className="mx-auto w-full max-w-[1440px] px-4 py-4 sm:px-6"
      >
        {submitError ? (
          <div
            role="alert"
            data-testid="group-submit-error"
            className="mb-4 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-4 py-3 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <div className="min-w-0">
            <Tabs value={activeTab} onValueChange={(val) => setActiveTab(val as GroupTabKey)}>
              <TabsList className="w-full overflow-x-auto">
                <TabsTrigger value="info" data-testid="group-tab-info">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.info')}</span>
                  {tabErrors.info > 0 ? (
                    <Badge variant="danger" className="ml-1">
                      {tabErrors.info}
                    </Badge>
                  ) : null}
                </TabsTrigger>

                <TabsTrigger value="rooms" data-testid="group-tab-rooms">
                  <BedDouble className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.rooms')}</span>
                  <Badge variant={tabErrors.rooms > 0 ? 'danger' : 'default'} className="ml-1">
                    {tabErrors.rooms > 0 ? tabErrors.rooms : totals.totalRooms}
                  </Badge>
                </TabsTrigger>

                <TabsTrigger value="guests" data-testid="group-tab-guests">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.guests')}</span>
                  <Badge variant={tabErrors.guests > 0 ? 'danger' : 'default'} className="ml-1">
                    {tabErrors.guests > 0 ? tabErrors.guests : guests.length}
                  </Badge>
                </TabsTrigger>
              </TabsList>

              <TabsContent value="info" forceMount className="data-[state=inactive]:hidden">
                <GroupInfoTab
                  control={control}
                  register={register}
                  errors={errors}
                  setValue={setValue}
                  catalog={catalog}
                  onOpenQuickCompany={() => setQuickCompanyOpen(true)}
                  onOpenQuickContact={(comp) => setQuickContactCompany(comp)}
                />
              </TabsContent>

              <TabsContent value="rooms" forceMount className="data-[state=inactive]:hidden">
                <GroupRoomsTab
                  control={control}
                  register={register}
                  errors={errors}
                  setValue={setValue}
                  catalog={catalog}
                  availability={availabilityQuery.data}
                  availabilityLoading={availabilityQuery.isLoading}
                  nights={nights}
                />
              </TabsContent>

              <TabsContent value="guests" forceMount className="data-[state=inactive]:hidden">
                <GuestsEditor
                  guests={guests}
                  onChange={(nextGuests) => {
                    setValue('guests', nextGuests, { shouldDirty: true, shouldValidate: false });
                    clearErrors('guests');
                  }}
                  catalog={catalog}
                  headerHint={t('guests.groupHint')}
                  listError={errors.guests?.message || errors.guests?.root?.message}
                  rowErrors={guestRowErrors}
                />
              </TabsContent>
            </Tabs>
          </div>

          <aside className="space-y-4 lg:sticky lg:top-[calc(var(--header-height)+1rem)]">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-[var(--text-md)]">
                  <span>{t('summary.title')}</span>
                  {nights > 0 ? (
                    <Badge variant={dayUse ? 'warning' : 'brand'}>
                      {dayUse ? tCommon('dayUse') : tCommon('nightCount', { count: nights })}
                    </Badge>
                  ) : null}
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-3 text-[var(--text-sm)]">
                <dl className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">{t('summary.groupName')}</dt>
                    <dd className="max-w-[190px] truncate text-right font-semibold">
                      {groupName.trim() || t('summary.noGroupName')}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">{t('summary.arrival')}</dt>
                    <dd className="font-[var(--font-mono)] font-medium tabular-nums">
                      {arrivalDate ? `${formatDisplayDate(arrivalDate)} ${arrivalTime}` : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">{t('summary.departure')}</dt>
                    <dd className="font-[var(--font-mono)] font-medium tabular-nums">
                      {departureDate ? `${formatDisplayDate(departureDate)} ${departureTime}` : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">{t('summary.totalLines')}</dt>
                    <dd className="font-[var(--font-mono)] font-medium">{lines.length}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">{t('summary.totalRooms')}</dt>
                    <dd
                      className="font-[var(--font-mono)] font-bold"
                      data-testid="group-summary-total-rooms"
                    >
                      {totals.totalRooms}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-1.5 border-t border-[var(--color-border-subtle)] pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-text-muted)]">{t('summary.subtotalLabel')}</span>
                    <span className="font-[var(--font-mono)] tabular-nums">
                      {formatVnd(totals.subtotalVnd)} ₫
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-text-muted)]">
                      {t('summary.discountTotalLabel')}
                    </span>
                    <span className="font-[var(--font-mono)] text-[var(--color-warning-700)] tabular-nums">
                      -{formatVnd(totals.totalDiscountVnd)} ₫
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-1.5 text-[var(--text-base)] font-bold">
                    <span>{t('summary.netTotalLabel')}</span>
                    <span
                      className="font-[var(--font-mono)] text-[var(--color-brand-700)] tabular-nums"
                      data-testid="group-summary-total-vnd"
                    >
                      {formatVnd(totals.totalVnd)} ₫
                    </span>
                  </div>
                  {currency === 'USD' && exchangeRate > 0 ? (
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-text-muted)]">
                      <span>USD</span>
                      <span className="font-[var(--font-mono)] tabular-nums">
                        {(totals.totalVnd / exchangeRate).toFixed(2)} USD
                      </span>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2.5 border-t border-[var(--color-border-subtle)] pt-3">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    {t('flags.title')}
                  </div>

                  <Controller
                    control={control}
                    name="confirmed"
                    render={({ field }) => (
                      <Checkbox
                        id="grp-flag-confirmed"
                        data-testid="group-flag-confirmed"
                        label={t('flags.confirmed')}
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                      />
                    )}
                  />

                  {features.invoices ? (
                    <Controller
                      control={control}
                      name="hidePriceOnInvoice"
                      render={({ field }) => (
                        <Checkbox
                          id="grp-flag-hide-price"
                          label={t('flags.hidePriceOnInvoice')}
                          checked={field.value}
                          onCheckedChange={(checked) => field.onChange(checked === true)}
                        />
                      )}
                    />
                  ) : null}

                  <Controller
                    control={control}
                    name="showGuestName"
                    render={({ field }) => (
                      <Checkbox
                        id="grp-flag-show-guest-name"
                        label={t('flags.showGuestName')}
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                      />
                    )}
                  />

                  {companyId ? (
                    <>
                      <Controller
                        control={control}
                        name="companyPaysRoom"
                        render={({ field }) => (
                          <Checkbox
                            id="grp-flag-company-pays-room"
                            label={t('flags.companyPaysRoom')}
                            checked={field.value}
                            onCheckedChange={(checked) => field.onChange(checked === true)}
                          />
                        )}
                      />
                      <Controller
                        control={control}
                        name="companyPaysService"
                        render={({ field }) => (
                          <Checkbox
                            id="grp-flag-company-pays-service"
                            label={t('flags.companyPaysService')}
                            checked={field.value}
                            onCheckedChange={(checked) => field.onChange(checked === true)}
                          />
                        )}
                      />
                    </>
                  ) : null}
                </div>
              </CardContent>

              <CardFooter className="flex flex-col gap-2">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  loading={createGroupMutation.isPending}
                  leftIcon={
                    createGroupMutation.isPending ? undefined : (
                      <Save className="h-4 w-4" aria-hidden="true" />
                    )
                  }
                  data-testid="submit-group-reservation"
                >
                  {createGroupMutation.isPending ? t('submitting') : t('submitButton')}
                </Button>

                <Button type="button" variant="ghost" size="sm" className="w-full" asChild>
                  <Link href="/frontdesk">{tCommon('cancel')}</Link>
                </Button>
              </CardFooter>
            </Card>
          </aside>
        </div>
      </form>

      <QuickCompanyDialog
        open={quickCompanyOpen}
        onOpenChange={setQuickCompanyOpen}
        onCreated={(company) => {
          setValue('companyId', company.id, { shouldDirty: true, shouldValidate: true });
          setValue('contactId', null, { shouldDirty: true });
        }}
      />

      <QuickContactDialog
        open={Boolean(quickContactCompany)}
        company={quickContactCompany}
        onOpenChange={(open) => {
          if (!open) setQuickContactCompany(null);
        }}
        onCreated={(contact: ContactData) => {
          setValue('contactId', contact.id, { shouldDirty: true, shouldValidate: true });
          if (!getValues('bookerName').trim()) {
            setValue('bookerName', contact.name);
          }
          if (!getValues('bookerPhone').trim() && contact.phone) {
            setValue('bookerPhone', contact.phone);
          }
          if (!getValues('bookerEmail').trim() && contact.email) {
            setValue('bookerEmail', contact.email);
          }
        }}
      />
    </div>
  );
}
