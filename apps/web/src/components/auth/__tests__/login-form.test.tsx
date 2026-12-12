import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginForm } from '@/components/auth/login-form';
import { type AppLocale, LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { DEFAULT_MOCK_PASSWORD } from '@/mocks/state';

const mockReplace = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace, push: mockReplace }),
  useSearchParams: () => mockSearchParams,
}));

function renderLoginForm(options?: {
  locale?: AppLocale;
  onNavigate?: (path: string) => void;
}) {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale={options?.locale ?? 'vi'}>
        <LoginForm checkExistingSession={false} onNavigate={options?.onNavigate} />
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe('LoginForm', () => {
  beforeEach(() => {
    mockReplace.mockReset();
    mockSearchParams = new URLSearchParams();
    window.localStorage.clear();
  });

  it('validates empty fields and supports show/hide password toggle', async () => {
    const user = userEvent.setup();
    renderLoginForm();

    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Vui lòng nhập tên đăng nhập.')).toBeInTheDocument();
    expect(screen.getByText('Vui lòng nhập mật khẩu.')).toBeInTheDocument();

    const passwordInput = screen.getByLabelText(/Mật khẩu/);
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleButton = screen.getByRole('button', { name: 'Hiện mật khẩu' });
    await user.click(toggleButton);
    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ẩn mật khẩu' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('submits on Enter and redirects minh to /frontdesk', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    renderLoginForm({ onNavigate });

    await user.type(screen.getByLabelText(/Tên đăng nhập/), 'minh');
    await user.type(screen.getByLabelText(/Mật khẩu/), `${DEFAULT_MOCK_PASSWORD}{Enter}`);

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('/frontdesk');
    });
  });

  it('forces /account/change-password when mustChangePassword is true', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    mockSearchParams = new URLSearchParams('next=/rates');
    renderLoginForm({ onNavigate });

    await user.type(screen.getByLabelText(/Tên đăng nhập/), 'huyen');
    await user.type(screen.getByLabelText(/Mật khẩu/), DEFAULT_MOCK_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledWith('/account/change-password?next=%2Frates');
    });
  });

  it('renders 401, 423, and 429 API error banners', async () => {
    const user = userEvent.setup();
    renderLoginForm();

    // 401 invalid credentials
    await user.type(screen.getByLabelText(/Tên đăng nhập/), 'minh');
    await user.type(screen.getByLabelText(/Mật khẩu/), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    const alert401 = await screen.findByTestId('login-error');
    expect(alert401).toHaveAttribute('data-error-kind', 'invalidCredentials');
    expect(alert401).toHaveTextContent('Tên đăng nhập hoặc mật khẩu không đúng.');

    // 423 locked account
    await user.clear(screen.getByLabelText(/Tên đăng nhập/));
    await user.clear(screen.getByLabelText(/Mật khẩu/));
    await user.type(screen.getByLabelText(/Tên đăng nhập/), 'locked');
    await user.type(screen.getByLabelText(/Mật khẩu/), DEFAULT_MOCK_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    const alert423 = await screen.findByTestId('login-error');
    expect(alert423).toHaveAttribute('data-error-kind', 'accountLocked');

    // 429 rate-limited
    await user.clear(screen.getByLabelText(/Tên đăng nhập/));
    await user.type(screen.getByLabelText(/Tên đăng nhập/), 'ratelimit');
    await user.click(screen.getByRole('button', { name: 'Đăng nhập' }));
    const alert429 = await screen.findByTestId('login-error');
    expect(alert429).toHaveAttribute('data-error-kind', 'rateLimited');
  });

  it('switches UI and error messages cleanly when toggled to English', async () => {
    const user = userEvent.setup();
    renderLoginForm();

    await user.click(screen.getByTestId('lang-switch-en'));
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Username/), 'minh');
    await user.type(screen.getByLabelText(/Password/), 'WrongPass123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = await screen.findByTestId('login-error');
    expect(alert).toHaveTextContent('Incorrect username or password.');
  });
});
