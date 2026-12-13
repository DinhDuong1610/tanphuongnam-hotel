'use client';

import * as React from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslations } from 'next-intl';
import type { Company } from '@tpn/contracts';
import {
  Button,
  Checkbox,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  toast,
} from '@tpn/ui';
import { AlertCircle } from 'lucide-react';
import { z } from 'zod';
import {
  type ContactData,
  isApiClientError,
  useCreateCompany,
  useCreateContact,
} from '@/lib/api';

interface CompanyFormValues {
  code: string;
  name: string;
  taxCode: string;
  phone: string;
  email: string;
  address: string;
  isOta: boolean;
}

export interface QuickCompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (company: Company) => void;
}

export function QuickCompanyDialog({ open, onOpenChange, onCreated }: QuickCompanyDialogProps) {
  const t = useTranslations('reservations.individual.companyDialog');
  const tCommon = useTranslations('common');
  const createCompany = useCreateCompany();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const schema = React.useMemo(
    () =>
      z.object({
        code: z.string().trim().min(1, t('validation.codeRequired')).max(32),
        name: z.string().trim().min(1, t('validation.nameRequired')).max(200),
        taxCode: z.string().max(32),
        phone: z.string().max(32),
        email: z
          .string()
          .trim()
          .refine((v) => !v || z.string().email().safeParse(v).success, t('validation.invalidEmail')),
        address: z.string().max(300),
        isOta: z.boolean(),
      }),
    [t],
  );

  const {
    control,
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm<CompanyFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      code: '',
      name: '',
      taxCode: '',
      phone: '',
      email: '',
      address: '',
      isOta: false,
    },
  });

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      reset();
      setServerError(null);
    }
    onOpenChange(nextOpen);
  };

  const isOta = useWatch({ control, name: 'isOta' });

  const submitCompany = handleSubmit(async (vals) => {
    setServerError(null);
    try {
      const created = await createCompany.mutateAsync({
        code: vals.code.trim(),
        name: vals.name.trim(),
        taxCode: vals.taxCode.trim() || undefined,
        phone: vals.phone.trim() || undefined,
        email: vals.email.trim() || undefined,
        address: vals.address.trim() || undefined,
        isOta: vals.isOta,
      });
      toast({
        title: t('successToast', { name: created.name }),
        variant: 'success',
      });
      onCreated(created);
      handleDialogOpenChange(false);
    } catch (err) {
      if (isApiClientError(err)) {
        setServerError(err.message);
      } else {
        setServerError(t('errorFallback'));
      }
    }
  });

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent size="md" closeLabel={tCommon('close')}>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.stopPropagation();
            void submitCompany(e);
          }}
          noValidate
        >
          <DialogBody className="space-y-3">
            {serverError ? (
              <div
                role="alert"
                data-testid="quick-company-error"
                className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField label={t('codeLabel')} htmlFor="qc-code" required error={errors.code?.message}>
                <Input
                  id="qc-code"
                  placeholder={t('codePlaceholder')}
                  error={Boolean(errors.code)}
                  {...register('code')}
                />
              </FormField>

              <FormField label={t('nameLabel')} htmlFor="qc-name" required error={errors.name?.message}>
                <Input
                  id="qc-name"
                  placeholder={t('namePlaceholder')}
                  error={Boolean(errors.name)}
                  {...register('name')}
                />
              </FormField>

              <FormField
                label={t('taxCodeLabel')}
                htmlFor="qc-tax"
                error={errors.taxCode?.message}
              >
                <Input id="qc-tax" placeholder={t('taxCodePlaceholder')} {...register('taxCode')} />
              </FormField>

              <FormField label={t('phoneLabel')} htmlFor="qc-phone" error={errors.phone?.message}>
                <Input id="qc-phone" placeholder={t('phonePlaceholder')} {...register('phone')} />
              </FormField>
            </div>

            <FormField label={t('emailLabel')} htmlFor="qc-email" error={errors.email?.message}>
              <Input
                id="qc-email"
                type="email"
                placeholder={t('emailPlaceholder')}
                error={Boolean(errors.email)}
                {...register('email')}
              />
            </FormField>

            <FormField label={t('addressLabel')} htmlFor="qc-address" error={errors.address?.message}>
              <Input
                id="qc-address"
                placeholder={t('addressPlaceholder')}
                {...register('address')}
              />
            </FormField>

            <Checkbox
              id="qc-is-ota"
              label={t('isOtaLabel')}
              checked={isOta}
              onCheckedChange={(checked) => setValue('isOta', checked === true)}
            />
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
              disabled={createCompany.isPending}
            >
              {tCommon('cancel')}
            </Button>
            <Button
              type="submit"
              loading={createCompany.isPending}
              data-testid="quick-company-submit"
            >
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ContactFormValues {
  name: string;
  phone: string;
  email: string;
}

export interface QuickContactDialogProps {
  open: boolean;
  company: Company | null;
  onOpenChange: (open: boolean) => void;
  onCreated: (contact: ContactData) => void;
}

export function QuickContactDialog({
  open,
  company,
  onOpenChange,
  onCreated,
}: QuickContactDialogProps) {
  const t = useTranslations('reservations.individual.contactDialog');
  const tCommon = useTranslations('common');
  const createContact = useCreateContact();
  const [serverError, setServerError] = React.useState<string | null>(null);

  const schema = React.useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, t('validation.nameRequired')).max(120),
        phone: z.string().max(32),
        email: z
          .string()
          .trim()
          .refine((v) => !v || z.string().email().safeParse(v).success, t('validation.invalidEmail')),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', phone: '', email: '' },
  });

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      reset();
      setServerError(null);
    }
    onOpenChange(nextOpen);
  };

  const submitContact = handleSubmit(async (vals) => {
    if (!company) return;
    setServerError(null);
    try {
      const created = await createContact.mutateAsync({
        companyId: company.id,
        input: {
          name: vals.name.trim(),
          phone: vals.phone.trim() || undefined,
          email: vals.email.trim() || undefined,
        },
      });
      toast({
        title: t('successToast', { name: created.name }),
        variant: 'success',
      });
      onCreated(created);
      handleDialogOpenChange(false);
    } catch (err) {
      if (isApiClientError(err)) {
        setServerError(err.message);
      } else {
        setServerError(t('errorFallback'));
      }
    }
  });

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent size="sm" closeLabel={tCommon('close')}>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>
            {company ? t('description', { company: company.name }) : ''}
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.stopPropagation();
            void submitContact(e);
          }}
          noValidate
        >
          <DialogBody className="space-y-3">
            {serverError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{serverError}</span>
              </div>
            ) : null}

            <FormField label={t('nameLabel')} htmlFor="qct-name" required error={errors.name?.message}>
              <Input
                id="qct-name"
                placeholder={t('namePlaceholder')}
                error={Boolean(errors.name)}
                {...register('name')}
              />
            </FormField>

            <FormField label={t('phoneLabel')} htmlFor="qct-phone" error={errors.phone?.message}>
              <Input id="qct-phone" placeholder={t('phonePlaceholder')} {...register('phone')} />
            </FormField>

            <FormField label={t('emailLabel')} htmlFor="qct-email" error={errors.email?.message}>
              <Input
                id="qct-email"
                type="email"
                placeholder={t('emailPlaceholder')}
                error={Boolean(errors.email)}
                {...register('email')}
              />
            </FormField>
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
              disabled={createContact.isPending}
            >
              {tCommon('cancel')}
            </Button>
            <Button
              type="submit"
              loading={createContact.isPending}
              disabled={!company}
              data-testid="quick-contact-submit"
            >
              {t('submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
