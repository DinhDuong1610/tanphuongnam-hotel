import * as React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOARD_STATUS_META, TooltipProvider } from '@tpn/ui';
import { FrontdeskBoard } from '@/components/frontdesk/frontdesk-board';
import { BOARD_LEGEND_ORDER } from '@/components/frontdesk/board-layout';
import { LocaleProvider } from '@/i18n/locale-provider';
import { createAppQueryClient } from '@/lib/api';
import { buildMockBoardResponse } from '@/mocks/data/board';
import { server } from '@/mocks/node';
import { resetMockState } from '@/mocks/state';

const mockPush = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
}));

function renderFrontdeskBoard(options?: {
  initialFrom?: string;
  initialDays?: 14 | 21 | 31;
  onNavigate?: (url: string) => void;
}) {
  const queryClient = createAppQueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <LocaleProvider initialLocale="vi">
        <TooltipProvider delayDuration={0}>
          <FrontdeskBoard
            initialFrom={options?.initialFrom ?? '2026-12-13'}
            initialDays={options?.initialDays ?? 14}
            onNavigate={options?.onNavigate}
          />
        </TooltipProvider>
      </LocaleProvider>
    </QueryClientProvider>,
  );
}

describe('FrontdeskBoard component', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-13T10:00:00+07:00'));
    mockPush.mockReset();
    window.localStorage.clear();
    resetMockState({ authenticatedAs: 'minh' });
    server.use(
      http.get(/\/api\/v1\/frontdesk\/board(?:\?.*)?$/, ({ request }) => {
        const url = new URL(request.url);
        const from = url.searchParams.get('from') ?? '2026-12-13';
        const days = Number(url.searchParams.get('days') ?? 14);
        return HttpResponse.json(
          buildMockBoardResponse(from, days, { todayIso: '2026-12-13' }),
        );
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('removes board title/description header, renders 40 visible room rows, day headers, all 12 legend counters, and BOARD_STATUS_META colors', async () => {
    renderFrontdeskBoard();

    const grid = await screen.findByTestId('board-grid');
    const rows = within(grid).getAllByRole('row');
    // 1 sticky header row + 40 visible room rows (801, 802, 9000, 9001 hidden)
    expect(rows).toHaveLength(41);
    expect(screen.queryByRole('heading', { name: 'Tiền sảnh' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Sơ đồ Gantt/)).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument();
    expect(screen.queryByTestId('board-row-801')).not.toBeInTheDocument();
    expect(screen.queryByTestId('board-row-9000')).not.toBeInTheDocument();

    // 4 sticky left headers + 14 day headers
    const headers = within(rows[0]!).getAllByRole('columnheader');
    expect(headers).toHaveLength(18);
    expect(headers[4]).toHaveAttribute('data-date', '2026-12-13');
    expect(headers[4]).toHaveAttribute('data-today', 'true');

    // Legend renders all 12 statuses with counters matching mock
    const expectedBoard = buildMockBoardResponse('2026-12-13', 14, { todayIso: '2026-12-13' });
    const legend = screen.getByTestId('board-legend');
    for (const status of BOARD_LEGEND_ORDER) {
      const badge = within(legend).getByTestId(`legend-item-${status}`);
      expect(badge).toHaveTextContent(String(expectedBoard.counters[status]));
    }

    // Segment colour mapping matches BOARD_STATUS_META
    const inHouseSegment = screen.getByTestId('board-segment-00000000-0101-4000-8000-000000000002');
    for (const cls of BOARD_STATUS_META.IN_HOUSE.colorClass.split(' ')) {
      expect(inHouseSegment).toHaveClass(cls);
    }
    expect(inHouseSegment).toHaveAttribute('data-clipped-left', 'true');
  }, 15_000);

  it('switches range (14/21/31) and client-side room sorting', async () => {
    const user = userEvent.setup();
    renderFrontdeskBoard();

    await screen.findByTestId('board-grid');

    // Switch to 31-day Month view
    await user.click(screen.getByTestId('range-31'));
    await waitFor(() => {
      const rows = within(screen.getByTestId('board-grid')).getAllByRole('row');
      const headers = within(rows[0]!).getAllByRole('columnheader');
      expect(headers).toHaveLength(4 + 31);
    });

    // Switch sort to room number -> 201, 202, 203...
    await user.click(screen.getByTestId('sort-number'));
    const numberRows = within(screen.getByTestId('board-grid'))
      .getAllByRole('row')
      .slice(1, 5)
      .map((row) => row.getAttribute('data-room-number'));
    expect(numberRows).toEqual(['201', '202', '203', '204']);

    // Switch back to class sort -> TWJUI rooms (201, 301, 401, 501)
    await user.click(screen.getByTestId('sort-class'));
    const classRows = within(screen.getByTestId('board-grid'))
      .getAllByRole('row')
      .slice(1, 5)
      .map((row) => row.getAttribute('data-room-number'));
    expect(classRows).toEqual(['201', '301', '401', '501']);
  }, 15_000);

  it('shows action bar on segment click, wires Create/Edit and stay actions, and clears on Esc', async () => {
    vi.stubEnv('NEXT_PUBLIC_FEATURE_RESIDENCE', 'enabled');
    const user = userEvent.setup();
    renderFrontdeskBoard();

    const seg = await screen.findByTestId('board-segment-00000000-0101-4000-8000-000000000005');
    await user.click(seg);

    const actionBar = screen.getByTestId('board-action-bar');
    expect(actionBar).toHaveTextContent('W032104');

    const createLink = within(actionBar).getByTestId('action-create-booking');
    expect(createLink).toHaveAttribute(
      'href',
      expect.stringContaining('/reservations/new?kind=individual'),
    );

    const editLink = within(actionBar).getByTestId('action-edit-booking');
    expect(editLink).toHaveAttribute(
      'href',
      '/reservations/00000000-0201-4000-8000-000000000005',
    );

    await waitFor(() => {
      expect(within(actionBar).getByTestId('action-checkIn')).toBeEnabled();
      expect(within(actionBar).getByTestId('action-moveRoom')).toBeEnabled();
      expect(within(actionBar).getByTestId('action-updateRate')).toBeEnabled();
    });

    for (const key of ['checkOut', 'cancelRoom', 'cancelGroup']) {
      expect(within(actionBar).getByTestId(`action-${key}`)).toBeDisabled();
    }
    expect(within(actionBar).getByTestId('action-payment')).toHaveAttribute(
      'href',
      '/payments/00000000-0201-4000-8000-000000000005',
    );

    // Trigger check-in from action bar on W032104 (missing F12) -> shows inline error banner + link
    await user.click(within(actionBar).getByTestId('action-checkIn'));
    const stayBanner = await within(actionBar).findByTestId('board-stay-error-banner');
    expect(stayBanner).toHaveTextContent('Số CCCD/Hộ chiếu');
    expect(within(stayBanner).getByTestId('go-to-guests-missing-link')).toHaveAttribute(
      'href',
      '/reservations/00000000-0201-4000-8000-000000000005?tab=guests&roomId=00000000-0101-4000-8000-000000000005',
    );

    // Pressing Escape clears selection
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('board-action-bar')).not.toBeInTheDocument();
  }, 15_000);

  it('supports single-click empty cell selection and drag-select across multiple cells', async () => {
    const onNavigate = vi.fn();
    renderFrontdeskBoard({ onNavigate });

    await screen.findByTestId('board-grid');

    // Single click on empty cell 201 on 2026-12-14 selects 1 night and shows Tạo đặt phòng
    const cellDay1 = screen.getByTestId('board-cell-201-2026-12-14');
    fireEvent.pointerDown(cellDay1, { button: 0, pointerType: 'mouse' });
    fireEvent.pointerUp(cellDay1);

    const actionBar = await screen.findByTestId('board-action-bar');
    const createLink = within(actionBar).getByTestId('action-create-booking');
    expect(createLink).toHaveAttribute(
      'href',
      expect.stringContaining('from=2026-12-14&to=2026-12-15'),
    );
    expect(onNavigate).not.toHaveBeenCalled();

    // Drag across 3 empty cells on room 201 (2026-12-15 .. 2026-12-17 -> to=2026-12-18)
    const startCell = screen.getByTestId('board-cell-201-2026-12-15');
    const midCell = screen.getByTestId('board-cell-201-2026-12-16');
    const endCell = screen.getByTestId('board-cell-201-2026-12-17');

    fireEvent.pointerDown(startCell, { button: 0, pointerType: 'mouse' });
    fireEvent.pointerEnter(midCell);
    fireEvent.pointerEnter(endCell);
    expect(midCell).toHaveAttribute('data-selected', 'true');
    expect(endCell).toHaveAttribute('data-selected', 'true');
    fireEvent.pointerUp(endCell);

    expect(onNavigate).toHaveBeenCalledWith(
      '/reservations/new?kind=individual&roomId=00000000-0002-4000-8000-000000000001&from=2026-12-15&to=2026-12-18',
    );

    // Dragging across an existing segment must NOT start an empty-cell booking drag
    onNavigate.mockReset();
    const seg = screen.getByTestId('board-segment-00000000-0101-4000-8000-000000000005');
    fireEvent.pointerDown(seg, { button: 0, pointerType: 'mouse' });
    fireEvent.pointerEnter(endCell);
    fireEvent.pointerUp(endCell);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('reaches segment tooltip via keyboard focus', async () => {
    const user = userEvent.setup();
    renderFrontdeskBoard();

    const seg = await screen.findByTestId('board-segment-00000000-0101-4000-8000-000000000005');
    seg.focus();
    const tooltip = await screen.findByTestId('segment-tooltip-00000000-0101-4000-8000-000000000005');
    expect(tooltip).toHaveTextContent('W032104');
    expect(tooltip).toHaveTextContent('Phạm Quốc Bảo');
    expect(tooltip).toHaveTextContent('TVK-55102');
    await user.keyboard('{Escape}');
  });

  it('opens unassigned reservations drawer with reservation links', async () => {
    const user = userEvent.setup();
    renderFrontdeskBoard();

    await screen.findByTestId('board-grid');
    await user.click(screen.getByTestId('unassigned-trigger'));
    const drawerBody = await screen.findByTestId('unassigned-drawer-body');
    const itemW = within(drawerBody).getByTestId('unassigned-item-W032198');
    expect(itemW).toBeInTheDocument();
    expect(within(itemW).getByRole('link', { name: 'Mở đặt phòng' })).toHaveAttribute(
      'href',
      '/reservations/00000000-0202-4000-8000-000000000001',
    );
    expect(within(drawerBody).getByTestId('unassigned-item-B000043')).toBeInTheDocument();
  });

  it('renders error retry state on API failure and empty state when rooms list is empty', async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    server.use(
      http.get(/\/api\/v1\/frontdesk\/board(?:\?.*)?$/, ({ request }) => {
        if (shouldFail) {
          return HttpResponse.json(
            { code: 'BUSINESS_RULE', message: 'Lỗi kết nối thử nghiệm' },
            { status: 422 },
          );
        }
        const url = new URL(request.url);
        const from = url.searchParams.get('from') ?? '2026-12-13';
        const days = Number(url.searchParams.get('days') ?? 14);
        return HttpResponse.json(
          buildMockBoardResponse(from, days, { todayIso: '2026-12-13' }),
        );
      }),
    );

    renderFrontdeskBoard();
    const errorBox = await screen.findByTestId('board-error');
    expect(errorBox).toHaveTextContent('Lỗi kết nối thử nghiệm');

    shouldFail = false;
    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByTestId('board-grid');

    // Empty state
    server.use(
      http.get(/\/api\/v1\/frontdesk\/board(?:\?.*)?$/, ({ request }) => {
        const url = new URL(request.url);
        const from = url.searchParams.get('from') ?? '2026-12-13';
        const days = Number(url.searchParams.get('days') ?? 14);
        const base = buildMockBoardResponse(from, days, { todayIso: '2026-12-13' });
        return HttpResponse.json({ ...base, rooms: [], segments: [] });
      }),
    );

    await user.click(screen.getByTestId('range-21'));
    await screen.findByTestId('board-empty');
  });

  it('filters hidden rooms client-side unless they hold an in-window segment', async () => {
    server.use(
      http.get(/\/api\/v1\/frontdesk\/board(?:\?.*)?$/, ({ request }) => {
        const url = new URL(request.url);
        const from = url.searchParams.get('from') ?? '2026-12-13';
        const days = Number(url.searchParams.get('days') ?? 14);
        // Simulate an unfiltered board response containing all 44 rooms (no hidden room has segments)
        return HttpResponse.json(
          buildMockBoardResponse(from, days, {
            todayIso: '2026-12-13',
            hiddenRoomIds: new Set(),
          }),
        );
      }),
    );

    renderFrontdeskBoard();
    const grid = await screen.findByTestId('board-grid');
    await waitFor(() => {
      expect(within(grid).getAllByRole('row')).toHaveLength(41);
    });
    expect(screen.queryByTestId('board-row-801')).not.toBeInTheDocument();
    expect(screen.queryByTestId('board-row-9000')).not.toBeInTheDocument();
  });
});
