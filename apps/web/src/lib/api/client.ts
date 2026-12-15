import { API_PREFIX, ApiError } from '@tpn/contracts';
import type { z } from 'zod';

export const DEFAULT_API_BASE_URL = `http://localhost:4000${API_PREFIX}`;

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL;
  const base = configured && configured.trim().length > 0 ? configured.trim() : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, '');
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly apiError: ApiError;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, apiError: ApiError) {
    super(apiError.message);
    this.name = 'ApiClientError';
    this.status = status;
    this.apiError = apiError;
    this.code = apiError.code;
    this.details = apiError.details;
  }
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}

export function mapHttpStatusToErrorCode(status: number): string {
  switch (status) {
    case 400:
      return 'VALIDATION_ERROR';
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 422:
      return 'BUSINESS_RULE';
    case 423:
      return 'ACCOUNT_LOCKED';
    case 429:
      return 'RATE_LIMITED';
    default:
      return status >= 500 ? 'INTERNAL_ERROR' : 'HTTP_ERROR';
  }
}

function defaultHttpErrorMessage(status: number): string {
  switch (status) {
    case 400:
      return 'Dữ liệu gửi lên không hợp lệ.';
    case 401:
      return 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.';
    case 403:
      return 'Bạn không có quyền thực hiện thao tác này.';
    case 404:
      return 'Không tìm thấy dữ liệu yêu cầu.';
    case 409:
      return 'Dữ liệu bị xung đột.';
    case 422:
      return 'Thao tác không đáp ứng quy tắc nghiệp vụ.';
    case 423:
      return 'Tài khoản tạm thời bị khóa.';
    case 429:
      return 'Quá nhiều yêu cầu. Vui lòng thử lại sau.';
    default:
      return status >= 500 ? 'Lỗi máy chủ. Vui lòng thử lại sau.' : 'Yêu cầu thất bại.';
  }
}

async function parseApiErrorResponse(response: Response): Promise<ApiError> {
  const fallbackCode = mapHttpStatusToErrorCode(response.status);
  const fallbackMessage = defaultHttpErrorMessage(response.status);

  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    return { code: fallbackCode, message: fallbackMessage };
  }

  if (!rawText) {
    return { code: fallbackCode, message: fallbackMessage };
  }

  try {
    const parsedJson: unknown = JSON.parse(rawText);
    const contractError = ApiError.safeParse(parsedJson);
    if (contractError.success) {
      return contractError.data;
    }

    if (typeof parsedJson === 'object' && parsedJson !== null) {
      const record = parsedJson as Record<string, unknown>;
      const rawMessage =
        typeof record.message === 'string' && record.message.trim().length > 0
          ? record.message
          : Array.isArray(record.message) && typeof record.message[0] === 'string'
            ? record.message[0]
            : fallbackMessage;
      const rawCode =
        typeof record.code === 'string' && record.code.trim().length > 0
          ? record.code
          : fallbackCode;

      return {
        code: rawCode,
        message: rawMessage,
        details: record.details ?? parsedJson,
      };
    }
  } catch {
    // Non-JSON error body
  }

  return {
    code: fallbackCode,
    message: rawText.trim().length > 0 && rawText.length < 300 ? rawText.trim() : fallbackMessage,
  };
}

export interface ApiRequestOptions<
  TResponseSchema extends z.ZodTypeAny | undefined = undefined,
  TBody = unknown,
> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: TBody;
  bodySchema?: z.ZodType<TBody>;
  responseSchema?: TResponseSchema;
  signal?: AbortSignal;
  headers?: HeadersInit;
}

export async function apiRequest<TResponseSchema extends z.ZodTypeAny, TBody = unknown>(
  path: string,
  options: ApiRequestOptions<TResponseSchema, TBody> & { responseSchema: TResponseSchema },
): Promise<z.infer<TResponseSchema>>;
export async function apiRequest<TBody = unknown>(
  path: string,
  options?: ApiRequestOptions<undefined, TBody>,
): Promise<void>;
export async function apiRequest(
  path: string,
  options: ApiRequestOptions<z.ZodTypeAny | undefined, unknown> = {},
): Promise<unknown> {
  const { method = 'GET', body, bodySchema, responseSchema, signal, headers } = options;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  let validatedBody: unknown = body;
  if (bodySchema && body !== undefined) {
    const parsedBody = bodySchema.safeParse(body);
    if (!parsedBody.success) {
      throw new ApiClientError(400, {
        code: 'VALIDATION_ERROR',
        message: 'Dữ liệu đầu vào không hợp lệ.',
        details: parsedBody.error.flatten(),
      });
    }
    validatedBody = parsedBody.data;
  }

  const mergedHeaders = new Headers(headers);
  mergedHeaders.set('Accept', 'application/json');
  if (validatedBody !== undefined) {
    mergedHeaders.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      headers: mergedHeaders,
      body: validatedBody !== undefined ? JSON.stringify(validatedBody) : undefined,
      signal,
    });
  } catch (err) {
    throw new ApiClientError(0, {
      code: 'NETWORK_ERROR',
      message: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.',
      details: err instanceof Error ? err.message : undefined,
    });
  }

  if (!response.ok) {
    const apiError = await parseApiErrorResponse(response);
    throw new ApiClientError(response.status, apiError);
  }

  const schema: z.ZodTypeAny | undefined = responseSchema;
  if (!schema) {
    return undefined;
  }

  if (response.status === 204) {
    const parsedEmpty = schema.safeParse(undefined);
    if (!parsedEmpty.success) {
      throw new ApiClientError(response.status, {
        code: 'INVALID_RESPONSE',
        message: 'Phản hồi từ máy chủ thiếu dữ liệu.',
        details: parsedEmpty.error.flatten(),
      });
    }
    return parsedEmpty.data;
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch (err) {
    throw new ApiClientError(response.status, {
      code: 'INVALID_RESPONSE',
      message: 'Máy chủ trả về dữ liệu JSON không hợp lệ.',
      details: err instanceof Error ? err.message : undefined,
    });
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiClientError(response.status, {
      code: 'INVALID_RESPONSE',
      message: 'Dữ liệu phản hồi không đúng cấu trúc hợp đồng API.',
      details: parsed.error.flatten(),
    });
  }

  return parsed.data;
}

export interface BlobDownloadResult {
  blob: Blob;
  filename: string;
  contentType: string;
}

export function extractFilenameFromContentDisposition(
  headerValue: string | null | undefined,
): string | null {
  if (!headerValue) return null;

  // Prefer RFC 5987 filename* if present, then quoted or unquoted filename=.
  const utf8Match = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;\s]+)/i.exec(headerValue);
  if (utf8Match?.[1]) {
    try {
      const decoded = decodeURIComponent(utf8Match[1].replace(/^["']|["']$/g, ''));
      const clean = decoded.split(/[\\/]/).pop()?.trim();
      if (clean) return clean;
    } catch {
      // fall through to standard filename=
    }
  }

  const quotedMatch = /filename\s*=\s*"([^"]+)"/i.exec(headerValue);
  if (quotedMatch?.[1]) {
    const clean = quotedMatch[1].split(/[\\/]/).pop()?.trim();
    if (clean) return clean;
  }

  const plainMatch = /filename\s*=\s*([^;\s]+)/i.exec(headerValue);
  if (plainMatch?.[1]) {
    const clean = plainMatch[1].replace(/^["']|["']$/g, '').split(/[\\/]/).pop()?.trim();
    if (clean) return clean;
  }

  return null;
}

export interface ApiBlobRequestOptions {
  accept: string;
  fallbackFilename: string;
  signal?: AbortSignal;
}

export async function apiBlobRequest(
  path: string,
  options: ApiBlobRequestOptions,
): Promise<BlobDownloadResult> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${getApiBaseUrl()}${normalizedPath}`;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: {
        Accept: options.accept,
      },
      signal: options.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiClientError(0, {
      code: 'NETWORK_ERROR',
      message: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng.',
      details: err instanceof Error ? err.message : undefined,
    });
  }

  if (!response.ok) {
    const apiError = await parseApiErrorResponse(response);
    throw new ApiClientError(response.status, apiError);
  }

  const filename =
    extractFilenameFromContentDisposition(response.headers.get('content-disposition')) ??
    options.fallbackFilename;
  const blob = await response.blob();
  const contentType = response.headers.get('content-type') ?? blob.type ?? '';

  return { blob, filename, contentType };
}
