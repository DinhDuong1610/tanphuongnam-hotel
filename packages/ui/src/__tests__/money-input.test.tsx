import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { formatVnd, MoneyInput, parseVnd } from '../index.js';

describe('money helpers & MoneyInput', () => {
  it('formats and parses integer VND values accurately', () => {
    expect(formatVnd(1090000)).toBe('1.090.000');
    expect(formatVnd(0)).toBe('0');
    expect(formatVnd(-500000)).toBe('-500.000');
    expect(formatVnd(null)).toBe('');

    expect(parseVnd('1.090.000')).toBe(1090000);
    expect(parseVnd('2550000')).toBe(2550000);
    expect(parseVnd('')).toBeNull();
    expect(parseVnd('-500.000', { allowNegative: true })).toBe(-500000);
  });

  it('displays formatted VND and emits integer VND on user input', async () => {
    const user = userEvent.setup();
    const handleChange = vi.fn();

    render(<MoneyInput aria-label="Giá phòng" defaultValue={1090000} onValueChange={handleChange} />);

    const input = screen.getByRole('textbox', { name: 'Giá phòng' });
    expect(input).toHaveValue('1.090.000');

    await user.clear(input);
    expect(handleChange).toHaveBeenLastCalledWith(null);

    await user.type(input, '2550000');
    expect(input).toHaveValue('2.550.000');
    expect(handleChange).toHaveBeenLastCalledWith(2550000);
  });

  it('clamps out-of-range values on blur', () => {
    const handleChange = vi.fn();
    render(
      <MoneyInput
        aria-label="Đặt cọc"
        defaultValue={50000}
        min={100000}
        max={5000000}
        onValueChange={handleChange}
      />,
    );

    const input = screen.getByRole('textbox', { name: 'Đặt cọc' });
    fireEvent.blur(input);
    expect(handleChange).toHaveBeenCalledWith(100000);
    expect(input).toHaveValue('100.000');
  });
});
