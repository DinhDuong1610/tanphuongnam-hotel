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
  CreditCard,
  RefreshCw,
  Save,
  Users,
} from 'lucide-react';
import { useAppLocale } from '@/i18n/locale-provider';
import {
  type ContactData,
  isApiClientError,
  useAvailability,
  useCatalog,
  useCreateIndividualReservation,
  usePricingQuote,
} from '@/lib/api';
import { features } from '@/lib/features';
import { IndividualGuestsTab } from './individual-guests-tab';
import { IndividualInfoTab } from './individual-info-tab';
import { IndividualPricingTab } from './individual-pricing-tab';
import {
  type IndividualReservationFormValues,
  type IndividualTabKey,
  buildIndividualFormSchema,
  computeReservationPricingSummary,
  computeStayNights,
  countTabErrors,
  createInitialIndividualFormValues,
  getFirstErrorTab,
  isDayUseStay,
  isValidIsoCalendarDate,
  parseReservationPrefillQuery,
  toCreateIndividualPayload,
} from './individual-reservation-schema';
import { QuickCompanyDialog, QuickContactDialog } from './quick-company-dialog';

export interface IndividualReservationFormProps {
  initialRoomId?: string | null;
  initialFrom?: string | null;
  initialTo?: string | null;
  onNavigate?: (path: string) => void;
}

export function IndividualReservationForm({
  initialRoomId,
  initialFrom,
  initialTo,
  onNavigate,
}: IndividualReservationFormProps) {
  const router = useRouter();
  const { locale } = useAppLocale();
  const t = useTranslations('reservations.individual');
  const tPages = useTranslations('pages.newIndividual');
  const tNav = useTranslations('nav.items');
  const tCommon = useTranslations('common');

  const catalogQuery = useCatalog();
  const createMutation = useCreateIndividualReservation();

  const [activeTab, setActiveTab] = React.useState<IndividualTabKey>('info');
  const [quickCompanyOpen, setQuickCompanyOpen] = React.useState(false);
  const [quickContactCompany, setQuickContactCompany] = React.useState<Company | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);

  const initialPrefill = React.useMemo(
    () =>
      parseReservationPrefillQuery(
        { roomId: initialRoomId, from: initialFrom, to: initialTo },
        catalogQuery.data,
      ),
    // Run only on initial query params so subsequent user edits are preserved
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
      buildIndividualFormSchema(
        {
          arrivalDateRequired: t('validation.arrivalDateRequired'),
          departureDateRequired: t('validation.departureDateRequired'),
          departureBeforeArrival: t('validation.departureBeforeArrival'),
          departureTimeBeforeArrival: t('validation.departureTimeBeforeArrival'),
          invalidTime: t('validation.invalidTime'),
          roomClassRequired: t('validation.roomClassRequired'),
          paymentMethodRequired: t('validation.paymentMethodRequired'),
          priceTypeRequired: t('validation.priceTypeRequired'),
          exchangeRateMin: t('validation.exchangeRateMin'),
          fixedPriceRequired: t('validation.fixedPriceRequired'),
          invalidUsd: t('validation.invalidUsd'),
          discountPercentRange: t('validation.discountPercentRange'),
          discountAmountMin: t('validation.discountAmountMin'),
          checkInRequiresRoom: t('validation.checkInRequiresRoom'),
          guestsRequired: t('validation.guestsRequired'),
          representativeRequired: t('validation.representativeRequired'),
          guestFullNameRequired: t('validation.guestFullNameRequired'),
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
    setError,
    clearErrors,
    trigger,
    getValues,
    formState: { errors },
  } = useForm<IndividualReservationFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: createInitialIndividualFormValues(initialPrefill),
    mode: 'onBlur',
  });

  const arrivalDate = useWatch({ control, name: 'arrivalDate' });
  const arrivalTime = useWatch({ control, name: 'arrivalTime' });
  const departureDate = useWatch({ control, name: 'departureDate' });
  const departureTime = useWatch({ control, name: 'departureTime' });
  const roomClassId = useWatch({ control, name: 'roomClassId' });
  const roomId = useWatch({ control, name: 'roomId' });
  const companyId = useWatch({ control, name: 'companyId' });
  const priceTypeId = useWatch({ control, name: 'priceTypeId' });
  const fixedPrice = useWatch({ control, name: 'fixedPrice' });
  const priceVnd = useWatch({ control, name: 'priceVnd' });
  const discountPercent = useWatch({ control, name: 'discountPercent' });
  const discountAmountVnd = useWatch({ control, name: 'discountAmountVnd' });
  const currency = useWatch({ control, name: 'currency' });
  const exchangeRate = useWatch({ control, name: 'exchangeRate' });
  const guests = useWatch({ control, name: 'guests' });

  const validDateRange =
    isValidIsoCalendarDate(arrivalDate) &&
    isValidIsoCalendarDate(departureDate) &&
    departureDate >= arrivalDate;

  const availabilityQuery = useAvailability(
    validDateRange ? arrivalDate : '',
    validDateRange ? departureDate : '',
  );

  const isFoc = isFocPriceType(priceTypeId);

  const quoteQuery = usePricingQuote(
    {
      roomClassId,
      from: validDateRange ? arrivalDate : '',
      to: validDateRange ? departureDate : '',
      priceTypeId: priceTypeId || undefined,
      priceVnd:
        !isFoc && fixedPrice && priceVnd !== null && priceVnd >= 0 ? priceVnd : null,
    },
    {
      enabled: Boolean(roomClassId && validDateRange),
    },
  );

  // Initialize catalog-dependent defaults once when catalog arrives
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

    if (!current.priceTypeId) {
      const standardPrice =
        catalog.priceTypes.find((pt) => !pt.isFoc && pt.code === 'CB') ??
        catalog.priceTypes.find((pt) => !pt.isFoc) ??
        catalog.priceTypes[0];
      if (standardPrice) {
        setValue('priceTypeId', standardPrice.id);
      }
    }

    if (initialPrefill.roomId && !current.roomClassId) {
      const prefillRoom = catalog.rooms.find((r) => r.id === initialPrefill.roomId);
      if (prefillRoom && !prefillRoom.hidden) {
        setValue('roomClassId', prefillRoom.roomClassId);
        setValue('roomId', prefillRoom.id);
      }
    }
  }, [catalogQuery.data, getValues, initialPrefill.roomId, setValue]);

  // Keep roomClassId and roomId consistent with availability whenever dates/availability update
  React.useEffect(() => {
    const avail = availabilityQuery.data;
    const catalog = catalogQuery.data;
    if (!avail || !catalog) return;

    const availableClasses = avail.byClass.filter((c) => c.free > 0);
    const currentClassId = getValues('roomClassId');
    const currentRoomId = getValues('roomId');

    if (!currentClassId) {
      const firstAvail = availableClasses[0];
      if (firstAvail) {
        setValue('roomClassId', firstAvail.roomClassId, { shouldValidate: true });
      }
      return;
    }

    const classStillAvailable = availableClasses.some((c) => c.roomClassId === currentClassId);
    if (!classStillAvailable) {
      setValue('roomId', null);
      setValue('roomClassId', availableClasses[0]?.roomClassId ?? '');
      return;
    }

    if (currentRoomId) {
      const stillFree = avail.freeRooms.some((r) => r.roomId === currentRoomId);
      const isHidden = catalog.rooms.some((r) => r.id === currentRoomId && r.hidden);
      if (!stillFree || isHidden) {
        setValue('roomId', null);
      }
    }
  }, [availabilityQuery.data, catalogQuery.data, getValues, setValue]);

  const prefillWarning = React.useMemo(() => {
    if (!initialPrefill.roomId || roomId || !availabilityQuery.data || !catalogQuery.data) {
      return null;
    }
    const isInitialStillFree = availabilityQuery.data.freeRooms.some(
      (r) => r.roomId === initialPrefill.roomId,
    );
    if (isInitialStillFree) return null;
    const initialRoom = catalogQuery.data.rooms.find((r) => r.id === initialPrefill.roomId);
    if (!initialRoom) return null;
    return t('info.prefillRoomUnavailable', { room: initialRoom.number });
  }, [availabilityQuery.data, catalogQuery.data, initialPrefill.roomId, roomId, t]);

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

  const summary = React.useMemo(
    () =>
      computeReservationPricingSummary({
        quoteTotalVnd: quoteQuery.data?.totalVnd ?? 0,
        isFoc,
        discountPercent,
        discountAmountVnd,
        depositVnd: 0,
      }),
    [quoteQuery.data?.totalVnd, isFoc, discountPercent, discountAmountVnd],
  );

  const tabErrors = countTabErrors(errors);
  const nights = computeStayNights(arrivalDate, departureDate);
  const dayUse = isDayUseStay(arrivalDate, departureDate);

  const selectedRoomClass = React.useMemo(
    () => catalogQuery.data?.roomClasses.find((rc) => rc.id === roomClassId) ?? null,
    [catalogQuery.data?.roomClasses, roomClassId],
  );

  const selectedRoom = React.useMemo(
    () => (roomId ? catalogQuery.data?.rooms.find((r) => r.id === roomId) ?? null : null),
    [catalogQuery.data?.rooms, roomId],
  );

  const representativeGuest = React.useMemo(
    () => guests.find((g) => g.isRepresentative) ?? null,
    [guests],
  );

  const onValidSubmit = async (values: IndividualReservationFormValues) => {
    setSubmitError(null);
    try {
      const payload = toCreateIndividualPayload(values, { isFoc });
      const created = await createMutation.mutateAsync(payload);
      toast({
        title: t('successToastTitle', { code: created.code }),
        description: t('successToastDesc', {
          room: created.rooms[0]?.roomNumber ?? t('summary.unassignedRoom'),
        }),
        variant: 'success',
      });
      navigateTo('/frontdesk');
    } catch (err) {
      if (isApiClientError(err)) {
        if (err.status === 409 || err.code === 'ROOM_OVERLAP') {
          const overlapMsg =
            locale === 'vi' ? err.message : t('errors.roomOverlap');
          setSubmitError(overlapMsg);
          setError('roomId', { type: 'server', message: overlapMsg });
          setActiveTab('info');
          void availabilityQuery.refetch();
          toast({
            title: t('errors.roomOverlapTitle'),
            description: overlapMsg,
            variant: 'danger',
          });
          return;
        }
        setSubmitError(err.message);
        toast({
          title: t('errors.submitFailedTitle'),
          description: err.message,
          variant: 'danger',
        });
        return;
      }
      setSubmitError(t('errors.generic'));
      toast({
        title: t('errors.submitFailedTitle'),
        description: t('errors.generic'),
        variant: 'danger',
      });
    }
  };

  const onInvalidSubmit = (formErrors: FieldErrors<IndividualReservationFormValues>) => {
    const counts = countTabErrors(formErrors);
    setActiveTab(getFirstErrorTab(counts, activeTab));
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

  return (
    <div className="flex flex-col">
      <PageHeader
        title={tPages('title')}
        description={tPages('description')}
        breadcrumbs={[
          { label: tNav('frontdesk'), href: '/frontdesk' },
          { label: tNav('newIndividual') },
        ]}
        badge={<Badge variant="brand">W — {t('badgeIndividual')}</Badge>}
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
            data-testid="reservation-submit-error"
            className="mb-4 flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-4 py-3 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          {/* Left: 3 Tabs */}
          <div className="min-w-0">
            <Tabs
              value={activeTab}
              onValueChange={(val) => setActiveTab(val as IndividualTabKey)}
            >
              <TabsList className="w-full overflow-x-auto">
                <TabsTrigger value="info" data-testid="tab-info">
                  <BedDouble className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.info')}</span>
                  {tabErrors.info > 0 ? (
                    <Badge variant="danger" className="ml-1" data-testid="tab-info-errors">
                      {tabErrors.info}
                    </Badge>
                  ) : null}
                </TabsTrigger>

                <TabsTrigger value="guests" data-testid="tab-guests">
                  <Users className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.guests')}</span>
                  <Badge variant={tabErrors.guests > 0 ? 'danger' : 'default'} className="ml-1">
                    {tabErrors.guests > 0 ? tabErrors.guests : guests.length}
                  </Badge>
                </TabsTrigger>

                <TabsTrigger value="pricing" data-testid="tab-pricing">
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>{t('tabs.pricing')}</span>
                  {tabErrors.pricing > 0 ? (
                    <Badge variant="danger" className="ml-1" data-testid="tab-pricing-errors">
                      {tabErrors.pricing}
                    </Badge>
                  ) : null}
                </TabsTrigger>
              </TabsList>

              <TabsContent value="info" forceMount className="data-[state=inactive]:hidden">
                <IndividualInfoTab
                  control={control}
                  register={register}
                  errors={errors}
                  setValue={setValue}
                  catalog={catalog}
                  availability={availabilityQuery.data}
                  availabilityLoading={availabilityQuery.isLoading}
                  onOpenQuickCompany={() => setQuickCompanyOpen(true)}
                  onOpenQuickContact={(comp) => setQuickContactCompany(comp)}
                  prefillWarning={prefillWarning}
                />
              </TabsContent>

              <TabsContent value="guests" forceMount className="data-[state=inactive]:hidden">
                <IndividualGuestsTab
                  control={control}
                  register={register}
                  errors={errors}
                  setValue={setValue}
                  clearErrors={clearErrors}
                  trigger={trigger}
                  catalog={catalog}
                />
              </TabsContent>

              <TabsContent value="pricing" forceMount className="data-[state=inactive]:hidden">
                <IndividualPricingTab
                  control={control}
                  register={register}
                  errors={errors}
                  setValue={setValue}
                  catalog={catalog}
                  isFoc={isFoc}
                  quoteData={quoteQuery.data}
                  quoteLoading={quoteQuery.isFetching}
                  quoteError={
                    quoteQuery.isError
                      ? isApiClientError(quoteQuery.error)
                        ? quoteQuery.error.message
                        : t('pricing.quoteErrorFallback')
                      : null
                  }
                  onRetryQuote={() => void quoteQuery.refetch()}
                  summary={summary}
                />
              </TabsContent>
            </Tabs>
          </div>

          {/* Right: Persistent Summary + Flags + Submit */}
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
                    <dt className="text-[var(--color-text-muted)]">{t('summary.roomClass')}</dt>
                    <dd className="font-medium text-right">
                      {selectedRoomClass ? `${selectedRoomClass.code} — ${selectedRoomClass.name}` : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">{t('summary.room')}</dt>
                    <dd className="font-[var(--font-mono)] font-semibold">
                      {selectedRoom ? selectedRoom.number : t('summary.unassignedRoom')}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[var(--color-text-muted)]">{t('summary.representative')}</dt>
                    <dd className="truncate font-medium text-right max-w-[180px]">
                      {representativeGuest?.fullName?.trim() || t('summary.noRepresentative')}
                    </dd>
                  </div>
                </dl>

                <div className="border-t border-[var(--color-border-subtle)] pt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-text-muted)]">{t('pricing.subtotalLabel')}</span>
                    <span className="font-[var(--font-mono)] tabular-nums">
                      {formatVnd(summary.subtotalVnd)} ₫
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[var(--color-text-muted)]">{t('pricing.discountTotalLabel')}</span>
                    <span className="font-[var(--font-mono)] text-[var(--color-warning-700)] tabular-nums">
                      -{formatVnd(summary.totalDiscountVnd)} ₫
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-1.5 text-[var(--text-base)] font-bold">
                    <span>{t('pricing.netTotalLabel')}</span>
                    <span
                      className="font-[var(--font-mono)] text-[var(--color-brand-700)] tabular-nums"
                      data-testid="summary-total-vnd"
                    >
                      {formatVnd(summary.totalVnd)} ₫
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-text-muted)]">
                    <span>{t('pricing.depositLabel')}</span>
                    <span className="font-[var(--font-mono)] tabular-nums">0 ₫</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 font-semibold">
                    <span>{t('pricing.remainingLabel')}</span>
                    <span
                      className="font-[var(--font-mono)] tabular-nums"
                      data-testid="summary-remaining-vnd"
                    >
                      {formatVnd(summary.remainingVnd)} ₫
                    </span>
                  </div>
                  {currency === 'USD' && exchangeRate > 0 ? (
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--color-text-muted)]">
                      <span>USD</span>
                      <span className="font-[var(--font-mono)] tabular-nums">
                        {(summary.totalVnd / exchangeRate).toFixed(2)} USD
                      </span>
                    </div>
                  ) : null}
                </div>

                {/* Flags */}
                <div className="border-t border-[var(--color-border-subtle)] pt-3 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    {t('flags.title')}
                  </div>

                  <Controller
                    control={control}
                    name="confirmed"
                    render={({ field }) => (
                      <Checkbox
                        id="flag-confirmed"
                        data-testid="flag-confirmed"
                        label={t('flags.confirmed')}
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                      />
                    )}
                  />

                  <Controller
                    control={control}
                    name="checkInNow"
                    render={({ field }) => (
                      <Checkbox
                        id="flag-checkin-now"
                        data-testid="flag-checkin-now"
                        label={t('flags.checkInNow')}
                        description={t('flags.checkInNowHint')}
                        checked={field.value}
                        onCheckedChange={(checked) => {
                          const next = checked === true;
                          field.onChange(next);
                          if (next) {
                            setValue('confirmed', true, { shouldDirty: true });
                          }
                        }}
                      />
                    )}
                  />

                  {features.invoices ? (
                    <Controller
                      control={control}
                      name="hidePriceOnInvoice"
                      render={({ field }) => (
                        <Checkbox
                          id="flag-hide-price"
                          data-testid="flag-hide-price"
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
                        id="flag-show-guest-name"
                        data-testid="flag-show-guest-name"
                        label={t('flags.showGuestName')}
                        checked={field.value}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                      />
                    )}
                  />

                  {companyId ? (
                    <Controller
                      control={control}
                      name="companyPaysRoom"
                      render={({ field }) => (
                        <Checkbox
                          id="flag-company-pays-room"
                          data-testid="flag-company-pays-room"
                          label={t('flags.companyPaysRoom')}
                          checked={field.value}
                          onCheckedChange={(checked) => field.onChange(checked === true)}
                        />
                      )}
                    />
                  ) : null}
                </div>
              </CardContent>

              <CardFooter className="flex flex-col gap-2">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  loading={createMutation.isPending}
                  leftIcon={
                    createMutation.isPending ? undefined : (
                      <Save className="h-4 w-4" aria-hidden="true" />
                    )
                  }
                  data-testid="submit-individual-reservation"
                >
                  {createMutation.isPending ? t('submitting') : t('submitButton')}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  asChild
                >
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
