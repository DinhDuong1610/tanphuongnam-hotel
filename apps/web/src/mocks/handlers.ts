import {
  ApiError,
  AssignRoomRequest,
  AvailabilityQuery,
  AvailabilityResponse,
  BoardQuery,
  BoardResponse,
  CancelRequest,
  CatalogResponse,
  ChangePasswordRequest,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  GuestSearchResponse,
  IsoDate,
  LoginRequest,
  PriceQuoteResponse,
  Reservation,
  ReservationRoom,
  ReservationSearchQuery,
  ReservationSearchResponse,
  RoomClass,
  SessionResponse,
  UpdateReservationRequest,
  UpdateReservationRoomRequest,
  UpdateRoomClassPriceRequest,
  Uuid,
  Vnd,
} from '@tpn/contracts';
import { HttpResponse, http } from 'msw';
import { z } from 'zod';
import { MoveRoomRequestSchema, StayItemsResponseSchema, StaySelectionSchema } from '@/lib/api/endpoints';
import { buildMockBoardResponse } from './data/board';
import {
  MockHttpError,
  addMockCompany,
  addMockContact,
  assignMockRoom,
  autoAssignMockReservation,
  bulkStayMock,
  calculateMockQuote,
  cancelMockReservation,
  completeMockPasswordChange,
  computeMockAvailability,
  confirmMockReservation,
  createMockGroupReservation,
  createMockIndividualReservation,
  getActiveMockUser,
  getCompanyNameMap,
  getMockCatalogSnapshot,
  getMockReservation,
  getMockRoomClasses,
  getMockUserRecord,
  getMutatedMockReservations,
  getRoomHkOverrides,
  moveMockRoom,
  recordFailedLogin,
  roomActionMock,
  searchMockGuests,
  searchMockReservations,
  setActiveMockUser,
  stayMockRoom,
  toCurrentUser,
  updateMockReservationHeader,
  updateMockReservationRoom,
  updateMockRoomClassPrice,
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

const MockUpdateRoomPayload = UpdateReservationRoomRequest.extend({
  priceFromDate: IsoDate.optional(),
}).partial();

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
    const parsed = MockUpdateRoomPayload.safeParse(supplied);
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

  http.post(/\/api\/v1\/check-ins$/, async ({ request }) => {
    const auth = requireMockSession('Vui lòng đăng nhập để check-in.');
    if (!auth.user) return auth.errorResponse;
    const rawBody = await parseJsonBody(request);
    if (!rawBody.ok) return rawBody.errorResponse;
    const parsed = StaySelectionSchema.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Danh sách phòng check-in không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        StayItemsResponseSchema.parse(bulkStayMock(parsed.data, 'check-in')),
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
    const parsed = StaySelectionSchema.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Danh sách phòng check-out không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        StayItemsResponseSchema.parse(bulkStayMock(parsed.data, 'check-out')),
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
    const parsed = StaySelectionSchema.safeParse(rawBody.data);
    if (!parsed.success) {
      return errorJson(400, { code: 'VALIDATION_ERROR', message: 'Danh sách phòng khôi phục không hợp lệ.' });
    }
    try {
      return HttpResponse.json(
        StayItemsResponseSchema.parse(bulkStayMock(parsed.data, 'restore-check-in')),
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
    const parsed = MoveRoomRequestSchema.safeParse(rawBody.data);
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
];
