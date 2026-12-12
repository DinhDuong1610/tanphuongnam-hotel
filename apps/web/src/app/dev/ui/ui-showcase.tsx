'use client';

import * as React from 'react';
import {
  Badge,
  BOARD_STATUS_META,
  Button,
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  DataTable,
  type DataTableColumn,
  DatePicker,
  DateRangePicker,
  type DateRangeValue,
  DateTimePicker,
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
  EmptyState,
  FormField,
  formatDisplayDate,
  formatVnd,
  HOUSEKEEPING_STATUS_META,
  HousekeepingBadge,
  IconButton,
  Input,
  Kbd,
  MoneyInput,
  NumberInput,
  PageHeader,
  Popover,
  PopoverContent,
  PopoverTrigger,
  RadioGroup,
  RadioGroupItem,
  Select,
  type SelectOption,
  Skeleton,
  Spinner,
  StatusBadge,
  type BoardStatusOrEmpty,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  toast,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@tpn/ui';
import type { HousekeepingStatus } from '@tpn/contracts';
import {
  BedDouble,
  CalendarCheck,
  ChevronDown,
  CreditCard,
  Info,
  KeyRound,
  LogIn,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';

interface SampleBookingRow {
  id: string;
  code: string;
  roomNumber: string;
  roomClass: string;
  guestName: string;
  companyName: string;
  arrivalIso: string;
  nights: number;
  amountVnd: number;
  status: BoardStatusOrEmpty;
  hkStatus: HousekeepingStatus;
}

const SAMPLE_BOOKINGS: readonly SampleBookingRow[] = [
  {
    id: 'bk-1',
    code: 'W032127',
    roomNumber: '201',
    roomClass: 'TWJUI',
    guestName: 'Nguyễn Minh Tuấn',
    companyName: 'BOOKING.COM',
    arrivalIso: '2026-12-13',
    nights: 2,
    amountVnd: 2180000,
    status: 'EXP_ARRIVAL',
    hkStatus: 'CLEAN',
  },
  {
    id: 'bk-2',
    code: 'B000042',
    roomNumber: '302',
    roomClass: 'KINDB',
    guestName: 'Trần Thị Thu Hà',
    companyName: 'VIETRAVEL ĐÀ NẴNG',
    arrivalIso: '2026-12-12',
    nights: 3,
    amountVnd: 3270000,
    status: 'IN_HOUSE',
    hkStatus: 'DIRTY',
  },
  {
    id: 'bk-3',
    code: 'W032129',
    roomNumber: '405',
    roomClass: 'SUIKIN',
    guestName: 'Lê Hoàng Nam',
    companyName: 'AGODA',
    arrivalIso: '2026-12-14',
    nights: 1,
    amountVnd: 1290000,
    status: 'DEPOSITED',
    hkStatus: 'CLEAN',
  },
  {
    id: 'bk-4',
    code: 'W032130',
    roomNumber: '501',
    roomClass: 'DLXFAM',
    guestName: 'Phạm Quốc Bảo',
    companyName: 'WALKIN',
    arrivalIso: '2026-12-11',
    nights: 2,
    amountVnd: 2980000,
    status: 'EXP_DEPARTURE',
    hkStatus: 'CLEANING',
  },
  {
    id: 'bk-5',
    code: 'B000043',
    roomNumber: '601',
    roomClass: 'TOWAPT',
    guestName: 'Đặng Kim Anh',
    companyName: 'SAIGONTOURIST',
    arrivalIso: '2026-12-15',
    nights: 4,
    amountVnd: 6600000,
    status: 'CONFIRMED',
    hkStatus: 'CLEAN',
  },
  {
    id: 'bk-6',
    code: 'W032132',
    roomNumber: '702',
    roomClass: 'STUAPT',
    guestName: 'Kim Min-jun',
    companyName: 'EXPEDIA',
    arrivalIso: '2026-12-12',
    nights: 1,
    amountVnd: 0,
    status: 'FOC',
    hkStatus: 'REPAIR',
  },
  {
    id: 'bk-7',
    code: 'W032135',
    roomNumber: '801',
    roomClass: 'SUTAPT',
    guestName: 'Võ Thành Đạt',
    companyName: 'TRAVELOKA',
    arrivalIso: '2026-12-10',
    nights: 2,
    amountVnd: 5100000,
    status: 'LATE_CHECKED_OUT',
    hkStatus: 'DIRTY',
  },
];

const COMPANY_OPTIONS: readonly SelectOption[] = [
  { value: 'WALKIN', label: 'WALKIN — Khách lẻ trực tiếp', keywords: 'walkin le' },
  { value: 'BOOKING', label: 'BOOKING.COM', description: 'Kênh OTA quốc tế', keywords: 'ota' },
  { value: 'AGODA', label: 'AGODA', description: 'Kênh OTA châu Á', keywords: 'ota' },
  { value: 'EXPEDIA', label: 'EXPEDIA', description: 'Kênh OTA', keywords: 'ota' },
  { value: 'TRAVELOKA', label: 'TRAVELOKA', description: 'Kênh OTA Đông Nam Á', keywords: 'ota' },
  { value: 'AIRBNB', label: 'AIRBNB', description: 'Căn hộ & phòng nghỉ', keywords: 'ota' },
  { value: 'VIETRAVEL', label: 'Công ty Du lịch Vietravel Đà Nẵng', description: 'Đại lý lữ hành' },
  { value: 'SAIGONTOURIST', label: 'Saigontourist Travel', description: 'Đại lý lữ hành' },
  { value: 'HOIANTRAVEL', label: 'Hội An Heritage Tours', description: 'Khách đoàn miền Trung' },
];

const NATION_OPTIONS: readonly SelectOption[] = [
  { value: 'VNM', label: 'Việt Nam (VNM)', keywords: 'viet nam vn' },
  { value: 'KOR', label: 'Hàn Quốc (KOR)', keywords: 'korea han quoc' },
  { value: 'JPN', label: 'Nhật Bản (JPN)', keywords: 'japan nhat ban' },
  { value: 'USA', label: 'Hoa Kỳ (USA)', keywords: 'america my' },
  { value: 'GBR', label: 'Anh Quốc (GBR)', keywords: 'uk england' },
  { value: 'FRA', label: 'Pháp (FRA)', keywords: 'france phap' },
  { value: 'AUS', label: 'Úc (AUS)', keywords: 'australia uc' },
  { value: 'SGP', label: 'Singapore (SGP)', keywords: 'singapore' },
];

const PRICE_TYPE_OPTIONS: readonly SelectOption[] = [
  { value: 'CB', label: 'CB — Giá công bố' },
  { value: 'KM', label: 'GIA KHUYEN MAI — Khuyến mãi' },
  { value: 'FOC', label: 'FOC — Miễn phí (F.O.C)' },
];

const STATUS_KEYS: readonly BoardStatusOrEmpty[] = [
  'CONFIRMED',
  'TENTATIVE',
  'DEPOSITED',
  'EXP_ARRIVAL',
  'NO_SHOW',
  'FOC',
  'IN_HOUSE',
  'EXP_DEPARTURE',
  'CHECKED_OUT',
  'LATE_CHECKED_OUT',
  'LOCK',
  'EMPTY',
];

const STATUS_COUNTS: Record<BoardStatusOrEmpty, number> = {
  CONFIRMED: 12,
  TENTATIVE: 3,
  DEPOSITED: 5,
  EXP_ARRIVAL: 4,
  NO_SHOW: 1,
  FOC: 2,
  IN_HOUSE: 18,
  EXP_DEPARTURE: 6,
  CHECKED_OUT: 4,
  LATE_CHECKED_OUT: 1,
  LOCK: 2,
  EMPTY: 9,
};

const HK_KEYS: readonly HousekeepingStatus[] = [
  'CLEAN',
  'DIRTY',
  'CLEANING',
  'OUT_OF_ORDER',
  'REPAIR',
  'LOCKED',
];

export function UiShowcase() {
  const [statusLocale, setStatusLocale] = React.useState<'vi' | 'en'>('vi');
  const [priceVnd, setPriceVnd] = React.useState<number | null>(1090000);
  const [priceUsd, setPriceUsd] = React.useState<number | null>(45.5);
  const [adults, setAdults] = React.useState<number | null>(2);
  const [companyId, setCompanyId] = React.useState<string | null>('BOOKING');
  const [nationIso3, setNationIso3] = React.useState<string | null>('VNM');
  const [priceType, setPriceType] = React.useState<string | null>('CB');
  const [arrivalDate, setArrivalDate] = React.useState<string | null>('2026-12-13');
  const [dateRange, setDateRange] = React.useState<DateRangeValue>({
    from: '2026-12-13',
    to: '2026-12-16',
  });
  const [checkInAt, setCheckInAt] = React.useState<string | null>('2026-12-13T14:00:00+07:00');
  const [currencyRadio, setCurrencyRadio] = React.useState('VND');
  const [showGuestOnBoard, setShowGuestOnBoard] = React.useState(true);
  const [hidePriceOnInvoice, setHidePriceOnInvoice] = React.useState(false);
  const [confirmCheck, setConfirmCheck] = React.useState<boolean | 'indeterminate'>(true);
  const [note, setNote] = React.useState('Khách yêu cầu phòng tầng cao, không hút thuốc.');

  const [tableDense, setTableDense] = React.useState(true);
  const [tableLoading, setTableLoading] = React.useState(false);
  const [tableEmpty, setTableEmpty] = React.useState(false);
  const [selectedRows, setSelectedRows] = React.useState<string[]>(['bk-2']);
  const [tablePage, setTablePage] = React.useState(1);

  const columns = React.useMemo<readonly DataTableColumn<SampleBookingRow>[]>(
    () => [
      {
        id: 'code',
        header: 'Mã RSV',
        accessorKey: 'code',
        sortable: true,
        cell: (row) => (
          <span className="font-[var(--font-mono)] font-semibold text-[var(--color-brand-700)]">
            {row.code}
          </span>
        ),
      },
      {
        id: 'roomNumber',
        header: 'Phòng',
        accessorKey: 'roomNumber',
        sortable: true,
        cell: (row) => (
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span>{row.roomNumber}</span>
            <Badge size="sm" variant="outline">
              {row.roomClass}
            </Badge>
          </span>
        ),
      },
      {
        id: 'guestName',
        header: 'Tên khách / Nguồn',
        accessorKey: 'guestName',
        sortable: true,
        cell: (row) => (
          <div>
            <div className="font-medium text-[var(--color-text)]">{row.guestName}</div>
            <div className="text-xs text-[var(--color-text-muted)]">{row.companyName}</div>
          </div>
        ),
      },
      {
        id: 'arrivalIso',
        header: 'Ngày đến',
        accessorKey: 'arrivalIso',
        sortable: true,
        cell: (row) => (
          <span className="font-[var(--font-mono)] text-xs">
            {formatDisplayDate(row.arrivalIso)}
          </span>
        ),
      },
      {
        id: 'nights',
        header: 'Đêm',
        accessorKey: 'nights',
        sortable: true,
        align: 'center',
      },
      {
        id: 'amountVnd',
        header: 'Tiền phòng',
        accessorKey: 'amountVnd',
        sortable: true,
        align: 'right',
        cell: (row) => (
          <span className="font-[var(--font-mono)] font-medium">
            {formatVnd(row.amountVnd)} ₫
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Trạng thái',
        accessorKey: 'status',
        sortable: true,
        cell: (row) => <StatusBadge status={row.status} size="sm" />,
      },
      {
        id: 'hkStatus',
        header: 'Buồng',
        accessorKey: 'hkStatus',
        cell: (row) => <HousekeepingBadge status={row.hkStatus} size="sm" />,
      },
    ],
    [],
  );

  return (
    <div className="min-h-screen bg-[var(--color-bg)]">
      <PageHeader
        title="Hệ thống thiết kế Tân Phương Nam Hotel"
        description="Thư viện @tpn/ui (React 19 + Tailwind CSS 4 + Radix UI) cho ứng dụng Lễ tân & Thu ngân."
        breadcrumbs={[
          { label: 'Lễ tân', href: '/' },
          { label: 'Công cụ dev' },
          { label: 'Design System (/dev/ui)' },
        ]}
        badge={<Badge variant="brand">v0.1 • Tokens chờ Figma</Badge>}
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" rightIcon={<ChevronDown className="h-3.5 w-3.5" />}>
                  Thao tác lễ tân
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Nghiệp vụ phòng đang chọn</DropdownMenuLabel>
                <DropdownMenuItem
                  onSelect={() =>
                    toast({
                      title: 'Đã mở form Check-in phòng 201',
                      description: 'Khách Nguyễn Minh Tuấn — TWJUI',
                      variant: 'info',
                    })
                  }
                >
                  <LogIn className="h-4 w-4 text-[var(--color-success-600)]" />
                  <span>Check-in khách lẻ</span>
                  <DropdownMenuShortcut>F2</DropdownMenuShortcut>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    toast({
                      title: 'Đã ghi nhận phiếu đặt cọc',
                      description: 'Số tiền 1.000.000 ₫ — Tiền mặt',
                      variant: 'success',
                    })
                  }
                >
                  <CreditCard className="h-4 w-4 text-[var(--color-brand)]" />
                  <span>Thu tiền đặt cọc</span>
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <KeyRound className="h-4 w-4" />
                  <span>Chuyển phòng</span>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive>
                  <Trash2 className="h-4 w-4" />
                  <span>Hủy đặt phòng</span>
                  <DropdownMenuShortcut>Del</DropdownMenuShortcut>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <Button
              variant="primary"
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() =>
                toast({
                  title: 'Tạo đặt phòng mới',
                  description: 'Mở màn hình đặt phòng khách lẻ (FE-04).',
                  variant: 'success',
                })
              }
            >
              Tạo đặt phòng
            </Button>
          </>
        }
      />

      <main className="mx-auto flex w-full max-w-[1400px] flex-col gap-5 p-5">
        {/* 1. Tokens & Typography */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>1. Bảng màu & Biến thiết kế (tokens.css)</CardTitle>
              <CardDescription>
                Nền sáng gọn mật độ cao (14px base), điểm nhấn cam đất đồng bộ thanh tiêu đề hệ thống cũ.
              </CardDescription>
            </div>
            <CardAction>
              <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
                <span>Phím tắt:</span>
                <Kbd>Esc</Kbd>
                <Kbd>Ctrl+K</Kbd>
                <Kbd>F5</Kbd>
              </div>
            </CardAction>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
              <div className="h-9 rounded-[var(--radius-sm)] bg-[var(--color-brand)]" />
              <div className="mt-2 text-xs font-semibold">Brand Terracotta</div>
              <div className="font-[var(--font-mono)] text-[11px] text-[var(--color-text-muted)]">
                --color-brand (#c84b18)
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
              <div className="h-9 rounded-[var(--radius-sm)] bg-[var(--color-brand-50)] border border-[var(--color-brand-200)]" />
              <div className="mt-2 text-xs font-semibold">Brand Subtle</div>
              <div className="font-[var(--font-mono)] text-[11px] text-[var(--color-text-muted)]">
                --color-brand-50
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
              <div className="h-9 rounded-[var(--radius-sm)] bg-[var(--color-text)]" />
              <div className="mt-2 text-xs font-semibold">Text Primary</div>
              <div className="font-[var(--font-mono)] text-[11px] text-[var(--color-text-muted)]">
                --color-text (#0f172a)
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
              <div className="h-9 rounded-[var(--radius-sm)] bg-[var(--color-success-600)]" />
              <div className="mt-2 text-xs font-semibold">Success</div>
              <div className="font-[var(--font-mono)] text-[11px] text-[var(--color-text-muted)]">
                --color-success-600
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
              <div className="h-9 rounded-[var(--radius-sm)] bg-[var(--color-warning-600)]" />
              <div className="mt-2 text-xs font-semibold">Warning</div>
              <div className="font-[var(--font-mono)] text-[11px] text-[var(--color-text-muted)]">
                --color-warning-600
              </div>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] p-2.5">
              <div className="h-9 rounded-[var(--radius-sm)] bg-[var(--color-danger-600)]" />
              <div className="mt-2 text-xs font-semibold">Danger</div>
              <div className="font-[var(--font-mono)] text-[11px] text-[var(--color-text-muted)]">
                --color-danger-600
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 2. Status Badges & Housekeeping Badges */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>2. Huy hiệu trạng thái sơ đồ & Buồng phòng (StatusBadge / HousekeepingBadge)</CardTitle>
              <CardDescription>
                11 trạng thái BoardStatus từ @tpn/contracts + EMPTY (giữ đúng màu hệ thống cũ) và 6 trạng thái buồng phòng.
              </CardDescription>
            </div>
            <CardAction>
              <div className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--color-border)] p-0.5">
                <Button
                  size="xs"
                  variant={statusLocale === 'vi' ? 'primary' : 'ghost'}
                  onClick={() => setStatusLocale('vi')}
                >
                  Tiếng Việt
                </Button>
                <Button
                  size="xs"
                  variant={statusLocale === 'en' ? 'primary' : 'ghost'}
                  onClick={() => setStatusLocale('en')}
                >
                  Legacy EN
                </Button>
              </div>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Chú thích màu sơ đồ Tiền sảnh (11 BoardStatus + EMPTY)
              </p>
              <div className="flex flex-wrap gap-2">
                {STATUS_KEYS.map((st) => (
                  <StatusBadge
                    key={st}
                    status={st}
                    locale={statusLocale}
                    count={STATUS_COUNTS[st]}
                    title={BOARD_STATUS_META[st].labelEn}
                  />
                ))}
              </div>
            </div>

            <div className="border-t border-[var(--color-border-subtle)] pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Trạng thái Buồng phòng (HousekeepingBadge)
              </p>
              <div className="flex flex-wrap gap-2">
                {HK_KEYS.map((hk) => (
                  <HousekeepingBadge
                    key={hk}
                    status={hk}
                    locale={statusLocale}
                    title={HOUSEKEEPING_STATUS_META[hk].labelEn}
                  />
                ))}
              </div>
            </div>

            <div className="border-t border-[var(--color-border-subtle)] pt-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                Huy hiệu chung (Badge)
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Badge>Mặc định</Badge>
                <Badge variant="brand">Hạng TWJUI</Badge>
                <Badge variant="success">Đã thu đủ</Badge>
                <Badge variant="warning">Chưa gán phòng</Badge>
                <Badge variant="danger">Còn nợ 450.000 ₫</Badge>
                <Badge variant="info">Đoàn 12 khách</Badge>
                <Badge variant="outline">Phòng ảo 9000</Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 3. Buttons & Feedback Indicators */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>3. Nút bấm, IconButton & Trạng thái tương tác</CardTitle>
              <CardDescription>
                Biến thể primary, secondary, outline, ghost, danger; kích thước xs/sm/md/lg; loading & disabled.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" leftIcon={<CalendarCheck className="h-4 w-4" />}>
                Lưu đặt phòng
              </Button>
              <Button variant="secondary">Lưu nháp</Button>
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />}>
                In đăng ký
              </Button>
              <Button variant="ghost">Làm mới</Button>
              <Button variant="danger" leftIcon={<LogOut className="h-4 w-4" />}>
                Hủy phòng
              </Button>
              <Button variant="primary" loading>
                Đang lưu...
              </Button>
              <Button variant="outline" disabled>
                Đã khóa
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--color-border-subtle)] pt-3">
              <Button size="xs" variant="outline">
                Cỡ XS
              </Button>
              <Button size="sm" variant="outline">
                Cỡ SM
              </Button>
              <Button size="md" variant="outline">
                Cỡ MD
              </Button>
              <Button size="lg" variant="outline">
                Cỡ LG
              </Button>

              <span className="mx-2 h-5 w-px bg-[var(--color-border)]" aria-hidden="true" />

              <Tooltip>
                <TooltipTrigger asChild>
                  <IconButton
                    variant="outline"
                    aria-label="Làm mới sơ đồ"
                    icon={<RefreshCw className="h-4 w-4" />}
                    onClick={() => toast({ title: 'Đã làm mới dữ liệu sơ đồ', variant: 'info' })}
                  />
                </TooltipTrigger>
                <TooltipContent>Làm mới sơ đồ phòng (F5)</TooltipContent>
              </Tooltip>

              <IconButton
                variant="primary"
                aria-label="Thêm khách lưu trú"
                icon={<Plus className="h-4 w-4" />}
              />
              <IconButton
                variant="ghost"
                aria-label="Đang đồng bộ"
                loading
                icon={<RefreshCw className="h-4 w-4" />}
              />
              <Spinner size="md" className="ml-2 text-[var(--color-brand)]" />
            </div>
          </CardContent>
        </Card>

        {/* 4. Form Inputs, MoneyInput, DatePickers, Select Combobox */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>4. Nhập liệu, Tiền tệ (VND), Ngày giờ & Bộ chọn tìm kiếm</CardTitle>
              <CardDescription>
                Định dạng tiền Việt 1.090.000 (số nguyên đồng), ngày dd/MM/yyyy theo múi giờ Asia/Ho_Chi_Minh.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <FormField label="Họ và tên khách" required hint="Gõ không dấu hoặc có dấu để tìm hồ sơ cũ.">
              <Input
                placeholder="VD: Nguyễn Văn An"
                defaultValue="Nguyễn Minh Tuấn"
                leftAddon={<Search className="h-3.5 w-3.5" />}
              />
            </FormField>

            <FormField
              label="Giá phòng mỗi đêm (VNĐ)"
              required
              hint={`Giá trị nguyên phát ra: ${priceVnd === null ? 'null' : `${priceVnd} đồng`}`}
            >
              <MoneyInput
                value={priceVnd}
                onValueChange={setPriceVnd}
                placeholder="0"
              />
            </FormField>

            <FormField
              label="Giá tham khảo (USD)"
              hint={`Giá trị số thực USD: ${priceUsd ?? 'null'}`}
            >
              <MoneyInput
                currency="USD"
                value={priceUsd}
                onValueChange={setPriceUsd}
              />
            </FormField>

            <FormField label="Số người lớn (NumberInput)" hint="Dùng nút +/- hoặc nhập tay.">
              <NumberInput
                value={adults}
                onValueChange={setAdults}
                min={1}
                max={10}
                showSteppers
              />
            </FormField>

            <FormField label="Số CCCD / Hộ chiếu (trạng thái lỗi)" error="CCCD phải gồm đủ 12 chữ số.">
              <Input defaultValue="04809100" placeholder="Nhập 12 số CCCD" />
            </FormField>

            <FormField label="Mã đặt phòng (chỉ đọc / vô hiệu)">
              <Input defaultValue="W032127" disabled />
            </FormField>

            <FormField label="Công ty / Nguồn khách (Combobox tìm kiếm)" required>
              <Select
                searchable
                clearable
                options={COMPANY_OPTIONS}
                value={companyId}
                onValueChange={setCompanyId}
                placeholder="Chọn công ty / OTA..."
                searchPlaceholder="Tìm tên hoặc mã OTA..."
              />
            </FormField>

            <FormField label="Quốc tịch (ISO-3 tìm kiếm tiếng Việt)">
              <Select
                searchable
                clearable
                options={NATION_OPTIONS}
                value={nationIso3}
                onValueChange={setNationIso3}
                placeholder="Chọn quốc tịch..."
              />
            </FormField>

            <FormField label="Loại giá (Select chuẩn)">
              <Select
                options={PRICE_TYPE_OPTIONS}
                value={priceType}
                onValueChange={setPriceType}
                placeholder="Chọn loại giá..."
              />
            </FormField>

            <FormField
              label="Ngày đến (DatePicker dd/MM/yyyy)"
              hint={`ISO: ${arrivalDate ?? 'null'}`}
            >
              <DatePicker value={arrivalDate} onValueChange={setArrivalDate} />
            </FormField>

            <FormField
              label="Khoảng ngày lưu trú (DateRangePicker)"
              hint={`Từ ${dateRange.from ?? '—'} đến ${dateRange.to ?? '—'}`}
            >
              <DateRangePicker value={dateRange} onValueChange={setDateRange} />
            </FormField>

            <FormField
              label="Giờ check-in dự kiến (DateTimePicker)"
              hint={`ISO: ${checkInAt ?? 'null'}`}
            >
              <DateTimePicker value={checkInAt} onValueChange={setCheckInAt} />
            </FormField>

            <div className="space-y-2 md:col-span-2 lg:col-span-3">
              <div className="grid grid-cols-1 gap-4 border-t border-[var(--color-border-subtle)] pt-3 md:grid-cols-3">
                <div className="flex flex-col items-start gap-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    Checkbox & Switch
                  </p>
                  <Checkbox
                    checked={confirmCheck}
                    onCheckedChange={(val) => setConfirmCheck(val)}
                    label="Đã xác nhận đặt phòng (Confirm)"
                    description="Chuyển trạng thái từ Chờ xác nhận sang Confirmed."
                  />
                  <Checkbox
                    checked="indeterminate"
                    label="Chọn một phần phòng trong đoàn"
                  />
                  <Switch
                    checked={showGuestOnBoard}
                    onCheckedChange={setShowGuestOnBoard}
                    label="Hiện tên khách trên sơ đồ"
                  />
                  <Switch
                    size="sm"
                    checked={hidePriceOnInvoice}
                    onCheckedChange={setHidePriceOnInvoice}
                    label="In hóa đơn ẩn giá phòng"
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    RadioGroup (Tiền tệ thanh toán)
                  </p>
                  <RadioGroup
                    value={currencyRadio}
                    onValueChange={setCurrencyRadio}
                    aria-label="Chọn loại tiền tệ"
                  >
                    <RadioGroupItem
                      value="VND"
                      label="VNĐ — Đồng Việt Nam"
                      description="Làm tròn số nguyên đồng (VD: 1.090.000)"
                    />
                    <RadioGroupItem
                      value="USD"
                      label="USD — Đô la Mỹ"
                      description="Quy đổi theo tỷ giá niêm yết tại quầy"
                    />
                  </RadioGroup>
                </div>

                <FormField label="Ghi chú lễ tân (Textarea)">
                  <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    rows={3}
                    placeholder="Ghi chú yêu cầu đặc biệt của khách..."
                  />
                </FormField>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 5. Tabs, Dialog, Drawer, Popover, Toast, Skeleton, EmptyState */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>5. Tab, Hộp thoại (Dialog), Ngăn kéo (Drawer/Sheet), Popover & Toast</CardTitle>
              <CardDescription>
                Hỗ trợ điều hướng bàn phím đầy đủ, nhấn Esc để đóng hộp thoại/ngăn kéo.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Tabs defaultValue="overlays">
              <TabsList>
                <TabsTrigger value="overlays">Hộp thoại & Ngăn kéo</TabsTrigger>
                <TabsTrigger value="toasts">Thông báo (Toast)</TabsTrigger>
                <TabsTrigger value="states">Skeleton & EmptyState</TabsTrigger>
              </TabsList>

              <TabsContent value="overlays" className="flex flex-wrap items-center gap-3 pt-1">
                <Dialog>
                  <DialogTrigger asChild>
                    <Button variant="primary" leftIcon={<BedDouble className="h-4 w-4" />}>
                      Mở Dialog Check-in
                    </Button>
                  </DialogTrigger>
                  <DialogContent size="md">
                    <DialogHeader>
                      <DialogTitle>Xác nhận Check-in phòng 201 (TWJUI)</DialogTitle>
                      <DialogDescription>
                        Mã đặt phòng W032127 · Khách: Nguyễn Minh Tuấn · 2 đêm (13/12/2026 – 15/12/2026)
                      </DialogDescription>
                    </DialogHeader>
                    <DialogBody className="space-y-3">
                      <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-3 py-2 text-sm">
                        <span>Trạng thái buồng hiện tại:</span>
                        <HousekeepingBadge status="CLEAN" />
                      </div>
                      <FormField label="Ghi chú nhận phòng">
                        <Input defaultValue="Đã kiểm tra CCCD bản gốc" />
                      </FormField>
                    </DialogBody>
                    <DialogFooter>
                      <DialogClose asChild>
                        <Button variant="outline">Hủy bỏ</Button>
                      </DialogClose>
                      <DialogClose asChild>
                        <Button
                          variant="primary"
                          onClick={() =>
                            toast({
                              title: 'Check-in thành công phòng 201',
                              description: 'Trạng thái đã chuyển sang Đang ở (In house).',
                              variant: 'success',
                            })
                          }
                        >
                          Xác nhận Check-in
                        </Button>
                      </DialogClose>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Drawer>
                  <DrawerTrigger asChild>
                    <Button variant="outline">Mở Drawer chi tiết phòng 302</Button>
                  </DrawerTrigger>
                  <DrawerContent side="right" size="md">
                    <DrawerHeader>
                      <DrawerTitle>Phòng 302 — KINDB (B000042)</DrawerTitle>
                      <DrawerDescription>
                        Đoàn VIETRAVEL ĐÀ NẴNG · Khách đại diện: Trần Thị Thu Hà
                      </DrawerDescription>
                    </DrawerHeader>
                    <DrawerBody className="space-y-4">
                      <div className="flex items-center gap-2">
                        <StatusBadge status="IN_HOUSE" />
                        <HousekeepingBadge status="DIRTY" />
                      </div>
                      <Tabs defaultValue="stay">
                        <TabsList variant="pill">
                          <TabsTrigger variant="pill" value="stay">
                            Lưu trú
                          </TabsTrigger>
                          <TabsTrigger variant="pill" value="folio">
                            Công nợ
                          </TabsTrigger>
                        </TabsList>
                        <TabsContent value="stay" className="text-sm text-[var(--color-text-secondary)]">
                          Nhận phòng lúc 14:00 ngày 12/12/2026 · Dự kiến trả 12:00 ngày 15/12/2026 (3 đêm).
                        </TabsContent>
                        <TabsContent value="folio" className="font-[var(--font-mono)] text-sm">
                          Tổng tiền phòng: 3.270.000 ₫ · Đã cọc: 1.000.000 ₫ · Còn lại: 2.270.000 ₫
                        </TabsContent>
                      </Tabs>
                    </DrawerBody>
                    <DrawerFooter>
                      <DrawerClose asChild>
                        <Button variant="outline">Đóng</Button>
                      </DrawerClose>
                      <Button variant="primary">Mở màn hình thanh toán</Button>
                    </DrawerFooter>
                  </DrawerContent>
                </Drawer>

                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="secondary" leftIcon={<Info className="h-4 w-4" />}>
                      Xem nhanh tóm tắt ca trực
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-72 space-y-2 text-sm">
                    <p className="font-semibold text-[var(--color-text)]">Ca sáng 13/12/2026</p>
                    <div className="flex justify-between text-xs text-[var(--color-text-secondary)]">
                      <span>Phòng dự kiến đến:</span>
                      <span className="font-[var(--font-mono)] font-semibold">4 phòng</span>
                    </div>
                    <div className="flex justify-between text-xs text-[var(--color-text-secondary)]">
                      <span>Phòng dự kiến đi:</span>
                      <span className="font-[var(--font-mono)] font-semibold">6 phòng</span>
                    </div>
                  </PopoverContent>
                </Popover>
              </TabsContent>

              <TabsContent value="toasts" className="flex flex-wrap gap-2 pt-1">
                <Button
                  variant="outline"
                  onClick={() =>
                    toast({
                      title: 'Đã lưu thay đổi giá hạng phòng',
                      description: 'TWJUI: 1.090.000 ₫ (áp dụng cho đặt phòng mới).',
                      variant: 'success',
                    })
                  }
                >
                  Toast Thành công
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    toast({
                      title: 'Cảnh báo phòng bẩn',
                      description: 'Phòng 302 đang ở trạng thái Bẩn, vẫn cho phép check-in?',
                      variant: 'warning',
                    })
                  }
                >
                  Toast Cảnh báo
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    toast({
                      title: 'Lỗi trùng lịch phòng',
                      description: 'Phòng 201 đã có đặt phòng khác trong khoảng 13/12 – 15/12.',
                      variant: 'danger',
                    })
                  }
                >
                  Toast Lỗi
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    toast({
                      title: 'Đã xuất file khai báo lưu trú',
                      description: 'Gồm 14 khách đang lưu trú ngày 13/12/2026.',
                      variant: 'info',
                    })
                  }
                >
                  Toast Thông tin
                </Button>
              </TabsContent>

              <TabsContent value="states" className="grid grid-cols-1 gap-4 pt-1 md:grid-cols-2">
                <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--color-border)] p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    Skeleton Loading
                  </p>
                  <div className="flex items-center gap-3">
                    <Skeleton variant="circle" className="h-10 w-10 shrink-0" />
                    <div className="flex-1 space-y-2">
                      <Skeleton variant="text" className="w-2/3" />
                      <Skeleton variant="text" className="w-1/2" />
                    </div>
                  </div>
                  <Skeleton className="h-16 w-full" />
                </div>

                <EmptyState
                  icon={<Sparkles className="h-5 w-5" />}
                  title="Chưa có đặt phòng nào phù hợp"
                  description="Thử xóa bộ lọc ngày đến hoặc chọn tất cả các hạng phòng để tìm lại."
                  action={
                    <Button size="sm" variant="outline">
                      Xóa trắng bộ lọc
                    </Button>
                  }
                />
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>

        {/* 6. DataTable */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>6. Bảng dữ liệu nghiệp vụ (DataTable)</CardTitle>
              <CardDescription>
                Sắp xếp cột, tiêu đề cố định (stickyHeader), chọn nhiều dòng, chế độ dày đặc (dense), phân trang.
              </CardDescription>
            </div>
            <CardAction>
              <div className="flex flex-wrap items-center gap-3">
                <Switch
                  size="sm"
                  checked={tableDense}
                  onCheckedChange={setTableDense}
                  label="Chế độ dày (Dense)"
                />
                <Switch
                  size="sm"
                  checked={tableLoading}
                  onCheckedChange={setTableLoading}
                  label="Đang tải"
                />
                <Switch
                  size="sm"
                  checked={tableEmpty}
                  onCheckedChange={setTableEmpty}
                  label="Dữ liệu rỗng"
                />
              </div>
            </CardAction>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
              <span>Đã chọn: {selectedRows.length} đặt phòng</span>
              <span>Bấm tiêu đề cột để sắp xếp (Mã RSV, Phòng, Tên khách, Ngày đến, Đêm, Tiền phòng).</span>
            </div>
            <DataTable
              caption="Danh sách đặt phòng mẫu"
              columns={columns}
              data={tableEmpty ? [] : SAMPLE_BOOKINGS}
              stickyHeader
              maxHeight={390}
              dense={tableDense}
              loading={tableLoading}
              selectable
              selectedRowIds={selectedRows}
              onSelectedRowIdsChange={setSelectedRows}
              defaultSort={{ columnId: 'code', direction: 'asc' }}
              pagination={{
                page: tablePage,
                pageSize: 7,
                total: tableEmpty ? 0 : 44,
                onPageChange: setTablePage,
              }}
              emptyAction={
                <Button size="sm" variant="outline" onClick={() => setTableEmpty(false)}>
                  Khôi phục dữ liệu mẫu
                </Button>
              }
            />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
