import {
  ApiError,
  BoardQuery,
  BoardResponse,
  CatalogResponse,
  ChangePasswordRequest,
  LoginRequest,
  SessionResponse,
} from '@tpn/contracts';
import { HttpResponse, http } from 'msw';
import { buildMockBoardResponse } from './data/board';
import { mockCatalog } from './data/catalog';
import {
  completeMockPasswordChange,
  getActiveMockUser,
  getMockUserRecord,
  recordFailedLogin,
  setActiveMockUser,
  toCurrentUser,
} from './state';

function errorJson(status: number, body: ApiError) {
  return HttpResponse.json(ApiError.parse(body), { status });
}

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

    return HttpResponse.json(CatalogResponse.parse(mockCatalog), { status: 200 });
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

    const response = buildMockBoardResponse(parsedQuery.data.from, parsedQuery.data.days);
    return HttpResponse.json(BoardResponse.parse(response), { status: 200 });
  }),
];
