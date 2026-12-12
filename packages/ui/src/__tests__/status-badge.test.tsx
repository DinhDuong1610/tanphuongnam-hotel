import { BoardStatus, HousekeepingStatus } from '@tpn/contracts';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  BOARD_STATUS_META,
  HOUSEKEEPING_STATUS_META,
  HousekeepingBadge,
  StatusBadge,
  type BoardStatusOrEmpty,
} from '../index.js';

describe('StatusBadge & HousekeepingBadge', () => {
  it('maps all 11 BoardStatus values plus EMPTY with distinct legacy colors and labels', () => {
    const allStatuses: BoardStatusOrEmpty[] = [...BoardStatus.options, 'EMPTY'];
    expect(allStatuses).toHaveLength(12);

    render(
      <div>
        {allStatuses.map((status, idx) => (
          <StatusBadge key={status} status={status} locale="en" count={idx + 1} />
        ))}
      </div>,
    );

    const expectedLegacyLabels: Record<BoardStatusOrEmpty, string> = {
      CONFIRMED: 'Confirmed',
      TENTATIVE: 'Tentative',
      DEPOSITED: 'Deposited',
      EXP_ARRIVAL: 'Exp Arrival',
      NO_SHOW: 'No show',
      FOC: 'F.O.C',
      IN_HOUSE: 'In house',
      EXP_DEPARTURE: 'Exp Departure',
      CHECKED_OUT: 'Checked Out',
      LATE_CHECKED_OUT: 'Late checked out',
      LOCK: 'Lock',
      EMPTY: 'Empty',
    };

    const colorSignatures = new Set<string>();
    for (const status of allStatuses) {
      const el = screen.getByText(expectedLegacyLabels[status]).closest('[data-status]');
      expect(el).toHaveAttribute('data-status', status);
      colorSignatures.add(BOARD_STATUS_META[status].colorClass);
    }
    expect(colorSignatures.size).toBe(12);
  });

  it('maps all 6 HousekeepingStatus values', () => {
    const statuses = HousekeepingStatus.options;
    expect(statuses).toHaveLength(6);

    render(
      <div>
        {statuses.map((st) => (
          <HousekeepingBadge key={st} status={st} />
        ))}
      </div>,
    );

    for (const st of statuses) {
      const meta = HOUSEKEEPING_STATUS_META[st];
      const badge = screen.getByText(meta.labelVi);
      expect(badge).toHaveAttribute('data-hk-status', st);
    }
  });
});
