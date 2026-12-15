import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  UnprocessableEntityException,
} from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { ApiError } from "@tpn/contracts";

export class BusinessRuleException extends UnprocessableEntityException {
  constructor(
    message = "Thao tác không phù hợp quy tắc nghiệp vụ.",
    public readonly details: unknown = null,
  ) {
    super(message);
  }
}

// Prisma adapter-pg wraps SQLSTATE in meta.driverAdapterError.cause.
function hasDatabaseCode(error: unknown, codes: string[], depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 6) return false;
  const record = error as Record<string, unknown>;
  if (typeof record.code === "string" && codes.includes(record.code))
    return true;
  if (
    typeof record.originalCode === "string" &&
    codes.includes(record.originalCode)
  )
    return true;
  return ["meta", "cause", "driverAdapterError"].some((key) =>
    hasDatabaseCode(record[key], codes, depth + 1),
  );
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    let status = 500;
    let body: ApiError = {
      code: "INTERNAL_ERROR",
      message: "Lỗi hệ thống. Vui lòng thử lại sau.",
      details: null,
    };
    if (
      error &&
      typeof error === "object" &&
      "type" in error &&
      error.type === "entity.too.large"
    ) {
      status = 413;
      body = {
        code: "VALIDATION_ERROR",
        message: "Dữ liệu vượt quá giới hạn cho phép.",
        details: null,
      };
    } else if (error instanceof z.ZodError) {
      status = 400;
      body = {
        code: "VALIDATION_ERROR",
        message: "Dữ liệu không hợp lệ.",
        details: error.issues,
      };
    } else if (hasDatabaseCode(error, ["23P01"])) {
      status = 409;
      body = {
        code: "ROOM_OVERLAP",
        message: "Phòng đã có đặt chỗ trong thời gian này.",
        details: null,
      };
    } else if (hasDatabaseCode(error, ["P2002", "23505"])) {
      status = 409;
      body = {
        code: "CONFLICT",
        message: "Dữ liệu đã tồn tại.",
        details: null,
      };
    } else if (error instanceof HttpException) {
      status = error.getStatus();
      const mapped: Record<number, [string, string]> = {
        400: ["VALIDATION_ERROR", "Dữ liệu không hợp lệ."],
        401: [
          "UNAUTHENTICATED",
          "Thông tin đăng nhập hoặc phiên làm việc không hợp lệ.",
        ],
        403: ["FORBIDDEN", "Yêu cầu không được phép."],
        404: ["NOT_FOUND", "Không tìm thấy dữ liệu."],
        409: ["CONFLICT", "Dữ liệu đã tồn tại."],
        422: ["BUSINESS_RULE", "Thao tác không phù hợp quy tắc nghiệp vụ."],
        423: [
          "ACCOUNT_LOCKED",
          "Tài khoản bị khóa. Vui lòng thử lại sau 15 phút.",
        ],
        429: ["RATE_LIMITED", "Quá nhiều yêu cầu. Vui lòng thử lại sau."],
        503: ["SERVICE_UNAVAILABLE", "Dịch vụ tạm thời không khả dụng."],
      };
      const [code, message] = mapped[status] ?? [
        "INTERNAL_ERROR",
        body.message,
      ];
      body = {
        code,
        message:
          error instanceof BusinessRuleException ? error.message : message,
        details:
          error instanceof BusinessRuleException
            ? error.details
            : error instanceof ConflictException &&
                typeof error.getResponse() === "object"
              ? ((error.getResponse() as { details?: unknown }).details ?? null)
              : null,
      };
    }
    host
      .switchToHttp()
      .getResponse<Response>()
      .status(status)
      .json(ApiError.parse(body));
  }
}
