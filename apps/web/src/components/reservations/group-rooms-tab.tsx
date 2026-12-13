'use client';

import * as React from 'react';
import {
  Controller,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormSetValue,
  useFieldArray,
  useWatch,
} from 'react-hook-form';
import { useTranslations } from 'next-intl';
import type { CatalogResponse } from '@tpn/contracts';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  FormField,
  Input,
  MoneyInput,
  NumberInput,
  Select,
  type SelectOption,
  Switch,
  formatVnd,
} from '@tpn/ui';
import { AlertCircle, AlertTriangle, BedDouble, Plus, Trash2 } from 'lucide-react';
import type { AvailabilityData } from '@/lib/api';
import {
  type GroupReservationFormValues,
  computeGroupLinePricing,
  createEmptyGroupRoomLine,
} from './group-reservation-schema';

export interface GroupRoomsTabProps {
  control: Control<GroupReservationFormValues>;
  register: UseFormRegister<GroupReservationFormValues>;
  errors: FieldErrors<GroupReservationFormValues>;
  setValue: UseFormSetValue<GroupReservationFormValues>;
  catalog: CatalogResponse;
  availability: AvailabilityData | undefined;
  availabilityLoading: boolean;
  nights: number;
}

export function GroupRoomsTab({
  control,
  register,
  errors,
  setValue,
  catalog,
  availability,
  availabilityLoading,
  nights,
}: GroupRoomsTabProps) {
  const t = useTranslations('reservations.group.rooms');
  const tCommon = useTranslations('common');

  const { fields, append, remove } = useFieldArray({
    control,
    name: 'lines',
  });

  const lines = useWatch({ control, name: 'lines' }) ?? [];

  const defaultPriceTypeId = React.useMemo(
    () =>
      catalog.priceTypes.find((pt) => !pt.isFoc && pt.code === 'CB')?.id ??
      catalog.priceTypes.find((pt) => !pt.isFoc)?.id ??
      catalog.priceTypes[0]?.id ??
      '',
    [catalog.priceTypes],
  );

  const availByClassId = React.useMemo(() => {
    const map = new Map<string, AvailabilityData['byClass'][number]>();
    for (const item of availability?.byClass ?? []) {
      map.set(item.roomClassId, item);
    }
    return map;
  }, [availability]);

  const roomClassOptions = React.useMemo<SelectOption[]>(
    () =>
      catalog.roomClasses.map((rc) => {
        const av = availByClassId.get(rc.id);
        const freeDesc = av
          ? `${t('availableCount', { free: av.free, total: av.total })} · ${formatVnd(rc.rackRateVnd)} ₫`
          : `${formatVnd(rc.rackRateVnd)} ₫`;
        return {
          value: rc.id,
          label: `${rc.code} — ${rc.name}`,
          description: freeDesc,
          keywords: `${rc.code} ${rc.name}`,
        };
      }),
    [availByClassId, catalog.roomClasses, t],
  );

  const priceTypeOptions = React.useMemo<SelectOption[]>(
    () =>
      catalog.priceTypes.map((pt) => ({
        value: pt.id,
        label: pt.name,
        description: pt.isFoc ? t('focBadge') : undefined,
      })),
    [catalog.priceTypes, t],
  );

  const linesListError = errors.lines?.message || errors.lines?.root?.message || undefined;

  const handleAddLine = () => {
    const usedIds = new Set(lines.map((l) => l.roomClassId));
    const nextClass =
      catalog.roomClasses.find((rc) => !usedIds.has(rc.id) && rc.code !== 'DOOM') ??
      catalog.roomClasses[0];
    append(
      createEmptyGroupRoomLine({
        roomClassId: nextClass?.id ?? '',
        priceTypeId: defaultPriceTypeId,
        personsPerRoom: nextClass?.stdPersons ?? 2,
      }),
    );
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-[var(--text-md)]">
            <BedDouble className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
            <span>{t('sectionTitle')}</span>
            <Badge variant="default">{fields.length}</Badge>
          </CardTitle>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleAddLine}
            leftIcon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            data-testid="add-group-line-button"
          >
            {t('addLineButton')}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {linesListError ? (
          <div
            role="alert"
            data-testid="group-lines-error"
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{linesListError}</span>
          </div>
        ) : null}

        {fields.length === 0 ? (
          <EmptyState
            icon={<BedDouble className="h-5 w-5" />}
            title={t('emptyTitle')}
            description={t('emptyDesc')}
            action={
              <Button
                type="button"
                size="sm"
                onClick={handleAddLine}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
              >
                {t('addLineButton')}
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {fields.map((fieldItem, idx) => {
              const line = lines[idx];
              if (!line) return null;
              const rowErrors = Array.isArray(errors.lines) ? errors.lines[idx] : undefined;
              const rc = catalog.roomClasses.find((item) => item.id === line.roomClassId);
              const av = line.roomClassId ? availByClassId.get(line.roomClassId) : undefined;
              const pt = catalog.priceTypes.find((item) => item.id === line.priceTypeId);
              const isFoc = Boolean(pt?.isFoc);
              const linePricing = computeGroupLinePricing(line, nights, catalog);
              const totalSelectedForClass = lines
                .filter((l) => l.roomClassId === line.roomClassId)
                .reduce((acc, l) => acc + Math.max(0, l.quantity), 0);
              const remainingFree = av ? av.free - totalSelectedForClass : null;
              const exceedsFree = av !== undefined && totalSelectedForClass > av.free;

              return (
                <div
                  key={fieldItem.id}
                  data-testid={`group-line-${idx}`}
                  className="space-y-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-border-subtle)] pb-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-brand-50)] text-xs font-bold text-[var(--color-brand-700)]">
                        {idx + 1}
                      </span>
                      <span className="font-semibold text-[var(--color-text)]">
                        {rc ? `${rc.code} — ${rc.name}` : t('roomClassPlaceholder')}
                      </span>
                      {av ? (
                        <Badge variant={av.free > 0 ? 'info' : 'warning'}>
                          {t('availableCount', { free: av.free, total: av.total })}
                        </Badge>
                      ) : null}
                      {remainingFree !== null ? (
                        <span className="text-xs text-[var(--color-text-muted)]">
                          {t('remainingAfterSelect', { remaining: remainingFree })}
                        </span>
                      ) : null}
                      {isFoc ? <Badge variant="brand">{t('focBadge')}</Badge> : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className="font-[var(--font-mono)] text-[var(--text-sm)] font-bold text-[var(--color-brand-700)] tabular-nums"
                        data-testid={`group-line-total-${idx}`}
                      >
                        {formatVnd(linePricing.lineTotalVnd)} ₫
                      </span>
                      {fields.length > 1 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => remove(idx)}
                          aria-label={t('removeLineAria', { index: idx + 1 })}
                          data-testid={`remove-group-line-${idx}`}
                          className="text-[var(--color-danger-600)] hover:bg-[var(--color-danger-50)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {exceedsFree && av ? (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-1.5 text-xs font-medium text-[var(--color-warning-700)]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {t('exceedsAvailableWarning', {
                          qty: totalSelectedForClass,
                          free: av.free,
                        })}
                      </span>
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <FormField
                      label={t('roomClassLabel')}
                      htmlFor={`grp-line-class-${idx}`}
                      required
                      error={rowErrors?.roomClassId?.message}
                      className="sm:col-span-2"
                    >
                      <Controller
                        control={control}
                        name={`lines.${idx}.roomClassId`}
                        render={({ field }) => (
                          <Select
                            id={`grp-line-class-${idx}`}
                            options={roomClassOptions}
                            value={field.value || null}
                            onValueChange={(next) => {
                              const nextId = next ?? '';
                              field.onChange(nextId);
                              const matchedRc = catalog.roomClasses.find((c) => c.id === nextId);
                              if (matchedRc) {
                                setValue(`lines.${idx}.personsPerRoom`, matchedRc.stdPersons);
                                if (line.fixedPrice) {
                                  setValue(`lines.${idx}.priceVnd`, matchedRc.rackRateVnd);
                                  setValue(`lines.${idx}.priceUsd`, matchedRc.rackRateUsd);
                                }
                              }
                            }}
                            placeholder={t('roomClassPlaceholder')}
                            emptyMessage={t('noClassesAvailable')}
                            searchable
                            loading={availabilityLoading}
                            error={Boolean(rowErrors?.roomClassId)}
                          />
                        )}
                      />
                    </FormField>

                    <FormField
                      label={t('quantityLabel')}
                      htmlFor={`grp-line-qty-${idx}`}
                      required
                      error={rowErrors?.quantity?.message}
                    >
                      <Controller
                        control={control}
                        name={`lines.${idx}.quantity`}
                        render={({ field }) => (
                          <NumberInput
                            id={`grp-line-qty-${idx}`}
                            data-testid={`group-line-qty-${idx}`}
                            min={1}
                            max={50}
                            showSteppers
                            value={field.value}
                            onValueChange={(val) => field.onChange(val ?? 1)}
                            error={Boolean(rowErrors?.quantity)}
                          />
                        )}
                      />
                    </FormField>

                    <FormField
                      label={t('personsPerRoomLabel')}
                      htmlFor={`grp-line-persons-${idx}`}
                      error={rowErrors?.personsPerRoom?.message}
                    >
                      <Controller
                        control={control}
                        name={`lines.${idx}.personsPerRoom`}
                        render={({ field }) => (
                          <NumberInput
                            id={`grp-line-persons-${idx}`}
                            min={1}
                            max={10}
                            showSteppers
                            value={field.value}
                            onValueChange={(val) => field.onChange(val ?? 2)}
                            error={Boolean(rowErrors?.personsPerRoom)}
                          />
                        )}
                      />
                    </FormField>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <FormField
                      label={t('priceTypeLabel')}
                      htmlFor={`grp-line-pricetype-${idx}`}
                      required
                      error={rowErrors?.priceTypeId?.message}
                    >
                      <Controller
                        control={control}
                        name={`lines.${idx}.priceTypeId`}
                        render={({ field }) => (
                          <Select
                            id={`grp-line-pricetype-${idx}`}
                            options={priceTypeOptions}
                            value={field.value || null}
                            onValueChange={(next) => {
                              const id = next ?? '';
                              field.onChange(id);
                              const nextPt = catalog.priceTypes.find((p) => p.id === id);
                              if (nextPt?.isFoc) {
                                setValue(`lines.${idx}.fixedPrice`, false);
                                setValue(`lines.${idx}.priceVnd`, null);
                                setValue(`lines.${idx}.priceUsd`, '');
                              }
                            }}
                            error={Boolean(rowErrors?.priceTypeId)}
                          />
                        )}
                      />
                    </FormField>

                    {!isFoc ? (
                      <>
                        <div className="flex items-end pb-1">
                          <Controller
                            control={control}
                            name={`lines.${idx}.fixedPrice`}
                            render={({ field }) => (
                              <Switch
                                id={`grp-line-fixed-${idx}`}
                                data-testid={`group-line-fixed-${idx}`}
                                label={t('fixedPriceLabel')}
                                checked={field.value}
                                onCheckedChange={(checked) => {
                                  field.onChange(checked);
                                  if (checked && rc) {
                                    setValue(`lines.${idx}.priceVnd`, rc.rackRateVnd);
                                    setValue(`lines.${idx}.priceUsd`, rc.rackRateUsd);
                                  } else if (!checked) {
                                    setValue(`lines.${idx}.priceVnd`, null);
                                    setValue(`lines.${idx}.priceUsd`, '');
                                  }
                                }}
                              />
                            )}
                          />
                        </div>

                        <FormField
                          label={t('discountPercentLabel')}
                          htmlFor={`grp-line-disc-pct-${idx}`}
                          error={rowErrors?.discountPercent?.message}
                        >
                          <div className="space-y-1">
                            <Controller
                              control={control}
                              name={`lines.${idx}.discountPercent`}
                              render={({ field }) => (
                                <NumberInput
                                  id={`grp-line-disc-pct-${idx}`}
                                  data-testid={`group-line-disc-pct-${idx}`}
                                  min={0}
                                  max={100}
                                  value={field.value}
                                  onValueChange={(val) => field.onChange(val ?? 0)}
                                  error={Boolean(rowErrors?.discountPercent)}
                                />
                              )}
                            />
                            <div className="flex flex-wrap gap-1">
                              {[0, ...catalog.discountPresets.map((p) => p.percent)].map((pct) => (
                                <Button
                                  key={pct}
                                  type="button"
                                  size="xs"
                                  variant={line.discountPercent === pct ? 'primary' : 'outline'}
                                  onClick={() => setValue(`lines.${idx}.discountPercent`, pct)}
                                >
                                  {pct}%
                                </Button>
                              ))}
                            </div>
                          </div>
                        </FormField>

                        <FormField
                          label={t('discountAmountLabel')}
                          htmlFor={`grp-line-disc-amt-${idx}`}
                          error={rowErrors?.discountAmountVnd?.message}
                        >
                          <Controller
                            control={control}
                            name={`lines.${idx}.discountAmountVnd`}
                            render={({ field }) => (
                              <MoneyInput
                                id={`grp-line-disc-amt-${idx}`}
                                currency="VND"
                                min={0}
                                value={field.value}
                                onValueChange={(val) => field.onChange(val ?? 0)}
                                error={Boolean(rowErrors?.discountAmountVnd)}
                              />
                            )}
                          />
                        </FormField>
                      </>
                    ) : null}
                  </div>

                  {!isFoc && line.fixedPrice ? (
                    <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-sm)] border border-[var(--color-border-subtle)] bg-[var(--color-surface-muted)] p-2.5 sm:grid-cols-2">
                      <FormField
                        label={t('priceVndLabel')}
                        htmlFor={`grp-line-price-vnd-${idx}`}
                        required
                        error={rowErrors?.priceVnd?.message}
                      >
                        <Controller
                          control={control}
                          name={`lines.${idx}.priceVnd`}
                          render={({ field }) => (
                            <MoneyInput
                              id={`grp-line-price-vnd-${idx}`}
                              data-testid={`group-line-price-vnd-${idx}`}
                              currency="VND"
                              min={0}
                              value={field.value}
                              onValueChange={field.onChange}
                              error={Boolean(rowErrors?.priceVnd)}
                            />
                          )}
                        />
                      </FormField>

                      <FormField
                        label={t('priceUsdLabel')}
                        htmlFor={`grp-line-price-usd-${idx}`}
                        error={rowErrors?.priceUsd?.message}
                      >
                        <Input
                          id={`grp-line-price-usd-${idx}`}
                          placeholder="0.00"
                          className="text-right font-[var(--font-mono)] tabular-nums"
                          error={Boolean(rowErrors?.priceUsd)}
                          {...register(`lines.${idx}.priceUsd`)}
                        />
                      </FormField>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--color-border-subtle)] pt-2 text-xs text-[var(--color-text-muted)]">
                    <span>
                      {tCommon('nightCount', { count: nights })} ·{' '}
                      <span className="font-[var(--font-mono)] tabular-nums">
                        {formatVnd(linePricing.unitNightVnd)} ₫
                      </span>
                      /đêm × {line.quantity}
                    </span>
                    <span>
                      {t('lineSubtotalLabel')}:{' '}
                      <strong className="font-[var(--font-mono)] text-[var(--color-text)] tabular-nums">
                        {formatVnd(linePricing.lineSubtotalVnd)} ₫
                      </strong>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
