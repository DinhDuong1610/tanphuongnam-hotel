'use client';

import * as React from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { z } from 'zod';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Input,
} from '@tpn/ui';
import { AlertCircle, Building2, Eye, EyeOff, Lock, LogIn, ShieldAlert } from 'lucide-react';
import { isApiClientError, useLogin, useMe } from '@/lib/api';
import { useMswReady } from '@/lib/api/msw-context';
import { getSafeRedirectPath } from '@/lib/auth/redirect';
import { LanguageSwitcher } from '@/components/i18n/language-switcher';

export type LoginErrorKind =
  | 'invalidCredentials'
  | 'accountLocked'
  | 'rateLimited'
  | 'network'
  | 'generic';

export function classifyLoginError(error: unknown): {
  kind: LoginErrorKind;
  fallbackMessage?: string;
} {
  if (!isApiClientError(error)) {
    return { kind: 'generic' };
  }

  if (error.status === 401 || error.code === 'INVALID_CREDENTIALS') {
    return { kind: 'invalidCredentials' };
  }
  if (error.status === 423 || error.code === 'ACCOUNT_LOCKED') {
    return { kind: 'accountLocked' };
  }
  if (error.status === 429 || error.code === 'RATE_LIMITED') {
    return { kind: 'rateLimited' };
  }
  if (error.status === 0 || error.code === 'NETWORK_ERROR') {
    return { kind: 'network' };
  }
  return { kind: 'generic', fallbackMessage: error.message };
}

interface LoginFormValues {
  username: string;
  password: string;
}

export interface LoginFormProps {
  onNavigate?: (path: string) => void;
  checkExistingSession?: boolean;
}

export function LoginForm({ onNavigate, checkExistingSession = true }: LoginFormProps) {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();
  const loginMutation = useLogin();
  const mswReady = useMswReady();
  const meQuery = useMe({ enabled: checkExistingSession });
  const [showPassword, setShowPassword] = React.useState(false);

  const navigate = React.useCallback(
    (path: string) => {
      if (onNavigate) {
        onNavigate(path);
      } else {
        router.replace(path);
      }
    },
    [onNavigate, router],
  );

  const nextTarget = getSafeRedirectPath(searchParams.get('next'), '/frontdesk');

  React.useEffect(() => {
    if (!checkExistingSession) return;
    const user = meQuery.data?.user;
    if (!user) return;
    if (user.mustChangePassword) {
      navigate(`/account/change-password?next=${encodeURIComponent(nextTarget)}`);
    } else {
      navigate(nextTarget);
    }
  }, [checkExistingSession, meQuery.data?.user, navigate, nextTarget]);

  const formSchema = React.useMemo(
    () =>
      z.object({
        username: z.string().trim().min(1, t('auth.validation.usernameRequired')).max(64),
        password: z.string().min(1, t('auth.validation.passwordRequired')).max(128),
      }),
    [t],
  );

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      username: '',
      password: '',
    },
  });

  const onSubmit = async (values: LoginFormValues) => {
    try {
      const session = await loginMutation.mutateAsync({
        username: values.username.trim(),
        password: values.password,
      });

      if (session.user.mustChangePassword) {
        navigate(`/account/change-password?next=${encodeURIComponent(nextTarget)}`);
      } else {
        navigate(nextTarget);
      }
    } catch {
      // Error displayed inline via loginMutation.error
    }
  };

  const errorInfo = loginMutation.error ? classifyLoginError(loginMutation.error) : null;
  const errorText = errorInfo
    ? errorInfo.kind === 'generic' && errorInfo.fallbackMessage
      ? errorInfo.fallbackMessage
      : t(`auth.errors.${errorInfo.kind}`)
    : null;
  const isWarningSeverity =
    errorInfo?.kind === 'accountLocked' || errorInfo?.kind === 'rateLimited';

  return (
    <div className="relative flex min-h-screen flex-col justify-between bg-[var(--color-bg)] px-4 py-6">
      <div className="flex items-center justify-end">
        <LanguageSwitcher />
      </div>

      <div className="mx-auto my-auto flex w-full max-w-[420px] flex-col gap-4 py-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-brand)] text-white shadow-[var(--shadow-md)]">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-0.5">
            <h1 className="text-[var(--text-2xl)] font-bold tracking-tight text-[var(--color-text)]">
              {t('app.hotelName')}
            </h1>
            <div className="flex items-center justify-center gap-2 text-[var(--text-sm)] text-[var(--color-text-muted)]">
              <span>{t('app.subtitle')}</span>
              <Badge variant="default">{t('app.location')}</Badge>
            </div>
          </div>
        </div>

        <Card className="overflow-hidden shadow-[var(--shadow-md)]">
          <div className="h-1 bg-[var(--color-brand)]" aria-hidden="true" />
          <CardHeader>
            <div>
              <CardTitle>{t('auth.loginTitle')}</CardTitle>
              <CardDescription>{t('auth.loginSubtitle')}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSubmit(onSubmit)}
              noValidate
              className="flex flex-col gap-4"
            >
              {errorText ? (
                <div
                  role="alert"
                  data-testid="login-error"
                  data-error-kind={errorInfo?.kind}
                  className={
                    isWarningSeverity
                      ? 'flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-warning-200)] bg-[var(--color-warning-50)] px-3 py-2.5 text-[var(--text-sm)] font-medium text-[var(--color-warning-700)]'
                      : 'flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--color-danger-200)] bg-[var(--color-danger-50)] px-3 py-2.5 text-[var(--text-sm)] font-medium text-[var(--color-danger-700)]'
                  }
                >
                  {isWarningSeverity ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{errorText}</span>
                </div>
              ) : null}

              <FormField
                label={t('auth.usernameLabel')}
                htmlFor="login-username"
                required
                error={errors.username?.message}
              >
                <Input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  autoFocus
                  placeholder={t('auth.usernamePlaceholder')}
                  error={Boolean(errors.username)}
                  {...register('username')}
                />
              </FormField>

              <FormField
                label={t('auth.passwordLabel')}
                htmlFor="login-password"
                required
                error={errors.password?.message}
              >
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder={t('auth.passwordPlaceholder')}
                  error={Boolean(errors.password)}
                  className="pr-10 max-xl:pr-12"
                  rightAddon={
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                      aria-pressed={showPassword}
                      className="inline-flex h-6 w-6 max-xl:h-[44px] max-xl:w-[44px] items-center justify-center rounded-[var(--radius-xs)] text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] hover:text-[var(--color-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-focus-ring)] cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  }
                  {...register('password')}
                />
              </FormField>

              <Button
                type="submit"
                size="lg"
                className="mt-1 w-full"
                disabled={!mswReady}
                loading={loginMutation.isPending}
                leftIcon={<LogIn className="h-4 w-4" aria-hidden="true" />}
              >
                {loginMutation.isPending ? t('auth.loggingIn') : t('auth.loginSubmit')}
              </Button>
            </form>
          </CardContent>
        </Card>

        {process.env.NEXT_PUBLIC_API_MOCKING === 'enabled' ? (
          <p className="flex items-center justify-center gap-1.5 text-center text-xs text-[var(--color-text-muted)]">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t('app.mockHint')}</span>
          </p>
        ) : null}
      </div>

      <footer className="text-center text-xs text-[var(--color-text-muted)]">
        © 2026 {t('app.hotelName')}
      </footer>
    </div>
  );
}
