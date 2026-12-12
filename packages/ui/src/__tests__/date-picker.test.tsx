import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  DatePicker,
  formatDisplayDate,
  formatDisplayDateTime,
  parseDisplayDate,
} from '../index.js';

describe('date helpers & DatePicker', () => {
  it('formats dates in dd/MM/yyyy and Asia/Ho_Chi_Minh timezone', () => {
    expect(formatDisplayDate('2026-12-13')).toBe('13/12/2026');
    // 18:30 UTC on Dec 13 is 01:30 Dec 14 in Asia/Ho_Chi_Minh (+07:00)
    expect(formatDisplayDateTime('2026-12-13T18:30:00Z')).toBe('14/12/2026 01:30');
    expect(parseDisplayDate('13/12/2026')).toBe('2026-12-13');
    // Strict calendar validation rejects impossible dates like 31/02
    expect(parseDisplayDate('31/02/2026')).toBeNull();
  });

  it('displays dd/MM/yyyy and emits ISO date on typed valid input or calendar selection', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(
      <DatePicker
        aria-label="Ngày đến"
        defaultValue="2026-12-13"
        onValueChange={handleChange}
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Ngày đến' });
    expect(input).toHaveValue('13/12/2026');

    await user.clear(input);
    await user.type(input, '25/12/2026');
    expect(handleChange).toHaveBeenLastCalledWith('2026-12-25');

    // Invalid date keeps draft until blur, then restores last valid value
    await user.clear(input);
    await user.type(input, '31/02/2026');
    fireEvent.blur(input);
    expect(input).toHaveValue('25/12/2026');

    // Selecting a day from calendar popover updates value
    await user.click(screen.getByRole('button', { name: 'Chọn ngày trên lịch' }));
    await user.click(screen.getByRole('button', { name: '20/12/2026' }));
    expect(handleChange).toHaveBeenLastCalledWith('2026-12-20');
    expect(input).toHaveValue('20/12/2026');
  });
});
