'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  PageHeader,
  toast,
} from '@tpn/ui';
import { AlertCircle, AlertTriangle, Eye, EyeOff, KeyRound } from 'lucide-react';
import { isApiClientError, useChangePassword, useMe } from '@/lib/api';
import { getSafeRedirectPath } from '@/lib/auth/redirect';

interface ChangePasswordValues {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export function ChangePasswordForm() {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const meQuery = useMe();
  const changePasswordMutation = useChangePassword();

  const [showCurrent, setShowCurrent] = React.useState(false);
  const [showNew, setShowNew] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);

  const user = meQuery.data?.user;
  const isForced = Boolean(user?.mustChangePassword);
  const nextTarget = getSafeRedirectPath(searchParams.get('next'), '/frontdesk');

  const formSchema = React.useMemo(
    () =>
      z
        .object({
          currentPassword: z
            .string()
            .min(1, t('auth.validation.currentPasswordRequired')),
          newPassword: z
            .string()
            .min(8, t('auth.validation.newPasswordMin'))
            .max(128, t('auth.validation.newPasswordMax')),
          confirmPassword: z.string().min(1, t('auth.validation.confirmPasswordMismatch')),
        })
        .refine((vals) => vals.newPassword === vals.confirmPassword, {
          path: ['confirmPassword'],
          message: t('auth.validation.confirmPasswordMismatch'),
        }),
    [t],
  );

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const onSubmit = async (values: ChangePasswordValues) => {
    try {
      await changePasswordMutation.mutateAsync({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      toast({
        title: t('auth.changePassword.successToast'),
        variant: 'success',
      });
      router.replace(nextTarget);
    } catch {
      // Rendered inline via mutation error
    }
  };

  const apiErrorText = React.useMemo(() => {
    const err = changePasswordMutation.error;
    if (!err) return null;
    if (isApiClientError(err)) {
      if (err.status === 401 || err.code === 'INVALID_CREDENTIALS') {
        return t('auth.changePassword.errorWrongCurrent');
      }
      return err.message;
    }
    return t('auth.changePassword.errorGeneric');
  }, [changePasswordMutation.error, t]);

  return (
    <div className="flex flex-col">
      <PageHeader
        breadcrumbs={[
          { label: t('common.home'), href: isForced ? undefined : '/frontdesk' },
          { label: t('auth.changePassword.title') },
        ]}
        title={t('auth.changePassword.title')}
        description={t('auth.changePassword.description')}
      />

      <div className="mx-auto w-full max-w-lg p-4 sm:p-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[var(--color-brand)]" aria-hidden="true" />
                <span>{t('auth.changePassword.title')}</span>
              </CardTitle>
              <CardDescription>{t('auth.changePassword.description')}</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {isForced ? (
              <div
                role="status"
                data-testid="forced-password-banner"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-2.5 text-[var(--text-sm)] text-[var(--color-warning-700)]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="space-y-0.5">
                  <p className="font-semibold">{t('auth.changePassword.forcedNoticeTitle')}</p>
                  <p>{t('auth.changePassword.forcedNoticeBody')}</p>
                </div>
              </div>
            ) : null}

            {apiErrorText ? (
              <div
                role="alert"
                data-testid="change-password-error"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2.5 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{apiErrorText}</span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
              <FormField
                label={t('auth.changePassword.currentPasswordLabel')}
                htmlFor="current-password"
                required
                error={errors.currentPassword?.message}
              >
                <Input
                  id="current-password"
                  type={showCurrent ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder={t('auth.changePassword.currentPasswordPlaceholder')}
                  error={Boolean(errors.currentPassword)}
                  className="pr-10 max-xl:pr-12"
                  rightAddon={
                    <button
                      type="button"
                      onClick={() => setShowCurrent((prev) => !prev)}
                      aria-label={showCurrent ? t('auth.hidePassword') : t('auth.showPassword')}
                      aria-pressed={showCurrent}
                      className="inline-flex h-6 w-6 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] cursor-pointer"
                    >
                      {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                  {...register('currentPassword')}
                />
              </FormField>

              <FormField
                label={t('auth.changePassword.newPasswordLabel')}
                htmlFor="new-password"
                required
                hint={t('auth.changePassword.newPasswordHint')}
                error={errors.newPassword?.message}
              >
                <Input
                  id="new-password"
                  type={showNew ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t('auth.changePassword.newPasswordPlaceholder')}
                  error={Boolean(errors.newPassword)}
                  className="pr-10 max-xl:pr-12"
                  rightAddon={
                    <button
                      type="button"
                      onClick={() => setShowNew((prev) => !prev)}
                      aria-label={showNew ? t('auth.hidePassword') : t('auth.showPassword')}
                      aria-pressed={showNew}
                      className="inline-flex h-6 w-6 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] cursor-pointer"
                    >
                      {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                  {...register('newPassword')}
                />
              </FormField>

              <FormField
                label={t('auth.changePassword.confirmPasswordLabel')}
                htmlFor="confirm-password"
                required
                error={errors.confirmPassword?.message}
              >
                <Input
                  id="confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder={t('auth.changePassword.confirmPasswordPlaceholder')}
                  error={Boolean(errors.confirmPassword)}
                  className="pr-10 max-xl:pr-12"
                  rightAddon={
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      aria-label={showConfirm ? t('auth.hidePassword') : t('auth.showPassword')}
                      aria-pressed={showConfirm}
                      className="inline-flex h-6 w-6 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] cursor-pointer"
                    >
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  }
                  {...register('confirmPassword')}
                />
              </FormField>

              <div className="flex items-center justify-end gap-2 pt-2">
                {!isForced ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => router.push('/frontdesk')}
                  >
                    {t('common.cancel')}
                  </Button>
                ) : null}
                <Button type="submit" loading={changePasswordMutation.isPending}>
                  {changePasswordMutation.isPending
                    ? t('auth.changePassword.submitting')
                    : t('auth.changePassword.submit')}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
