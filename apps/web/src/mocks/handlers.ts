import {
  ApiError,
  AvailabilityQuery,
  AvailabilityResponse,
  BoardQuery,
  BoardResponse,
  CatalogResponse,
  ChangePasswordRequest,
  Company,
  Contact,
  CreateCompanyRequest,
  CreateContactRequest,
  CreateIndividualReservationRequest,
  GuestSearchResponse,
  IsoDate,
  LoginRequest,
  PriceQuoteResponse,
  Reservation,
  SessionResponse,
  Uuid,
  Vnd,
} from '@tpn/contracts';
import { HttpResponse, http } from 'msw';
import { z } from 'zod';
import { buildMockBoardResponse } from './data/board';
import {
  MockHttpError,
  addMockCompany,
  addMockContact,
  calculateMockQuote,
  completeMockPasswordChange,
  computeMockAvailability,
  createMockIndividualReservation,
  getActiveMockUser,
  getCompanyNameMap,
  getCreatedMockReservations,
  getMockCatalogSnapshot,
  getMockUserRecord,
  recordFailedLogin,
  searchMockGuests,
  setActiveMockUser,
  toCurrentUser,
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
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đăng nhập không hợp lệ.',
      });
    }

    const parsed = LoginRequest.safeParse(rawBody);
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
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Phiên đăng nhập đã hết hạn hoặc chưa đăng nhập.',
      });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đổi mật khẩu không hợp lệ.',
      });
    }

    const parsed = ChangePasswordRequest.safeParse(rawBody);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Mật khẩu mới phải có ít nhất 8 ký tự.',
        details: parsed.error.flatten(),
      });
    }

    if (parsed.data.currentPassword !== active.password) {
      return errorJson(401, {
        code: 'INVALID_CREDENTIALS',
        message: 'Mật khẩu hiện tại không đúng.',
      });
    }

    completeMockPasswordChange(active, parsed.data.newPassword);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get(/\/api\/v1\/catalog(?:\?.*)?$/, () => {
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Vui lòng đăng nhập để tải danh mục.',
      });
    }

    return HttpResponse.json(CatalogResponse.parse(getMockCatalogSnapshot()), { status: 200 });
  }),

  http.post(/\/api\/v1\/companies$/, async ({ request }) => {
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Vui lòng đăng nhập để thêm công ty.',
      });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu công ty không hợp lệ.',
      });
    }

    const parsed = CreateCompanyRequest.safeParse(rawBody);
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
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Vui lòng đăng nhập để thêm người liên hệ.',
      });
    }

    const rawId = typeof params['0'] === 'string' ? params['0'] : '';
    const parsedId = Uuid.safeParse(rawId);
    if (!parsedId.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Mã công ty không hợp lệ.',
      });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu người liên hệ không hợp lệ.',
      });
    }

    const parsed = CreateContactRequest.safeParse(rawBody);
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
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Vui lòng đăng nhập để tải sơ đồ tiền sảnh.',
      });
    }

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
      extraReservations: getCreatedMockReservations(),
      companyNameById: getCompanyNameMap(),
    });
    return HttpResponse.json(BoardResponse.parse(response), { status: 200 });
  }),

  http.get(/\/api\/v1\/availability(?:\?.*)?$/, ({ request }) => {
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Vui lòng đăng nhập để kiểm tra phòng trống.',
      });
    }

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
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Vui lòng đăng nhập để tính giá phòng.',
      });
    }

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
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Vui lòng đăng nhập để tìm kiếm hồ sơ khách.',
      });
    }

    const url = new URL(request.url);
    const q = url.searchParams.get('q') ?? '';
    const items = searchMockGuests(q);
    return HttpResponse.json(GuestSearchResponse.parse({ items }), { status: 200 });
  }),

  http.post(/\/api\/v1\/reservations\/individual$/, async ({ request }) => {
    const active = getActiveMockUser();
    if (!active) {
      return errorJson(401, {
        code: 'UNAUTHENTICATED',
        message: 'Vui lòng đăng nhập để tạo đặt phòng.',
      });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đặt phòng không hợp lệ.',
      });
    }

    const parsed = CreateIndividualReservationRequest.safeParse(rawBody);
    if (!parsed.success) {
      return errorJson(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đặt phòng chưa hợp lệ. Vui lòng kiểm tra lại các trường bắt buộc.',
        details: parsed.error.flatten(),
      });
    }

    try {
      const created = createMockIndividualReservation(parsed.data, active.fullName);
      return HttpResponse.json(Reservation.parse(created), { status: 201 });
    } catch (err) {
      return handleMockException(err);
    }
  }),
];
