import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OneHotelBooking } from '@tpn/contracts';
import { Toaster, TooltipProvider, addDaysIso, todayHotelIso } from '@tpn/ui';
import { PortalSyncHeaderIndicator } from '@/components/portal-sync/portal-sync-header-indicator';
import {
  PortalSyncProvider,
  usePortalSyncToastHandler,
} from '@/components/portal-sync/portal-sync-provider';
import { PortalSyncView } from '@/components/portal-sync/portal-sync-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient, invalidateAfterPortalSync } from '@/lib/api';
import {
  type KbttBridge,
  KbttBridgeError,
  type KbttFetchParams,
  type OneHotelFetchParams,
  createKbttBridge,
} from '@/lib/kbtt-bridge';
import {
  PortalSyncController,
  createBrowserPortalSyncLock,
  resetInMemorySyncLockForTests,
  resetOneHotelSkipReasonsForTests,
} from '@/lib/portal-sync-engine';
import { resetMockState } from '@/mocks/state';

function TestHarness({ bridge }: { bridge: KbttBridge }) {
  const queryClient = React.useState(() => createAppQueryClient())[0];
  return (
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          <HarnessInner queryClient={queryClient} bridge={bridge} />
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

function HarnessInner({
  queryClient,
  bridge,
}: {
  queryClient: ReturnType<typeof createAppQueryClient>;
  bridge: KbttBridge;
}) {
  const onNotifyToast = usePortalSyncToastHandler();
  const [controller] = React.useState(
    () =>
      new PortalSyncController({
        bridge,
        lock: createBrowserPortalSyncLock({ storage: null }),
        createChannel: () => null,
        onSuccessInvalidate: () => invalidateAfterPortalSync(queryClient),
        onNotifyToast,
      }),
  );

  React.useEffect(() => () => controller.dispose(), [controller]);

  return (
    <PortalSyncProvider controller={controller}>
      <PortalSyncHeaderIndicator />
      <PortalSyncView />
    </PortalSyncProvider>
  );
}

function makeTestBridge(overrides: {
  installed?: boolean;
  loggedIn?: boolean;
  ohLoggedIn?: boolean;
  version?: string;
  fetchImpl?: (params: KbttFetchParams, signal?: AbortSignal) => Promise<{
    content: Array<Record<string, unknown>>;
    totalElements: number;
  }>;
  ohFetchImpl?: (params: OneHotelFetchParams, signal?: AbortSignal) => Promise<{
    bookings: OneHotelBooking[];
  }>;
}): {
  bridge: KbttBridge;
  openLoginSpy: ReturnType<typeof vi.fn>;
  ohOpenLoginSpy: ReturnType<typeof vi.fn>;
} {
  const installed = overrides.installed ?? true;
  const loggedIn = overrides.loggedIn ?? true;
  const ohLoggedIn = overrides.ohLoggedIn ?? loggedIn;
  const version = overrides.version ?? '1.0.2';
  const openLoginSpy = vi.fn(async () => {});
  const ohOpenLoginSpy = vi.fn(async () => {});

  const bridge: KbttBridge = {
    ensureListening: vi.fn(),
    destroy: vi.fn(),
    getReadyVersion: () => (installed ? version : null),
    isDetected: () => installed,
    subscribeReady: () => () => {},
    ping: vi.fn(async () => ({ version, loggedIn })),
    fetch: vi.fn(
      overrides.fetchImpl ??
        (async () => ({
          content: [],
          totalElements: 0,
        })),
    ),
    openLogin: openLoginSpy,
    probe: vi.fn(async () => ({
      installed,
      version: installed ? version : null,
      loggedIn: installed ? loggedIn : false,
    })),
    ohPing: vi.fn(async () => ({ loggedIn: ohLoggedIn })),
    ohFetch: vi.fn(
      overrides.ohFetchImpl ??
        (async () => ({
          bookings: [],
        })),
    ),
    ohOpenLogin: ohOpenLoginSpy,
    ohProbe: vi.fn(async () => ({
      installed,
      loggedIn: installed ? ohLoggedIn : false,
    })),
  };

  return { bridge, openLoginSpy, ohOpenLoginSpy };
}

describe('PortalSyncView & PortalSyncHeaderIndicator', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetInMemorySyncLockForTests();
    resetOneHotelSkipReasonsForTests();
    resetMockState({ authenticatedAs: 'minh' });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows no-extension state and opens install guide dialog', async () => {
    const user = userEvent.setup();
    const realBridge = createKbttBridge({ pingTimeoutMs: 50 });

    render(<TestHarness bridge={realBridge} />);

    expect(await screen.findByTestId('ext-status-missing')).toHaveTextContent('Chưa cài đặt');
    await user.click(screen.getByTestId('open-install-guide-btn'));
    const dlg = await screen.findByTestId('extension-install-dialog');
    expect(dlg).toHaveTextContent('tools/kbtt-extension/README.md');
    expect(dlg).toHaveTextContent('Load unpacked');

    await user.click(screen.getByRole('button', { name: 'Đóng' }));
    await waitFor(() => {
      expect(screen.queryByTestId('extension-install-dialog')).not.toBeInTheDocument();
    });
    realBridge.destroy();
  });

  it('shows not-logged-in state, triggers OPEN_LOGIN, and sets header indicator error state', async () => {
    const user = userEvent.setup();
    const { bridge, openLoginSpy } = makeTestBridge({ installed: true, loggedIn: false });

    render(<TestHarness bridge={bridge} />);

    expect(await screen.findByTestId('ext-status-installed')).toHaveTextContent('Đã cài đặt (v1.0.2)');
    expect(await screen.findByTestId('portal-status-not-logged-in')).toHaveTextContent('Chưa đăng nhập');

    // Triggering manual sync while NOT_LOGGED_IN surfaces banner + header error state
    await user.click(screen.getByTestId('portal-sync-now-btn'));
    const errBanner = await screen.findByTestId('portal-sync-error-banner');
    expect(errBanner).toHaveTextContent('Chưa đăng nhập cổng khai báo lưu trú');
    expect(screen.getByTestId('portal-sync-header-indicator')).toHaveAttribute(
      'data-sync-state',
      'error',
    );

    await user.click(screen.getByTestId('error-open-login-btn'));
    expect(openLoginSpy).toHaveBeenCalledTimes(1);
  });

  it('displays syncing progress bar and cancels active sync cleanly', async () => {
    const user = userEvent.setup();
    resetMockState({ authenticatedAs: 'minh', emptyPortalSync: true });

    let rejectPending: ((reason?: unknown) => void) | null = null;
    const { bridge } = makeTestBridge({
      installed: true,
      loggedIn: true,
      fetchImpl: (_params, signal) =>
        new Promise((_resolve, reject) => {
          rejectPending = reject;
          signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    });

    render(<TestHarness bridge={bridge} />);

    // Wait for auto-sync or click manual sync; either way progress card should appear
    const progressCard = await screen.findByTestId('portal-sync-progress-card');
    expect(progressCard).toBeVisible();
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.getByTestId('portal-sync-header-indicator')).toHaveAttribute(
      'data-sync-state',
      'syncing',
    );

    await user.click(screen.getByTestId('portal-sync-cancel-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('portal-sync-progress-card')).not.toBeInTheDocument();
    });
    expect(rejectPending).not.toBeNull();
  });

  it('syncs new VN & FOREIGN declarations on manual sync, updates table, and supports filtering', async () => {
    const user = userEvent.setup();
    const { bridge } = makeTestBridge({
      installed: true,
      loggedIn: true,
      fetchImpl: async (params) => {
        if (params.kind === 'VN' && params.endpoint === 'current') {
          return {
            content: [
              {
                id: 'VN-NEW-9991',
                hoTen: 'Phạm Thị Mai',
                quocTich: 'VNM',
                gioiTinh: 'F',
                ngayThangNamSinh: '1995-04-12',
                loaiGiayTo: 1,
                soGiayTo: '048195008899',
                soPhong: '201',
                ngayDenCslt: '2026-12-16T14:00:00+07:00',
                ngayDiDuKien: '2026-12-19T12:00:00+07:00',
                ngayDiCslt: null,
                regDate: '2026-12-16T14:05:00+07:00',
                tenNguoiNhap: 'Minh',
              },
            ],
            totalElements: 1,
          };
        }
        if (params.kind === 'FOREIGN' && params.endpoint === 'current') {
          return {
            content: [
              {
                id: 'NN-NEW-9992',
                hoTen: 'Elena Petrova',
                quocTich: 'DEU',
                gioiTinh: 'F',
                ngayThangNamSinh: '1992-10-03',
                soHoChieu: 'C88990011',
                soPhong: '999', // unknown room -> skipped
                ngayDenCslt: '2026-12-15T15:00:00+07:00',
                ngayDiDuKien: '2026-12-17T12:00:00+07:00',
                ngayDiCslt: '2026-12-17T10:30:00+07:00',
                regDate: '2026-12-15T15:10:00+07:00',
                tenNguoiNhap: 'Huyền',
              },
            ],
            totalElements: 1,
          };
        }
        return { content: [], totalElements: 0 };
      },
    });

    render(<TestHarness bridge={bridge} />);

    // Wait for initial auto-sync (seeded lastRun was 2h ago) to finish completely
    await waitFor(
      () => {
        expect(screen.getByText('Phạm Thị Mai')).toBeInTheDocument();
        expect(screen.getByTestId('portal-sync-now-btn')).toBeEnabled();
      },
      { timeout: 5_000 },
    );

    // Trigger explicit manual sync to verify toast and idempotency
    await user.click(screen.getByTestId('portal-sync-now-btn'));

    expect(await screen.findByText('Đồng bộ dữ liệu thành công', {}, { timeout: 5_000 })).toBeVisible();
    // Date dd/MM/yyyy format
    expect(screen.getByText('12/04/1995')).toBeInTheDocument();
    expect(screen.getByText('048195008899')).toBeInTheDocument();
    // Link to reservation W032101
    expect(screen.getByTestId('declaration-res-link-VN-2026-0001')).toHaveAttribute(
      'href',
      '/reservations/00000000-0201-4000-8000-000000000002',
    );

    // Filter by query
    await user.type(screen.getByTestId('filter-query-input'), 'Mai');
    await user.click(screen.getByTestId('filter-apply-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('declarations-total-badge')).toHaveTextContent('1 lượt khai báo');
      expect(screen.queryByText('John Miller')).not.toBeInTheDocument();
    });
    expect(screen.getByText('Phạm Thị Mai')).toBeInTheDocument();

    // Reset filter and test room filter + pagination
    await user.click(screen.getByTestId('filter-reset-btn'));
    await waitFor(() => {
      expect(screen.getByText('John Miller')).toBeInTheDocument();
    });

    await user.type(screen.getByTestId('filter-room-input'), '302');
    await user.click(screen.getByTestId('filter-apply-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('declarations-total-badge')).toHaveTextContent('1 lượt khai báo');
      expect(screen.getByText('John Miller')).toBeInTheDocument();
      expect(screen.queryByText('Phạm Thị Mai')).not.toBeInTheDocument();
    });

    await user.click(screen.getByTestId('filter-reset-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('declarations-total-badge')).toHaveTextContent('9 lượt khai báo');
    });
  }, 15_000);

  it('paginates synced declarations across pages', async () => {
    const user = userEvent.setup();
    const { bridge } = makeTestBridge({
      installed: true,
      loggedIn: true,
      fetchImpl: async (params) => {
        if (params.kind === 'VN' && params.endpoint === 'current' && params.page === 0) {
          return {
            content: Array.from({ length: 6 }, (_, i) => ({
              id: `VN-PAGE-${i + 1}`,
              hoTen: `Khách Phân Trang ${i + 1}`,
              soPhong: '201',
              ngayDenCslt: `2026-12-${String(10 + i).padStart(2, '0')}T14:00:00+07:00`,
            })),
            totalElements: 6,
          };
        }
        return { content: [], totalElements: 0 };
      },
    });

    render(<TestHarness bridge={bridge} />);

    await waitFor(
      () => {
        expect(screen.getByTestId('declarations-total-badge')).toHaveTextContent('14 lượt khai báo');
      },
      { timeout: 5_000 },
    );

    await user.selectOptions(screen.getByLabelText('Số dòng mỗi trang'), '10');
    await waitFor(() => {
      expect(screen.getByText('Trang 1 / 2')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Sau' }));
    await waitFor(() => {
      expect(screen.getByText('Trang 2 / 2')).toBeInTheDocument();
    });
  }, 15_000);

  it('renders One Hotel card states, priority note, stats, and PII-free skip reasons summary', async () => {
    const user = userEvent.setup();
    const today = todayHotelIso();
    const futureDay = addDaysIso(today, 30);
    const futureDep = addDaysIso(today, 32);

    const { bridge } = makeTestBridge({
      installed: true,
      loggedIn: true,
      ohLoggedIn: true,
      ohFetchImpl: async (params) => ({
        bookings: [
          {
            reservationId: 'oh-valid-1',
            code: 'W091001',
            groupCode: null,
            createdDate: today,
            createdBy: 'Minh',
            company: null,
            guestName: 'Trần Văn Hợp',
            bookerName: null,
            arrivalDate: futureDay,
            departureDate: futureDep,
            roomCount: 1,
            nights: 2,
            rate: 1_090_000,
            amount: 2_180_000,
            status: 'Đã xếp phòng',
            hasDeposit: false,
            currency: 'VND',
            roomClassName: 'TWJUI',
            note: null,
            assignments: [
              {
                cellId: 'c-valid-1',
                roomNumber: '204',
                from: futureDay,
                nights: 2,
                statusClass: 'bg-green',
                resStatus: 'Đã xếp phòng',
              },
            ],
          },
          {
            // Room 202 is occupied by KBTT seed declaration VN-2026-0001 -> KBTT_CONFLICT
            reservationId: 'oh-kbtt-conflict',
            code: 'W091002',
            groupCode: null,
            createdDate: today,
            createdBy: 'Minh',
            company: null,
            guestName: 'Khách Trùng KBTT',
            bookerName: null,
            arrivalDate: today,
            departureDate: futureDay,
            roomCount: 1,
            nights: 2,
            rate: 1_090_000,
            amount: 2_180_000,
            status: 'Đã xếp phòng',
            hasDeposit: false,
            currency: 'VND',
            roomClassName: 'TWJUI',
            note: null,
            assignments: [
              {
                cellId: 'c-conflict-1',
                roomNumber: '202',
                from: today,
                nights: 2,
                statusClass: 'bg-green',
                resStatus: 'Đã xếp phòng',
              },
            ],
          },
          {
            // No room assignment -> NO_ASSIGNMENT
            reservationId: 'oh-unassigned',
            code: 'W091003',
            groupCode: null,
            createdDate: today,
            createdBy: 'Minh',
            company: null,
            guestName: 'Khách Chưa Xếp',
            bookerName: null,
            arrivalDate: futureDay,
            departureDate: futureDep,
            roomCount: 1,
            nights: 2,
            rate: 1_090_000,
            amount: 2_180_000,
            status: 'Chưa xếp phòng',
            hasDeposit: false,
            currency: 'VND',
            roomClassName: 'TWJUI',
            note: null,
            assignments: [],
          },
          {
            // Check params range is [syncFrom, syncFrom + 2 years]
            reservationId: 'oh-unknown-room',
            code: 'W091004',
            groupCode: null,
            createdDate: today,
            createdBy: 'Minh',
            company: null,
            guestName: `Phạm ${params.dateFrom}`,
            bookerName: null,
            arrivalDate: futureDay,
            departureDate: futureDep,
            roomCount: 1,
            nights: 2,
            rate: 1_090_000,
            amount: 2_180_000,
            status: 'Đã xếp phòng',
            hasDeposit: false,
            currency: 'VND',
            roomClassName: 'TWJUI',
            note: null,
            assignments: [
              {
                cellId: 'c-unk',
                roomNumber: '999',
                from: futureDay,
                nights: 2,
                statusClass: 'bg-green',
                resStatus: 'Đã xếp phòng',
              },
            ],
          },
        ],
      }),
    });

    render(<TestHarness bridge={bridge} />);

    expect(await screen.findByRole('heading', { name: 'Đồng bộ dữ liệu' })).toBeInTheDocument();
    expect(screen.getByTestId('onehotel-priority-note')).toHaveTextContent(
      'Từ hôm nay trở đi lấy từ One Hotel; trùng phòng thì ưu tiên dữ liệu khai báo lưu trú.',
    );

    await waitFor(
      () => {
        expect(screen.getByTestId('oh-status-logged-in')).toHaveTextContent('Đã đăng nhập');
        expect(screen.getByTestId('oh-last-run-stats')).toHaveTextContent(
          'Tạo mới: 1 · Cập nhật: 0 · Hủy: 2 · Bỏ qua: 3',
        );
      },
      { timeout: 5_000 },
    );

    const skipSummary = screen.getByTestId('oh-skip-reasons-summary');
    expect(skipSummary).toHaveTextContent('Trùng phòng KBTT: 1');
    expect(skipSummary).toHaveTextContent('Chưa xếp phòng: 1');
    expect(skipSummary).toHaveTextContent('Phòng không có trong danh mục: 1');
    // Ensure no PII or booking code appears in skip summary
    expect(skipSummary).not.toHaveTextContent('W091002');
    expect(skipSummary).not.toHaveTextContent('Khách Trùng KBTT');

    await user.click(screen.getByTestId('portal-sync-now-btn'));
    expect(await screen.findByText('Đồng bộ dữ liệu thành công')).toBeVisible();
  }, 15_000);

  it('isolates One Hotel NOT_LOGGED_IN error on card + banner + header without failing KBTT', async () => {
    const user = userEvent.setup();
    const { bridge, ohOpenLoginSpy } = makeTestBridge({
      installed: true,
      loggedIn: true,
      ohLoggedIn: false,
      ohFetchImpl: async () => {
        throw new KbttBridgeError('NOT_LOGGED_IN', 'Chưa đăng nhập One Hotel');
      },
    });

    render(<TestHarness bridge={bridge} />);

    expect(await screen.findByTestId('portal-status-logged-in', {}, { timeout: 5_000 })).toHaveTextContent('Đã đăng nhập');
    expect(await screen.findByTestId('oh-status-not-logged-in', {}, { timeout: 5_000 })).toHaveTextContent('Chưa đăng nhập');

    // Wait for initial auto-sync to complete
    await waitFor(
      () => {
        expect(screen.getByTestId('last-run-status-badge')).toHaveTextContent('Thành công');
        expect(screen.getByTestId('oh-last-run-status-badge')).toHaveTextContent('Thất bại');
      },
      { timeout: 5_000 },
    );

    // Only One Hotel error banner is shown, KBTT error banner is absent
    expect(screen.queryByTestId('portal-sync-error-banner')).not.toBeInTheDocument();
    const ohBanner = screen.getByTestId('onehotel-sync-error-banner');
    expect(ohBanner).toHaveTextContent('Chưa đăng nhập One Hotel');
    expect(screen.getByTestId('portal-sync-header-indicator')).toHaveAttribute(
      'data-sync-state',
      'error',
    );

    await user.click(screen.getByTestId('oh-error-open-login-btn'));
    expect(ohOpenLoginSpy).toHaveBeenCalledTimes(1);
  }, 15_000);
});
