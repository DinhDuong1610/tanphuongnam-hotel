import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  Button,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Select,
} from '../index.js';

describe('Dialog focus trap & Select combobox', () => {
  it('traps focus inside Dialog and closes on Escape', async () => {
    const user = userEvent.setup();

    render(
      <div>
        <button type="button">Outside button</button>
        <Dialog>
          <DialogTrigger asChild>
            <Button>Mở hộp thoại</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Xác nhận nhận phòng</DialogTitle>
              <DialogDescription>Kiểm tra thông tin khách trước khi nhận phòng.</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <Input aria-label="Ghi chú" />
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Hủy</Button>
              </DialogClose>
              <Button>Lưu</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>,
    );

    const outsideBtn = screen.getByRole('button', { name: 'Outside button' });
    const trigger = screen.getByRole('button', { name: 'Mở hộp thoại' });
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toBeInTheDocument();

    // Tab several times and assert focus remains within the dialog (never reaches Outside button)
    for (let i = 0; i < 6; i += 1) {
      await user.tab();
      expect(document.activeElement).not.toBe(outsideBtn);
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('filters Vietnamese diacritics in searchable Select combobox', async () => {
    const user = userEvent.setup();
    const handleSelect = vi.fn();

    render(
      <Select
        searchable
        aria-label="Quốc tịch"
        onValueChange={handleSelect}
        options={[
          { value: 'VNM', label: 'Việt Nam' },
          { value: 'KOR', label: 'Hàn Quốc' },
          { value: 'JPN', label: 'Nhật Bản' },
        ]}
      />,
    );

    await user.click(screen.getByRole('combobox', { name: 'Quốc tịch' }));
    const searchInput = screen.getByPlaceholderText('Tìm kiếm...');
    await user.type(searchInput, 'viet');

    expect(screen.getByRole('option', { name: 'Việt Nam' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Hàn Quốc' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('option', { name: 'Việt Nam' }));
    expect(handleSelect).toHaveBeenCalledWith('VNM');
  });
});
