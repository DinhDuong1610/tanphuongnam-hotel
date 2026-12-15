import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Query,
  Res,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import type { Response } from "express";
import { z } from "zod";
import {
  ApiError,
  ResidenceListQuery,
  ResidenceListResponse,
  ResidenceExportRequest,
  ResidenceExportResponse,
  ResidenceMarkDeclaredRequest,
  ResidenceMarkDeclaredResponse,
  type CurrentUser as User,
} from "@tpn/contracts";
import { CurrentUser } from "../auth/auth.guard";
import { ZodValidationPipe } from "../common/validation";
import { ResidenceService } from "./residence.service";
const schema = (s: z.ZodType) =>
  z.toJSONSchema(s, { target: "openapi-3.0", io: "input" }) as SchemaObject;
const mime =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

@ApiTags("residence-declarations")
@ApiCookieAuth()
@ApiResponse({ status: 400, schema: schema(ApiError) })
@ApiResponse({ status: 401, schema: schema(ApiError) })
@Controller("residence-declarations")
export class ResidenceController {
  constructor(
    @Inject(ResidenceService) private readonly service: ResidenceService,
  ) {}

  @Get()
  @ApiOperation({
    summary: "Danh sách khai báo lưu trú",
    description:
      "Ngày Asia/Ho_Chi_Minh. ARRIVAL theo giờ đến, DEPARTURE theo giờ đi thực tế hoặc dự kiến khi chưa trả; IN_HOUSE là lượt đã check-in giao ngày, gồm quá hạn tới hiện tại. Không có bản ghi = PENDING. Loại phòng ảo, hủy, no-show.",
  })
  @ApiQuery({
    name: "date",
    required: true,
    schema: { type: "string", format: "date" },
  })
  @ApiQuery({
    name: "direction",
    required: false,
    enum: ["ARRIVAL", "DEPARTURE", "IN_HOUSE"],
  })
  @ApiQuery({
    name: "status",
    required: false,
    enum: ["PENDING", "EXPORTED", "DECLARED"],
  })
  @ApiQuery({ name: "nationality", required: false, enum: ["VN", "FOREIGN"] })
  @ApiOkResponse({ schema: schema(ResidenceListResponse) })
  list(
    @Query(new ZodValidationPipe(ResidenceListQuery))
    q: z.infer<typeof ResidenceListQuery>,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader("Cache-Control", "no-store");
    return this.service.list(q);
  }

  @Post("export")
  @HttpCode(200)
  @ApiOperation({
    summary: "Xuất Excel khai báo",
    description:
      "Hai sheet theo F12. date là ngày danh sách, mặc định hôm nay Asia/Ho_Chi_Minh. Thiếu trường trả details.guests; force=true cho phép xuất. Gán exportedAt/batchId chung; giữ DECLARED nếu đã khai báo, còn lại chuyển EXPORTED.",
  })
  @ApiBody({ schema: schema(ResidenceExportRequest) })
  @ApiProduces(mime)
  @ApiOkResponse({
    schema: schema(ResidenceExportResponse),
    headers: {
      "X-Residence-Batch-Id": { schema: { type: "string", format: "uuid" } },
    },
  })
  @ApiResponse({
    status: 422,
    schema: schema(ApiError),
    description:
      "details.guests: [{ reservationGuestId, fullName, missingFields }]",
  })
  @ApiResponse({ status: 404, schema: schema(ApiError) })
  async export(
    @Body(new ZodValidationPipe(ResidenceExportRequest))
    body: z.infer<typeof ResidenceExportRequest>,
    @CurrentUser() user: User,
    @Res() res: Response,
  ) {
    const result = await this.service.mutate(
      body.reservationGuestIds,
      user.id,
      body,
      user.fullName,
    );
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Residence-Batch-Id", result.batchId!);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="residence-${result.batchId}.xlsx"`,
    );
    res.type(mime).send(result.file);
  }

  @Post("mark-declared")
  @HttpCode(200)
  @ApiOperation({
    summary: "Đánh dấu đã khai báo",
    description:
      "Cho phép từ PENDING; gọi lặp giữ nguyên declaredAt/By. Cả batch thành công hoặc rollback.",
  })
  @ApiBody({ schema: schema(ResidenceMarkDeclaredRequest) })
  @ApiOkResponse({ schema: schema(ResidenceMarkDeclaredResponse) })
  @ApiResponse({ status: 404, schema: schema(ApiError) })
  async mark(
    @Body(new ZodValidationPipe(ResidenceMarkDeclaredRequest))
    body: z.infer<typeof ResidenceMarkDeclaredRequest>,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.setHeader("Cache-Control", "no-store");
    const { rows } = await this.service.mutate(
      body.reservationGuestIds,
      user.id,
    );
    return ResidenceMarkDeclaredResponse.parse({ rows });
  }
}
