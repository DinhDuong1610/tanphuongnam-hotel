import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DataTable, type DataTableColumn } from '../index.js';

interface RoomRow {
  id: string;
  room: string;
  price: number;
}

const ROWS: RoomRow[] = [
  { id: 'r1', room: '201', price: 1090000 },
  { id: 'r2', room: '305', price: 2550000 },
  { id: 'r3', room: '102', price: 1290000 },
];

const COLUMNS: DataTableColumn<RoomRow>[] = [
  { id: 'room', header: 'Phòng', accessorKey: 'room', sortable: true },
  { id: 'price', header: 'Giá phòng', accessorKey: 'price', sortable: true, align: 'right' },
];

const STICKY_COLUMNS: DataTableColumn<RoomRow>[] = [
  ...COLUMNS,
  { id: 'actions', header: 'Thao tác', cell: () => 'Sửa' },
];

describe('DataTable', () => {
  it('pins the first and actions columns by default', () => {
    render(<DataTable columns={STICKY_COLUMNS} data={ROWS} />);
    expect(screen.getByRole('columnheader', { name: 'Phòng' })).toHaveClass('sticky', 'left-0');
    expect(screen.getByRole('columnheader', { name: 'Thao tác' })).toHaveClass('sticky', '-right-px');
    expect(screen.getByRole('cell', { name: '201' })).toHaveClass('sticky');
  });

  it('can turn off first/actions column pinning', () => {
    render(
      <DataTable
        columns={STICKY_COLUMNS}
        data={ROWS}
        stickyFirstColumn={false}
        stickyActionsColumn={false}
      />,
    );
    expect(screen.getByRole('columnheader', { name: 'Phòng' })).not.toHaveClass('sticky');
    expect(screen.getByRole('columnheader', { name: 'Thao tác' })).not.toHaveClass('sticky');
    expect(screen.getByRole('cell', { name: '201' })).not.toHaveClass('sticky');
  });

  it('sorts rows ascending, descending, and back to unsorted on header click', async () => {
    const user = userEvent.setup();
    render(<DataTable columns={COLUMNS} data={ROWS} />);

    const getRoomsInOrder = () => {
      const tbody = screen.getAllByRole('rowgroup')[1]!;
      return within(tbody)
        .getAllByRole('row')
        .map((row) => within(row).getAllByRole('cell')[0]!.textContent);
    };

    expect(getRoomsInOrder()).toEqual(['201', '305', '102']);

    const priceHeader = screen.getByRole('button', { name: 'Giá phòng' });
    await user.click(priceHeader);
    expect(priceHeader.closest('th')).toHaveAttribute('aria-sort', 'ascending');
    expect(getRoomsInOrder()).toEqual(['201', '102', '305']);

    await user.click(priceHeader);
    expect(priceHeader.closest('th')).toHaveAttribute('aria-sort', 'descending');
    expect(getRoomsInOrder()).toEqual(['305', '102', '201']);

    await user.click(priceHeader);
    expect(priceHeader.closest('th')).toHaveAttribute('aria-sort', 'none');
    expect(getRoomsInOrder()).toEqual(['201', '305', '102']);
  });

  it('supports single-row and select-all row selection', async () => {
    const user = userEvent.setup();
    const handleSelection = vi.fn();

    render(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        selectable
        onSelectedRowIdsChange={handleSelection}
      />,
    );

    const selectAll = screen.getByRole('checkbox', { name: 'Chọn tất cả dòng hiện tại' });
    const row1 = screen.getByRole('checkbox', { name: 'Chọn dòng r1' });

    await user.click(row1);
    expect(handleSelection).toHaveBeenLastCalledWith(['r1']);
    expect(selectAll).toHaveAttribute('data-state', 'indeterminate');

    await user.click(selectAll);
    expect(handleSelection).toHaveBeenLastCalledWith(['r1', 'r2', 'r3']);
    expect(selectAll).toHaveAttribute('data-state', 'checked');

    await user.click(selectAll);
    expect(handleSelection).toHaveBeenLastCalledWith([]);
  });
});
