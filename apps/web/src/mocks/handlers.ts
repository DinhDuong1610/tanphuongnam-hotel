import {
  ApiError,
  AssignRoomRequest,
  AvailabilityQuery,
  AvailabilityResponse,
  BoardQuery,
  BoardResponse,
  BulkHkStatusRequest,
  CancelRequest,
  CatalogResponse,
  ChangePasswordRequest,
  CleanFloorResponse,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateDeposit,
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  CreateInvoice,
  CreatePaymentTransfer,
  CreatePaymentVoucher,
  DebtQuery,
  DebtResponse,
  Deposit,
  DepositSearchQuery,
  DepositSearchResponse,
  FinanceCancel,
  Folio,
  FolioQuery,
  GuestSearchResponse,
  HousekeepingBoardQuery,
  HousekeepingBoardResponse,
  Invoice,
  InvoicePrintQuery,
  InvoiceSearchQuery,
  InvoiceSearchResponse,
  IsoDate,
  LoginRequest,
  MoveRoomRequest,
  OneHotelSyncBatchRequest,
  OneHotelSyncBatchResponse,
  OneHotelSyncFinishRequest,
  OneHotelSyncRun,
  OneHotelSyncRunStartRequest,
  OneHotelSyncStatus,
  PaymentTransfer,
  PaymentVoucher,
  PaymentVoucherSearchQuery,
  PaymentVoucherSearchResponse,
  PortalDeclarationPage,
  PortalDeclarationQuery,
  PortalSyncBatchRequest,
  PortalSyncBatchResponse,
  PortalSyncFinishRequest,
  PortalSyncRun,
  PortalSyncRunStartRequest,
  PortalSyncStatus,
  PriceQuoteResponse,
  RefundDeposit,
  reportDefinitions,
  type ReportName,
  type ReportQuery,
  Reservation,
  ReservationRoom,
  ReservationSearchQuery,
  ReservationSearchResponse,
  Room,
  RoomClass,
  SessionResponse,
  SetHkStatusRequest,
  StayBulkResponse,
  StayListQuery,
  StayListResponse,
  StayRoomUpdate,
  StaySelection,
  UpdatePaymentVoucher,
  UpdateReservationRequest,
  UpdateRoomClassPriceRequest,
  UpdateRoomVisibilityRequest,
  Uuid,
  Vnd,
} from '@tpn/contracts';
import { HttpResponse, http } from 'msw';
import { z } from 'zod';
import { isApiClientError } from '@/lib/api/client';
import { buildMockBoardResponse } from './data/board';
import {
  renderMockDepositPrintHtml,
  renderMockInvoicePrintHtml,
  renderMockRegistrationCardHtml,
  renderMockVoucherPrintHtml,
} from './print-html';
import { buildMockReport, buildMockReportBinary } from './reports';
import {
  MockHttpError,
  addMockCompany,
  addMockContact,
  assignMockRoom,
  autoAssignMockReservation,
  bulkStayMock,
  calculateMockQuote,
  cancelMockDeposit,
  cancelMockInvoice,
  cancelMockPaymentTransfer,
  cancelMockReservation,
  cleanMockFloor,
  completeMockPasswordChange,
  computeMockAvailability,
  computeMockDebts,
  computeMockFolio,
  confirmMockReservation,
  createMockDeposit,
  createMockGroupReservation,
  createMockIndividualReservation,
  createMockInvoice,
  createMockPaymentTransfer,
  createMockPaymentVoucher,
  finishMockOneHotelSyncRun,
  finishMockPortalSyncRun,
  getActiveMockUser,
  getCompanyNameMap,
  getHiddenRoomIds,
  getMockCatalogSnapshot,
  getMockDeposit,
  getMockHousekeepingBoard,
  getMockInvoice,
  getMockOneHotelSyncStatus,
  getMockPaymentVoucher,
  getMockPortalSyncStatus,
  getMockReservation,
  getMockReservationRoomPair,
  getMockRoomClasses,
  getMockUserRecord,
  getMutatedMockReservations,
  getRoomHkOverrides,
  ingestMockOneHotelSyncBatch,
  ingestMockPortalSyncBatch,
  listMockPortalDeclarations,
  listMockStays,
  moveMockRoom,
  recordFailedLogin,
  refundMockDeposit,
  removeMockPaymentVoucher,
  roomActionMock,
  searchMockDeposits,
  searchMockGuests,
  searchMockInvoices,
  searchMockPaymentVouchers,
  searchMockReservations,
  setActiveMockUser,
  setMockRoomsHkStatus,
  startMockOneHotelSyncRun,
  startMockPortalSyncRun,
  stayMockRoom,
  toCurrentUser,
  updateMockPaymentVoucher,
  updateMockReservationHeader,
  updateMockReservationRoom,
  updateMockRoomClassPrice,
  updateMockRoomVisibility,
} from './state';

function errorJson(status: number, body: ApiError) {
  return HttpResponse.json(ApiError.parse(body), { status });
}

function handleMockException(err: unknown) {
  if (err instanceof MockHttpError) {
    return errorJson(err.status, {
      code: err.code,
      message: err.message,
      details: err.details,
    });
  }
  if (isApiClientError(err)) {
    return errorJson(err.status, {
      code: err.code,
      message: err.message,
      details: err.details,
    });
  }
  return errorJson(500, {
    code: 'INTERNAL_ERROR',
    message: err instanceof Error ? err.message : 'Lỗi máy chủ mô phỏng.',
  });
}

function requireMockSession(message: string) {
  const active = getActiveMockUser();
  if (!active) {
    return {
      user: null,
      errorResponse: errorJson(401, {
        code: 'UNAUTHENTICATED',
        message,
      }),
    };
  }
  return { user: active, errorResponse: null };
}

async function parseJsonBody(request: Request) {
  try {
    return { ok: true as const, data: (await request.json()) as unknown };
  } catch {
    return {
      ok: false as const,
      errorResponse: errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu gửi lên không hợp lệ.',
      }),
    };
  }
}

const MockQuoteQuery = z
  .object({
    roomClassId: Uuid,
    from: IsoDate,
    to: IsoDate,
    priceTypeId: Uuid.optional(),
    priceVnd: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(Vnd.min(0))
      .optional(),
  })
  .refine((value) => value.to >= value.from, {
    path: ['to'],
    message: 'Ngày đi không được trước ngày đến.',
  });

export const handlers = [
  http.get(/\/api\/v1\/auth\/me(?:\?.*)?$/, () => {
    const user = getActiveMockUser();
    if (!user) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.',
      });
    }

    return HttpResponse.json(SessionResponse.parse({ user: toCurrentUser(user) }), {
      status: 200,
    });
  }),

  http.post(/\/api\/v1\/auth\/login$/, async ({ request }) => {
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = LoginRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.',
        details: parsed.error.flatten(),
      });
    }

    const record = getMockUserRecord(parsed.data.username);
    if (record?.rateLimited) {
      return errorJson(429, {
        code: 'RATE_LIMITED',
        message: 'Quá nhiều lần thử đăng nhập. Vui lòng thử lại sau ít phút.',
      });
    }

    if (record?.locked) {
      return errorJson(423, {
        code: 'ACCOUNT_LOCKED',
        message: 'Tài khoản tạm thời bị khóa do nhập sai mật khẩu nhiều lần.',
      });
    }

    if (!record || record.password !== parsed.data.password) {
      if (record) {
        recordFailedLogin(record);
        if (record.locked) {
          return errorJson(423, {
            code: 'ACCOUNT_LOCKED',
            message: 'Tài khoản tạm thời bị khóa do nhập sai mật khẩu nhiều lần.',
          });
        }
      }
      return errorJson(401, {
        code: 'INVALID_CREDENTIALS',
        message: 'Tên đăng nhập hoặc mật khẩu không đúng.',
      });
    }

    record.failedAttempts = 0;
    setActiveMockUser(record.username);

    return HttpResponse.json(SessionResponse.parse({ user: toCurrentUser(record) }), {
      status: 200,
    });
  }),

  http.post(/\/api\/v1\/auth\/logout$/, () => {
    setActiveMockUser(null);
    return new HttpResponse(null, { status: 204 });
  }),

  http.post(/\/api\/v1\/auth\/change-password$/, async ({ request }) => {
    const auth = requireMockSession('Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.');
    if (!auth.user) return auth.errorResponse;

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = ChangePasswordRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Mật khẩu mới phải có ít nhất 8 ký tự.',
        details: parsed.error.flatten(),
      });
    }

    if (parsed.data.currentPassword !== auth.user.password) {
      return errorJson(401, {
        code: 'INVALID_CREDENTIALS',
        message: 'Mật khẩu hiện tại không đúng.',
      });
    }

    completeMockPasswordChange(auth.user, parsed.data.newPassword);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(/\/api\/v1\/catalog(?:\?.*)?$/, () => {
    const auth = requireMockSession('Vui lòng đăng nhập để tải danh mục.');
    if (!auth.user) return auth.errorResponse;

    return HttpResponse.json(CatalogResponse.parse(getMockCatalogSnapshot()), { status: 200 });
  }),

  http.get(/\/api\/v1\/room-classes(?:\?.*)?$/, () => {
    const auth = requireMockSession('Vui lòng đăng nhập để tải bảng giá hạng phòng.');
    if (!auth.user) return auth.errorResponse;

    return HttpResponse.json(z.array(RoomClass).parse(getMockRoomClasses()), { status: 200 });
  }),

  http.patch(/\/api\/v1\/room-classes\/([^/]+)$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để sửa giá hạng phòng.');
    if (!auth.user) return auth.errorResponse;

    const rawId = typeof params['0'] === 'string' ? params['0'] : '';
    const parsedId = Uuid.safeParse(rawId);
    if (!parsedId.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã hạng phòng không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = UpdateRoomClassPriceRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Giá phòng không hợp lệ. Vui lòng kiểm tra lại.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const updated = updateMockRoomClassPrice(parsedId.data, parsed.data, auth.user.fullName);
      return HttpResponse.json(RoomClass.parse(updated), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.patch(/\/api\/v1\/rooms\/([^/]+)\/visibility$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để cập nhật hiển thị phòng.');
    if (!auth.user) return auth.errorResponse;

    const rawId = typeof params['0'] === 'string' ? params['0'] : '';
    const parsedId = Uuid.safeParse(rawId);
    if (!parsedId.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = UpdateRoomVisibilityRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Trạng thái hiển thị phòng không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const updated = updateMockRoomVisibility(parsedId.data, parsed.data);
      return HttpResponse.json(Room.parse(updated), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/companies$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để thêm công ty.');
    if (!auth.user) return auth.errorResponse;

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = CreateCompanyRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng kiểm tra thông tin công ty.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const created = addMockCompany(parsed.data);
      return HttpResponse.json(Company.parse(created), { status: 201 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/companies\/([^/]+)\/contacts$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để thêm người liên hệ.');
    if (!auth.user) return auth.errorResponse;

    const rawId = typeof params['0'] === 'string' ? params['0'] : '';
    const parsedId = Uuid.safeParse(rawId);
    if (!parsedId.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Mã công ty không hợp lệ.',
      });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = CreateContactRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng kiểm tra thông tin người liên hệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const created = addMockContact(parsedId.data, parsed.data);
      return HttpResponse.json(Contact.parse(created), { status: 201 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/frontdesk\/board(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tải sơ đồ tiền sảnh.');
    if (!auth.user) return auth.errorResponse;

    const url = new URL(request.url);
    const parsedQuery = BoardQuery.safeParse({
      from: url.searchParams.get('from'),
      days: url.searchParams.get('days'),
    });
    if (!parsedQuery.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số truy vấn sơ đồ tiền sảnh không hợp lệ.',
        details: parsedQuery.error.flatten(),
      });
    }

    const response = buildMockBoardResponse(parsedQuery.data.from, parsedQuery.data.days, {
      extraReservations: getMutatedMockReservations(),
      companyNameById: getCompanyNameMap(),
      roomHkOverrides: getRoomHkOverrides(),
      hiddenRoomIds: getHiddenRoomIds(),
    });
    return HttpResponse.json(BoardResponse.parse(response), { status: 200 });
  }),

  http.get(/\/api\/v1\/availability(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để kiểm tra phòng trống.');
    if (!auth.user) return auth.errorResponse;

    const url = new URL(request.url);
    const parsed = AvailabilityQuery.safeParse({
      from: url.searchParams.get('from'),
      to: url.searchParams.get('to'),
      roomClassId: url.searchParams.get('roomClassId') ?? undefined,
    });
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số kiểm tra phòng trống không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const availability = computeMockAvailability(
        parsed.data.from,
        parsed.data.to,
        parsed.data.roomClassId,
      );
      return HttpResponse.json(AvailabilityResponse.parse(availability), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/pricing\/quote(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tính giá phòng.');
    if (!auth.user) return auth.errorResponse;

    const url = new URL(request.url);
    const parsed = MockQuoteQuery.safeParse({
      roomClassId: url.searchParams.get('roomClassId'),
      from: url.searchParams.get('from'),
      to: url.searchParams.get('to'),
      priceTypeId: url.searchParams.get('priceTypeId') ?? undefined,
      priceVnd: url.searchParams.get('priceVnd') ?? undefined,
    });
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số báo giá phòng không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const quote = calculateMockQuote(parsed.data);
      return HttpResponse.json(PriceQuoteResponse.parse(quote), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/guests(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tìm kiếm hồ sơ khách.');
    if (!auth.user) return auth.errorResponse;

    const url = new URL(request.url);
    const q = url.searchParams.get('q') ?? '';
    const items = searchMockGuests(q);
    return HttpResponse.json(GuestSearchResponse.parse({ items }), { status: 200 });
  }),

  http.get(/\/api\/v1\/reservations(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tìm kiếm đặt phòng.');
    if (!auth.user) return auth.errorResponse;

    const url = new URL(request.url);
    const stateValues = url.searchParams.getAll('state').filter(Boolean);
    const rawQuery: Record<string, unknown> = {
      arrivalFrom: url.searchParams.get('arrivalFrom') ?? undefined,
      arrivalTo: url.searchParams.get('arrivalTo') ?? undefined,
      departureFrom: url.searchParams.get('departureFrom') ?? undefined,
      departureTo: url.searchParams.get('departureTo') ?? undefined,
      createdFrom: url.searchParams.get('createdFrom') ?? undefined,
      createdTo: url.searchParams.get('createdTo') ?? undefined,
      code: url.searchParams.get('code') ?? undefined,
      groupCode: url.searchParams.get('groupCode') ?? undefined,
      groupName: url.searchParams.get('groupName') ?? undefined,
      guestName: url.searchParams.get('guestName') ?? undefined,
      bookerName: url.searchParams.get('bookerName') ?? undefined,
      state: stateValues.length > 0 ? stateValues : undefined,
      page: url.searchParams.get('page') ?? undefined,
      pageSize: url.searchParams.get('pageSize') ?? undefined,
    };

    const parsed = ReservationSearchQuery.safeParse(rawQuery);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Bộ lọc tìm kiếm đặt phòng không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const result = searchMockReservations(parsed.data);
      return HttpResponse.json(ReservationSearchResponse.parse(result), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservations\/individual$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tạo đặt phòng.');
    if (!auth.user) return auth.errorResponse;

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = CreateIndividualReservationRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đặt phòng chưa hợp lệ. Vui lòng kiểm tra lại các trường bắt buộc.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const created = createMockIndividualReservation(parsed.data, auth.user.fullName);
      return HttpResponse.json(Reservation.parse(created), { status: 201 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservations\/group$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tạo đặt phòng đoàn.');
    if (!auth.user) return auth.errorResponse;

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = CreateGroupReservationRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đặt phòng đoàn chưa hợp lệ. Vui lòng kiểm tra lại.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const created = createMockGroupReservation(parsed.data, auth.user.fullName);
      return HttpResponse.json(Reservation.parse(created), { status: 201 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/reservations\/([^/]+)$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem chi tiết đặt phòng.');
    if (!auth.user) return auth.errorResponse;

    const rawId = typeof params['0'] === 'string' ? params['0'] : '';
    const parsedId = Uuid.safeParse(rawId);
    if (!parsedId.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã đặt phòng không hợp lệ.' });
    }

    try {
      const reservation = getMockReservation(parsedId.data);
      return HttpResponse.json(Reservation.parse(reservation), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.patch(/\/api\/v1\/reservations\/([^/]+)$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để cập nhật đặt phòng.');
    if (!auth.user) return auth.errorResponse;

    const rawId = typeof params['0'] === 'string' ? params['0'] : '';
    const parsedId = Uuid.safeParse(rawId);
    if (!parsedId.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã đặt phòng không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = UpdateReservationRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Thông tin cập nhật đặt phòng không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    // Preserve only explicitly supplied keys (same behavior as BE ZodPatchValidationPipe)
    const supplied = rawBody.data as Record<string, unknown>;
    const filteredPatch: Record<string, unknown> = {};
    for (const key of Object.keys(supplied)) {
      if (key in parsed.data) {
        filteredPatch[key] = (parsed.data as Record<string, unknown>)[key];
      }
    }

    try {
      const updated = updateMockReservationHeader(parsedId.data, filteredPatch);
      return HttpResponse.json(Reservation.parse(updated), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservations\/([^/]+)\/rooms\/([^/]+)\/assign$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để gán phòng.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    const ridParsed = Uuid.safeParse(typeof params['1'] === 'string' ? params['1'] : '');
    if (!idParsed.success || !ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã đặt phòng hoặc phòng không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = AssignRoomRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng chọn phòng hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const updated = assignMockRoom(idParsed.data, ridParsed.data, parsed.data.roomId);
      return HttpResponse.json(Reservation.parse(updated), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservations\/([^/]+)\/auto-assign$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tự gán phòng.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã đặt phòng không hợp lệ.' });
    }

    try {
      const updated = autoAssignMockReservation(idParsed.data);
      return HttpResponse.json(Reservation.parse(updated), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservations\/([^/]+)\/confirm$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xác nhận đặt phòng.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã đặt phòng không hợp lệ.' });
    }

    try {
      const updated = confirmMockReservation(idParsed.data);
      return HttpResponse.json(Reservation.parse(updated), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservations\/([^/]+)\/cancel$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để hủy đặt phòng.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã đặt phòng không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (rawBody.ok) {
      const parsed = CancelRequest.safeParse(rawBody.data);
      if (!parsed.success) {
        return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Lý do hủy không hợp lệ.' });
      }
    }

    try {
      const updated = cancelMockReservation(idParsed.data);
      return HttpResponse.json(Reservation.parse(updated), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.patch(/\/api\/v1\/reservation-rooms\/([^/]+)$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để cập nhật phòng.');
    if (!auth.user) return auth.errorResponse;

    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const supplied = rawBody.data as Record<string, unknown>;
    const parsed = StayRoomUpdate.safeParse(supplied);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu cập nhật phòng không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    const filteredPatch: Record<string, unknown> = {};
    for (const key of Object.keys(supplied)) {
      if (key in parsed.data) {
        filteredPatch[key] = (parsed.data as Record<string, unknown>)[key];
      }
    }

    try {
      const updated = updateMockReservationRoom(ridParsed.data, filteredPatch);
      return HttpResponse.json(ReservationRoom.parse(updated), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/cancel$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để hủy phòng.');
    if (!auth.user) return auth.errorResponse;

    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }

    try {
      return HttpResponse.json(ReservationRoom.parse(roomActionMock(ridParsed.data, 'cancel')), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/no-show$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập.');
    if (!auth.user) return auth.errorResponse;
    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }
    try {
      return HttpResponse.json(ReservationRoom.parse(roomActionMock(ridParsed.data, 'no-show')), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/revert-no-show$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập.');
    if (!auth.user) return auth.errorResponse;
    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        ReservationRoom.parse(roomActionMock(ridParsed.data, 'revert-no-show')),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/check-in$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để check-in.');
    if (!auth.user) return auth.errorResponse;
    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }
    try {
      return HttpResponse.json(ReservationRoom.parse(stayMockRoom(ridParsed.data, 'check-in')), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/check-out$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để check-out.');
    if (!auth.user) return auth.errorResponse;
    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }
    try {
      return HttpResponse.json(ReservationRoom.parse(stayMockRoom(ridParsed.data, 'check-out')), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/(?:restore-check-in|revert-check-out)$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập.');
    if (!auth.user) return auth.errorResponse;
    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        ReservationRoom.parse(stayMockRoom(ridParsed.data, 'restore-check-in')),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/revert-check-in$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập.');
    if (!auth.user) return auth.errorResponse;
    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        ReservationRoom.parse(stayMockRoom(ridParsed.data, 'revert-check-in')),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/stays(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem danh sách lưu trú.');
    if (!auth.user) return auth.errorResponse;

    const url = new URL(request.url);
    const parsed = StayListQuery.safeParse({
      mode: url.searchParams.get('mode') ?? undefined,
      date: url.searchParams.get('date') ?? undefined,
      q: url.searchParams.get('q') ?? undefined,
      roomId: url.searchParams.get('roomId') ?? undefined,
      reservationId: url.searchParams.get('reservationId') ?? undefined,
    });
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số truy vấn danh sách lưu trú không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(StayListResponse.parse(listMockStays(parsed.data)), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/check-ins$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để check-in.');
    if (!auth.user) return auth.errorResponse;
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = StaySelection.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Danh sách phòng check-in không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        StayBulkResponse.parse(bulkStayMock(parsed.data, 'check-in')),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/check-outs$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để check-out.');
    if (!auth.user) return auth.errorResponse;
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = StaySelection.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Danh sách phòng check-out không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        StayBulkResponse.parse(bulkStayMock(parsed.data, 'check-out')),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/restore-check-ins$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập.');
    if (!auth.user) return auth.errorResponse;
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = StaySelection.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Danh sách phòng khôi phục không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        StayBulkResponse.parse(bulkStayMock(parsed.data, 'restore-check-in')),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/reservation-rooms\/([^/]+)\/move$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để chuyển phòng.');
    if (!auth.user) return auth.errorResponse;
    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = MoveRoomRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng chọn phòng đích và nhập lý do chuyển phòng.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(ReservationRoom.parse(moveMockRoom(ridParsed.data, parsed.data)), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  /* ---------- Finance endpoints (BE-07 parity) ---------- */
  http.get(/\/api\/v1\/reservation-rooms\/([^/]+)\/registration-card(?:\?.*)?$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để in phiếu đăng ký.');
    if (!auth.user) return auth.errorResponse;
    const ridParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!ridParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng đặt không hợp lệ.' });
    }
    try {
      const { reservation, room } = getMockReservationRoomPair(ridParsed.data);
      const html = renderMockRegistrationCardHtml(reservation, room);
      return new HttpResponse(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/reservations\/([^/]+)\/folio(?:\?.*)?$/, ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tải folio.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã đặt phòng không hợp lệ.' });
    }
    const url = new URL(request.url);
    const ridParam = url.searchParams.get('reservationRoomId') ?? undefined;
    const queryParsed = FolioQuery.safeParse(ridParam ? { reservationRoomId: ridParam } : {});
    if (!queryParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Tham số folio không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        Folio.parse(computeMockFolio(idParsed.data, queryParsed.data.reservationRoomId)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/deposits(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem danh sách đặt cọc.');
    if (!auth.user) return auth.errorResponse;
    const url = new URL(request.url);
    const rawQuery: Record<string, unknown> = {};
    for (const [k, v] of url.searchParams.entries()) {
      rawQuery[k] = v;
    }
    const parsed = DepositSearchQuery.safeParse(rawQuery);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Bộ lọc đặt cọc không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(DepositSearchResponse.parse(searchMockDeposits(parsed.data)), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/deposits$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để thu đặt cọc.');
    if (!auth.user) return auth.errorResponse;
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = CreateDeposit.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu phiếu đặt cọc không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(Deposit.parse(createMockDeposit(parsed.data)), { status: 201 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/deposits\/([^/]+)\/refund$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để hoàn trả đặt cọc.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiếu cọc không hợp lệ.' });
    }
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = RefundDeposit.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Số tiền hoàn trả cọc không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(Deposit.parse(refundMockDeposit(idParsed.data, parsed.data)), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/deposits\/([^/]+)\/cancel$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để hủy phiếu cọc.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiếu cọc không hợp lệ.' });
    }
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = FinanceCancel.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng nhập lý do hủy phiếu cọc.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(
        Deposit.parse(cancelMockDeposit(idParsed.data, parsed.data.reason)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/deposits\/([^/]+)\/print(?:\?.*)?$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để in phiếu cọc.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiếu cọc không hợp lệ.' });
    }
    try {
      const deposit = getMockDeposit(idParsed.data);
      let reservation: Reservation | undefined;
      try {
        reservation = getMockReservation(deposit.reservationId);
      } catch {
        reservation = undefined;
      }
      const html = renderMockDepositPrintHtml(deposit, reservation);
      return new HttpResponse(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/invoices(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem danh sách hóa đơn.');
    if (!auth.user) return auth.errorResponse;
    const url = new URL(request.url);
    const rawQuery: Record<string, unknown> = {};
    for (const [k, v] of url.searchParams.entries()) {
      rawQuery[k] = v;
    }
    const parsed = InvoiceSearchQuery.safeParse(rawQuery);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Bộ lọc hóa đơn không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(InvoiceSearchResponse.parse(searchMockInvoices(parsed.data)), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/invoices$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để lập hóa đơn.');
    if (!auth.user) return auth.errorResponse;
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = CreateInvoice.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu lập hóa đơn không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(Invoice.parse(createMockInvoice(parsed.data)), { status: 201 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/invoices\/([^/]+)\/cancel$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để hủy hóa đơn.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã hóa đơn không hợp lệ.' });
    }
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = FinanceCancel.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng nhập lý do hủy hóa đơn.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(
        Invoice.parse(cancelMockInvoice(idParsed.data, parsed.data.reason)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/invoices\/([^/]+)$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem hóa đơn.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã hóa đơn không hợp lệ.' });
    }
    try {
      return HttpResponse.json(Invoice.parse(getMockInvoice(idParsed.data)), { status: 200 });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/invoices\/([^/]+)\/print(?:\?.*)?$/, ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để in hóa đơn.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã hóa đơn không hợp lệ.' });
    }
    const url = new URL(request.url);
    const rawQuery: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      rawQuery[k] = v;
    }
    const queryParsed = InvoicePrintQuery.safeParse(rawQuery);
    if (!queryParsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số in hóa đơn không hợp lệ.',
        details: queryParsed.error.flatten(),
      });
    }
    const {
      hidePrice = false,
      groupByPrice = false,
      currency = 'VND',
      combined = false,
    } = queryParsed.data;
    try {
      const inv = getMockInvoice(idParsed.data);
      let reservation: Reservation | undefined;
      try {
        reservation = getMockReservation(inv.reservationId);
      } catch {
        reservation = undefined;
      }
      const html = renderMockInvoicePrintHtml(inv, reservation, {
        hidePrice,
        groupByPrice,
        currency,
        combined,
      });
      return new HttpResponse(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/payment-transfers$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để chuyển thanh toán.');
    if (!auth.user) return auth.errorResponse;
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = CreatePaymentTransfer.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu chuyển thanh toán không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(PaymentTransfer.parse(createMockPaymentTransfer(parsed.data)), {
        status: 201,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/payment-transfers\/([^/]+)\/cancel$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để hủy chuyển thanh toán.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã chuyển thanh toán không hợp lệ.' });
    }
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = FinanceCancel.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng nhập lý do hủy chuyển.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(
        PaymentTransfer.parse(cancelMockPaymentTransfer(idParsed.data, parsed.data.reason)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/payment-vouchers(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem danh sách phiếu chi.');
    if (!auth.user) return auth.errorResponse;
    const url = new URL(request.url);
    const rawQuery: Record<string, unknown> = {};
    for (const [k, v] of url.searchParams.entries()) {
      rawQuery[k] = v;
    }
    const parsed = PaymentVoucherSearchQuery.safeParse(rawQuery);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Bộ lọc phiếu chi không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(
        PaymentVoucherSearchResponse.parse(searchMockPaymentVouchers(parsed.data)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/payment-vouchers$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để tạo phiếu chi.');
    if (!auth.user) return auth.errorResponse;
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = CreatePaymentVoucher.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu phiếu chi không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(PaymentVoucher.parse(createMockPaymentVoucher(parsed.data)), {
        status: 201,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/payment-vouchers\/([^/]+)$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiếu chi không hợp lệ.' });
    }
    try {
      return HttpResponse.json(PaymentVoucher.parse(getMockPaymentVoucher(idParsed.data)), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/payment-vouchers\/([^/]+)\/print(?:\?.*)?$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để in phiếu chi.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiếu chi không hợp lệ.' });
    }
    try {
      const voucher = getMockPaymentVoucher(idParsed.data);
      const html = renderMockVoucherPrintHtml(voucher);
      return new HttpResponse(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.patch(/\/api\/v1\/payment-vouchers\/([^/]+)$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để sửa phiếu chi.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiếu chi không hợp lệ.' });
    }
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = UpdatePaymentVoucher.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu cập nhật phiếu chi không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(
        PaymentVoucher.parse(updateMockPaymentVoucher(idParsed.data, parsed.data)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.delete(/\/api\/v1\/payment-vouchers\/([^/]+)$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xóa phiếu chi.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiếu chi không hợp lệ.' });
    }
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = FinanceCancel.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng nhập lý do xóa phiếu chi.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(
        PaymentVoucher.parse(removeMockPaymentVoucher(idParsed.data, parsed.data.reason, false)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/payment-vouchers\/([^/]+)\/cancel$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để hủy phiếu chi.');
    if (!auth.user) return auth.errorResponse;
    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiếu chi không hợp lệ.' });
    }
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = FinanceCancel.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Vui lòng nhập lý do hủy phiếu chi.',
        details: parsed.error.flatten(),
      });
    }
    try {
      return HttpResponse.json(
        PaymentVoucher.parse(removeMockPaymentVoucher(idParsed.data, parsed.data.reason, true)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/debts(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem công nợ.');
    if (!auth.user) return auth.errorResponse;
    const url = new URL(request.url);
    const companyId = url.searchParams.get('companyId') ?? undefined;
    const parsed = DebtQuery.safeParse(companyId ? { companyId } : {});
    if (!parsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã công ty không hợp lệ.' });
    }
    try {
      return HttpResponse.json(DebtResponse.parse(computeMockDebts(parsed.data.companyId)), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  /* ---------- Housekeeping endpoints (BE-08 parity) ---------- */
  http.get(/\/api\/v1\/housekeeping\/board(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem bảng buồng phòng.');
    if (!auth.user) return auth.errorResponse;

    const url = new URL(request.url);
    const rawQuery: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      rawQuery[k] = v;
    }
    const parsed = HousekeepingBoardQuery.safeParse(rawQuery);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số lọc bảng buồng phòng không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(
        HousekeepingBoardResponse.parse(getMockHousekeepingBoard(parsed.data)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/rooms\/hk-status$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để cập nhật trạng thái buồng.');
    if (!auth.user) return auth.errorResponse;

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = BulkHkStatusRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Danh sách phòng hoặc trạng thái buồng không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const result = setMockRoomsHkStatus(parsed.data.roomIds, { status: parsed.data.status });
      return HttpResponse.json(CleanFloorResponse.omit({ floor: true }).parse(result), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/rooms\/([^/]+)\/hk-status$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để cập nhật trạng thái buồng.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phòng không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = SetHkStatusRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Trạng thái buồng hoặc ghi chú không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const result = setMockRoomsHkStatus([idParsed.data], parsed.data);
      return HttpResponse.json(CleanFloorResponse.omit({ floor: true }).parse(result), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/floors\/([^/]+)\/clean$/, ({ params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để làm sạch tầng.');
    if (!auth.user) return auth.errorResponse;

    const rawFloor = typeof params['0'] === 'string' ? params['0'] : '';
    const floorParsed = z.coerce.number().int().min(0).max(999).safeParse(rawFloor);
    if (!floorParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Số tầng không hợp lệ.' });
    }

    try {
      return HttpResponse.json(CleanFloorResponse.parse(cleanMockFloor(floorParsed.data)), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  /* ---------- Reports endpoints (BE-09 parity) ---------- */
  http.get(/\/api\/v1\/reports\/([^/?]+)(?:\?.*)?$/, ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem báo cáo.');
    if (!auth.user) return auth.errorResponse;

    const rawName = typeof params['0'] === 'string' ? params['0'] : '';
    if (!Object.prototype.hasOwnProperty.call(reportDefinitions, rawName)) {
      return errorJson(404, { code: 'NOT_FOUND', message: 'Không tìm thấy loại báo cáo.' });
    }
    const name = rawName as ReportName;
    const url = new URL(request.url);
    const rawQuery: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      rawQuery[k] = v;
    }

    const parsed = reportDefinitions[name].query.safeParse(rawQuery);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số lọc báo cáo không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const query = parsed.data as ReportQuery;
      const report = buildMockReport(name, query);
      if (query.format === 'xlsx' || query.format === 'pdf') {
        const file = buildMockReportBinary(name, report, query.format);
        return new HttpResponse(file.body, {
          status: 200,
          headers: {
            'Content-Type': file.contentType,
            'Content-Disposition': `attachment; filename="${file.filename}"`,
            'Cache-Control': 'no-store',
          },
        });
      }
      return HttpResponse.json(report, {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
        },
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  /* ---------- Portal Sync endpoints (BE-16 parity) ---------- */
  http.get(/\/api\/v1\/portal-sync\/status(?:\?.*)?$/, () => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem trạng thái đồng bộ.');
    if (!auth.user) return auth.errorResponse;

    try {
      return HttpResponse.json(PortalSyncStatus.parse(getMockPortalSyncStatus()), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/portal-sync\/runs$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để bắt đầu đồng bộ.');
    if (!auth.user) return auth.errorResponse;

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = PortalSyncRunStartRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số khởi tạo đồng bộ không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(PortalSyncRun.parse(startMockPortalSyncRun(parsed.data)), {
        status: 201,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/portal-sync\/runs\/([^/]+)\/batches$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để gửi dữ liệu đồng bộ.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiên đồng bộ không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = PortalSyncBatchRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu lô khai báo không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(
        PortalSyncBatchResponse.parse(ingestMockPortalSyncBatch(idParsed.data, parsed.data)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/portal-sync\/runs\/([^/]+)\/finish$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để kết thúc đồng bộ.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Mã phiên đồng bộ không hợp lệ.' });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = PortalSyncFinishRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Trạng thái kết thúc đồng bộ không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(
        PortalSyncRun.parse(finishMockPortalSyncRun(idParsed.data, parsed.data)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.get(/\/api\/v1\/portal-sync\/declarations(?:\?.*)?$/, ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem danh sách khai báo.');
    if (!auth.user) return auth.errorResponse;

    const url = new URL(request.url);
    const rawQuery: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) {
      rawQuery[k] = v;
    }

    const parsed = PortalDeclarationQuery.safeParse(rawQuery);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số lọc danh sách khai báo không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(
        PortalDeclarationPage.parse(listMockPortalDeclarations(parsed.data)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  /* ---------- One Hotel Sync endpoints (BE-17 parity) ---------- */
  http.get(/\/api\/v1\/onehotel-sync\/status(?:\?.*)?$/, () => {
    const auth = requireMockSession('Vui lòng đăng nhập để xem trạng thái đồng bộ One Hotel.');
    if (!auth.user) return auth.errorResponse;

    try {
      return HttpResponse.json(OneHotelSyncStatus.parse(getMockOneHotelSyncStatus()), {
        status: 200,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/onehotel-sync\/runs$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để bắt đầu đồng bộ One Hotel.');
    if (!auth.user) return auth.errorResponse;

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = OneHotelSyncRunStartRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Tham số khởi tạo đồng bộ One Hotel không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(OneHotelSyncRun.parse(startMockOneHotelSyncRun(parsed.data)), {
        status: 201,
      });
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/onehotel-sync\/runs\/([^/]+)\/batches$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để gửi dữ liệu đồng bộ One Hotel.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Mã phiên đồng bộ One Hotel không hợp lệ.',
      });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = OneHotelSyncBatchRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đặt phòng One Hotel không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(
        OneHotelSyncBatchResponse.parse(ingestMockOneHotelSyncBatch(idParsed.data, parsed.data)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),

  http.post(/\/api\/v1\/onehotel-sync\/runs\/([^/]+)\/finish$/, async ({ request, params }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để kết thúc đồng bộ One Hotel.');
    if (!auth.user) return auth.errorResponse;

    const idParsed = Uuid.safeParse(typeof params['0'] === 'string' ? params['0'] : '');
    if (!idParsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Mã phiên đồng bộ One Hotel không hợp lệ.',
      });
    }

    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;

    const parsed = OneHotelSyncFinishRequest.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Trạng thái kết thúc đồng bộ One Hotel không hợp lệ.',
        details: parsed.error.flatten(),
      });
    }

    try {
      return HttpResponse.json(
        OneHotelSyncRun.parse(finishMockOneHotelSyncRun(idParsed.data, parsed.data)),
        { status: 200 },
      );
    } catch (err) {
      return handleMockException(err);
    }
  }),
];
