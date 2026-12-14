import {
  applyDecorators,
  Controller,
  Get,
  Inject,
  Query,
  Res,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import type { Response } from "express";
import {
  reportDefinitions,
  type ReportName,
  type CurrentUser as User,
} from "@tpn/contracts";
import { z } from "zod";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { CurrentUser } from "../auth/auth.guard";
import { ReportsService, titles } from "./reports.service";
import { excel, pdf } from "./reports.export";

function ReportRoute(name: ReportName) {
  const query = z.toJSONSchema(reportDefinitions[name].query, {
    target: "openapi-3.0",
    io: "input",
  }) as SchemaObject;
  return applyDecorators(
    Get(name),
    ApiOperation({
      summary: titles[name],
      description:
        "Ngày khách sạn Asia/Ho_Chi_Minh; from/to bao gồm hai đầu (tối đa 367 ngày). Doanh thu theo đêm thực ở, giảm giá theo folio; không tính no-show. Công nợ là số dư hiện tại của booking giao kỳ, cần xác nhận. Công suất quá khứ dùng trạng thái khóa hiện tại ở cả tử và mẫu (chưa có lịch sử khóa); ADR/RevPAR làm tròn xuống đồng, mẫu số 0 trả 0.",
    }),
    ...Object.entries(query.properties ?? {}).map(([field, schema]) =>
      ApiQuery({
        name: field,
        required: query.required?.includes(field) ?? false,
        schema,
      }),
    ),
    ApiOkResponse({
      content: {
        "application/json": {
          schema: z.toJSONSchema(reportDefinitions[name].response, {
            target: "openapi-3.0",
          }) as SchemaObject,
        },
        "application/pdf": { schema: { type: "string", format: "binary" } },
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {
          schema: { type: "string", format: "binary" },
        },
      },
    }),
  );
}

@ApiTags("reports")
@ApiCookieAuth()
@ApiProduces(
  "application/json",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/pdf",
)
@Controller("reports")
export class ReportsController {
  constructor(
    @Inject(ReportsService) private readonly reports: ReportsService,
  ) {}

  @ReportRoute("cashier")
  cashier(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("cashier", raw, user, res);
  }

  @ReportRoute("room-status-daily")
  roomStatusDaily(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("room-status-daily", raw, user, res);
  }

  @ReportRoute("monthly-bookings-by-company")
  monthlyBookingsByCompany(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("monthly-bookings-by-company", raw, user, res);
  }

  @ReportRoute("front-desk-room-revenue")
  frontDeskRoomRevenue(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("front-desk-room-revenue", raw, user, res);
  }

  @ReportRoute("daily-revenue")
  dailyRevenue(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("daily-revenue", raw, user, res);
  }

  @ReportRoute("stay-list")
  stayList(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("stay-list", raw, user, res);
  }

  @ReportRoute("guests-in-house")
  guestsInHouse(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("guests-in-house", raw, user, res);
  }

  @ReportRoute("occupancy")
  occupancy(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("occupancy", raw, user, res);
  }

  @ReportRoute("company-debt")
  companyDebt(
    @Query() raw: unknown,
    @CurrentUser() user: User,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.run("company-debt", raw, user, res);
  }

  private async run(name: ReportName, raw: unknown, user: User, res: Response) {
    const query = reportDefinitions[name].query.parse(raw);
    const result = await this.reports.generate(name, query, user.fullName);
    res.setHeader("Cache-Control", "no-store");
    if (query.format === "json") return result;
    const content =
      query.format === "xlsx"
        ? await excel(name, result)
        : await pdf(name, result);
    res.type(
      query.format === "xlsx"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : "application/pdf",
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${name}-${result.header.period.from}.${query.format}"`,
    );
    res.send(content);
  }
}
