import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpResponse, http } from 'msw';
import { Toaster, TooltipProvider } from '@tpn/ui';
import { FrontdeskBoard } from '@/components/frontdesk/frontdesk-board';
import { HousekeepingView } from '@/components/housekeeping/housekeeping-view';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { server } from '@/mocks/node';
import {
  getMockHousekeepingBoard,
  resetMockState,
  setMockRoomsHkStatus,
  stayMockRoom,
} from '@/mocks/state';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

function wrapUi(ui: React.ReactNode, queryClient = createAppQueryClient()) {
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          {ui}
          <Toaster />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
  return { ...rendered, queryClient };
}

describe('HousekeepingView (FE-08)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
  });

  it('displays rooms grouped by floor with counters, occupancy, guest, and supports floor/status/occupancy filters', async () => {
    const user = userEvent.setup();
    wrapUi(<HousekeepingView />);

    await screen.findByTestId('hk-floor-section-2');
    expect(screen.queryByTestId('hk-floor-section-8')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hk-floor-section-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hk-room-card-801')).not.toBeInTheDocument();
    expect(screen.queryByTestId('hk-room-card-9000')).not.toBeInTheDocument();

    // Room 202: DIRTY + IN_HOUSE + Nguyễn Văn An
    const card202 = screen.getByTestId('hk-room-card-202');
    expect(card202).toHaveAttribute('data-hk-status', 'DIRTY');
    expect(card202).toHaveAttribute('data-occupancy', 'IN_HOUSE');
    expect(within(card202).getByText('Nguyễn Văn An')).toBeInTheDocument();
    expect(within(card202).getByTestId('hk-room-badge-202')).toHaveTextContent('Bẩn');

    // Room 203: DEPARTURE today, Room 204: ARRIVAL today, Room 206: REPAIR with note
    expect(screen.getByTestId('hk-room-card-203')).toHaveAttribute('data-occupancy', 'DEPARTURE');
    expect(screen.getByTestId('hk-room-card-204')).toHaveAttribute('data-occupancy', 'ARRIVAL');
    expect(screen.getByTestId('hk-room-note-206')).toHaveTextContent('Bảo trì thiết bị phòng');

    // Counters match visible rooms (34 CLEAN, 3 DIRTY, 1 CLEANING, 0 OUT_OF_ORDER, 2 REPAIR, 0 LOCKED = 40 total)
    expect(screen.getByTestId('hk-counter-DIRTY')).toHaveTextContent('3');
    expect(screen.getByTestId('hk-counter-CLEANING')).toHaveTextContent('1');
    expect(screen.getByTestId('hk-counter-REPAIR')).toHaveTextContent('2');
    expect(screen.getByTestId('hk-counter-CLEAN')).toHaveTextContent('34');

    // Filter by status DIRTY -> only 202, 404, 604 visible
    await user.click(screen.getByTestId('hk-filter-status-DIRTY'));
    expect(screen.getByTestId('hk-room-card-202')).toBeInTheDocument();
    expect(screen.getByTestId('hk-room-card-404')).toBeInTheDocument();
    expect(screen.getByTestId('hk-room-card-604')).toBeInTheDocument();
    expect(screen.queryByTestId('hk-room-card-201')).not.toBeInTheDocument();

    // Filter by occupancy IN_HOUSE -> only 202 remains
    await user.click(screen.getByRole('combobox', { name: /Tình trạng lưu trú/ }));
    await user.click(screen.getByRole('option', { name: /Đang ở/ }));
    expect(screen.getByTestId('hk-room-card-202')).toBeInTheDocument();
    expect(screen.queryByTestId('hk-room-card-404')).not.toBeInTheDocument();

    // Clear filters restores all rooms, then filter by Floor 3
    await user.click(screen.getByTestId('hk-clear-filters-btn'));
    expect(screen.getByTestId('hk-room-card-404')).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: /Tầng/ }));
    await user.click(screen.getByRole('option', { name: 'Tầng 3' }));
    expect(screen.getByTestId('hk-room-card-303')).toBeInTheDocument();
    expect(screen.queryByTestId('hk-room-card-202')).not.toBeInTheDocument();
  }, 15_000);

  it('updates a single room status with note and handles 409 conflict listing reservations', async () => {
    const user = userEvent.setup();
    wrapUi(<HousekeepingView />);

    await screen.findByTestId('hk-room-card-306');

    // Single room update on vacant room 306 -> CLEANING with note
    await user.click(screen.getByTestId('hk-edit-status-306'));
    const dialog = await screen.findByTestId('hk-room-status-dialog');
    await user.click(within(dialog).getByTestId('hk-status-option-CLEANING'));
    await user.type(within(dialog).getByTestId('hk-status-note-input'), 'Đang lau sàn');
    await user.click(within(dialog).getByTestId('hk-status-submit-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('hk-room-status-dialog')).not.toBeInTheDocument();
    });
    const updatedCard306 = screen.getByTestId('hk-room-card-306');
    expect(updatedCard306).toHaveAttribute('data-hk-status', 'CLEANING');
    expect(within(updatedCard306).getByTestId('hk-room-note-306')).toHaveTextContent('Đang lau sàn');
    expect(within(updatedCard306).getByTestId('hk-room-updated-306')).toHaveTextContent('Minh');

    // Attempt to set LOCKED on room 202 (has IN_HOUSE W032101) -> 409 inside dialog with W032101 link
    await user.click(screen.getByTestId('hk-edit-status-202'));
    const conflictDialog = await screen.findByTestId('hk-room-status-dialog');
    await user.click(within(conflictDialog).getByTestId('hk-status-option-LOCKED'));
    await user.click(within(conflictDialog).getByTestId('hk-status-submit-btn'));

    const conflictAlert = await within(conflictDialog).findByTestId('hk-dialog-conflict-error');
    expect(conflictAlert).toHaveTextContent('W032101');
    expect(within(conflictAlert).getByRole('link', { name: /W032101/ })).toHaveAttribute(
      'href',
      '/reservations/00000000-0201-4000-8000-000000000002',
    );
    expect(screen.getByTestId('hk-room-card-202')).toHaveAttribute('data-hk-status', 'DIRTY');
  });

  it('bulk updates 3 rooms, enforces atomic 409 rollback, cleans floor preserving locked rooms, and invalidates frontdesk board', async () => {
    const user = userEvent.setup();
    const queryClient = createAppQueryClient();
    const { unmount } = wrapUi(<HousekeepingView />, queryClient);

    await screen.findByTestId('hk-room-card-401');

    // 1. Bulk select 3 vacant rooms (401, 402, 403) and mark DIRTY
    await user.click(screen.getByTestId('hk-room-select-401'));
    await user.click(screen.getByTestId('hk-room-select-402'));
    await user.click(screen.getByTestId('hk-room-select-403'));

    const bulkBar = await screen.findByTestId('hk-bulk-bar');
    expect(bulkBar).toHaveTextContent('Đã chọn 3 phòng');
    await user.click(within(bulkBar).getByRole('combobox', { name: /Trạng thái áp dụng/ }));
    await user.click(screen.getByRole('option', { name: 'Bẩn' }));
    await user.click(within(bulkBar).getByTestId('hk-bulk-apply-btn'));

    await waitFor(() => {
      expect(screen.queryByTestId('hk-bulk-bar')).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('hk-room-card-401')).toHaveAttribute('data-hk-status', 'DIRTY');
    expect(screen.getByTestId('hk-room-card-402')).toHaveAttribute('data-hk-status', 'DIRTY');
    expect(screen.getByTestId('hk-room-card-403')).toHaveAttribute('data-hk-status', 'DIRTY');

    // 2. Bulk set LOCKED on (401 + 202 [IN_HOUSE]) -> 409 rollback, 401 stays DIRTY and banner lists W032101
    await user.click(screen.getByTestId('hk-room-select-401'));
    await user.click(screen.getByTestId('hk-room-select-202'));
    const conflictBulkBar = await screen.findByTestId('hk-bulk-bar');
    await user.click(within(conflictBulkBar).getByRole('combobox', { name: /Trạng thái áp dụng/ }));
    await user.click(screen.getByRole('option', { name: 'Khóa phòng' }));
    await user.click(within(conflictBulkBar).getByTestId('hk-bulk-apply-btn'));

    const conflictBanner = await screen.findByTestId('hk-conflict-banner');
    expect(conflictBanner).toHaveTextContent('W032101');
    expect(screen.getByTestId('hk-room-card-401')).toHaveAttribute('data-hk-status', 'DIRTY');
    await user.click(within(conflictBulkBar).getByTestId('hk-bulk-clear-btn'));

    // 3. Clean floor 3: lock 306 first, set 305 DIRTY -> Floor 3 has 303 CLEANING, 305 DIRTY, 306 LOCKED, 307 REPAIR
    await user.click(screen.getByTestId('hk-edit-status-306'));
    const lockDialog = await screen.findByTestId('hk-room-status-dialog');
    await user.click(within(lockDialog).getByTestId('hk-status-option-LOCKED'));
    await user.click(within(lockDialog).getByTestId('hk-status-submit-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('hk-room-status-dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByTestId('hk-edit-status-305'));
    const dirtyDialog = await screen.findByTestId('hk-room-status-dialog');
    await user.click(within(dirtyDialog).getByTestId('hk-status-option-DIRTY'));
    await user.click(within(dirtyDialog).getByTestId('hk-status-submit-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('hk-room-status-dialog')).not.toBeInTheDocument();
    });

    await user.click(screen.getByTestId('clean-floor-btn-3'));
    const cleanDialog = await screen.findByTestId('clean-floor-dialog');
    expect(within(cleanDialog).getByTestId('clean-floor-target-rooms')).toHaveTextContent('303');
    expect(within(cleanDialog).getByTestId('clean-floor-target-rooms')).toHaveTextContent('305');
    expect(within(cleanDialog).getByTestId('clean-floor-untouched-rooms')).toHaveTextContent('306');
    expect(within(cleanDialog).getByTestId('clean-floor-untouched-rooms')).toHaveTextContent('307');

    await user.click(within(cleanDialog).getByTestId('clean-floor-confirm-btn'));
    await waitFor(() => {
      expect(screen.queryByTestId('clean-floor-dialog')).not.toBeInTheDocument();
    });

    expect(screen.getByTestId('hk-room-card-303')).toHaveAttribute('data-hk-status', 'CLEAN');
    expect(screen.getByTestId('hk-room-card-305')).toHaveAttribute('data-hk-status', 'CLEAN');
    expect(screen.getByTestId('hk-room-card-306')).toHaveAttribute('data-hk-status', 'LOCKED');
    expect(screen.getByTestId('hk-room-card-307')).toHaveAttribute('data-hk-status', 'REPAIR');

    // 4. Switch to FrontdeskBoard with same queryClient -> reflects new HK statuses (306 LOCKED, 401 DIRTY)
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    await user.click(screen.getByTestId('hk-quick-clean-402'));
    await waitFor(() => {
      expect(screen.getByTestId('hk-room-card-402')).toHaveAttribute('data-hk-status', 'CLEAN');
    });
    expect(invalidateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ queryKey: ['frontdesk', 'board'] }),
    );
    invalidateSpy.mockRestore();

    unmount();
    wrapUi(<FrontdeskBoard />, queryClient);
    const row306 = await screen.findByTestId('board-row-306');
    expect(row306.querySelector('[data-hk-status="LOCKED"]')).toBeInTheDocument();
    const row401 = screen.getByTestId('board-row-401');
    expect(row401.querySelector('[data-hk-status="DIRTY"]')).toBeInTheDocument();
    const row402 = screen.getByTestId('board-row-402');
    expect(row402.querySelector('[data-hk-status="CLEAN"]')).toBeInTheDocument();
  }, 25_000);

  it('auto-refreshes housekeeping board within configured interval', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    wrapUi(<HousekeepingView autoRefreshMs={120} />);

    await screen.findByTestId('hk-floor-section-2');
    const initialBoardCalls = fetchSpy.mock.calls.filter(([input]) =>
      String(input).includes('/api/v1/housekeeping/board'),
    ).length;

    await waitFor(
      () => {
        const nextCalls = fetchSpy.mock.calls.filter(([input]) =>
          String(input).includes('/api/v1/housekeeping/board'),
        ).length;
        expect(nextCalls).toBeGreaterThan(initialBoardCalls);
      },
      { timeout: 2_000 },
    );
    fetchSpy.mockRestore();
  });

  it('keeps clean-floor dialog open on error and aligns mock HK note/meta with API', async () => {
    const user = userEvent.setup();

    // 1. Mock setMockRoomsHkStatus keeps "" note as "" and check-in does not touch hkUpdatedAt/By
    const initialBoard = getMockHousekeepingBoard({});
    const room306 = initialBoard.rooms.find((r) => r.number === '306')!;
    const room204 = initialBoard.rooms.find((r) => r.number === '204')!;
    expect(room204.hkUpdatedAt).toBeNull();
    expect(room204.hkUpdatedBy).toBeNull();

    setMockRoomsHkStatus([room306.roomId], { status: 'CLEAN', note: '' });
    stayMockRoom('00000000-0101-4000-8000-000000000004', 'check-in');

    const updatedBoard = getMockHousekeepingBoard({});
    expect(updatedBoard.rooms.find((r) => r.number === '306')?.note).toBe('');
    const room204AfterCheckIn = updatedBoard.rooms.find((r) => r.number === '204')!;
    expect(room204AfterCheckIn.hkStatus).toBe('DIRTY');
    expect(room204AfterCheckIn.hkUpdatedAt).toBeNull();
    expect(room204AfterCheckIn.hkUpdatedBy).toBeNull();

    // 2. Clean-floor error keeps dialog open and shows inline error alert
    server.use(
      http.post(/\/api\/v1\/floors\/([^/]+)\/clean$/, () =>
        HttpResponse.json(
          { code: 'INTERNAL_ERROR', message: 'Không thể làm sạch tầng' },
          { status: 500 },
        ),
      ),
    );

    wrapUi(<HousekeepingView />);
    await screen.findByTestId('clean-floor-btn-3');
    await user.click(screen.getByTestId('clean-floor-btn-3'));
    const cleanDialog = await screen.findByTestId('clean-floor-dialog');
    await user.click(within(cleanDialog).getByTestId('clean-floor-confirm-btn'));

    const errorAlert = await within(cleanDialog).findByTestId('clean-floor-error');
    expect(errorAlert).toBeVisible();
    expect(screen.getByTestId('clean-floor-dialog')).toBeInTheDocument();
  });
});
