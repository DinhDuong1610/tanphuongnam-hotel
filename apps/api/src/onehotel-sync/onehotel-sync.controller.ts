import { z } from "zod";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCreatedResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import {
  OneHotelSyncRun,
  OneHotelSyncBatchResponse,
  OneHotelSyncStatus,
  OneHotelSyncRunStartRequest,
  OneHotelSyncBatchRequest,
  OneHotelSyncFinishRequest,
  Uuid,
  type CurrentUser as User,
} from "@tpn/contracts";
import { CurrentUser } from "../auth/auth.guard";
import { ZodValidationPipe } from "../common/validation";
import { OneHotelSyncService } from "./onehotel-sync.service";

const schema = (s: z.ZodType) =>
  z.toJSONSchema(s, { target: "openapi-3.0", io: "input" }) as SchemaObject;

@ApiTags("onehotel-sync")
@ApiCookieAuth()
@Controller("onehotel-sync")
export class OneHotelSyncController {
  constructor(
    @Inject(OneHotelSyncService) private readonly service: OneHotelSyncService,
  ) {}
  @Post("runs")
  @ApiBody({ schema: schema(OneHotelSyncRunStartRequest) })
  @ApiCreatedResponse({ schema: schema(OneHotelSyncRun) })
  start(
    @Body(new ZodValidationPipe(OneHotelSyncRunStartRequest))
    body: z.infer<typeof OneHotelSyncRunStartRequest>,
    @CurrentUser() user: User,
  ) {
    return this.service.start(body, user.id);
  }
  @Post("runs/:id/batches")
  @ApiBody({ schema: schema(OneHotelSyncBatchRequest) })
  @ApiOkResponse({ schema: schema(OneHotelSyncBatchResponse) })
  @HttpCode(200)
  batch(
    @Param("id", new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(OneHotelSyncBatchRequest))
    body: z.infer<typeof OneHotelSyncBatchRequest>,
    @CurrentUser() user: User,
  ) {
    return this.service.batch(id, body, user.id);
  }
  @Post("runs/:id/finish")
  @ApiBody({ schema: schema(OneHotelSyncFinishRequest) })
  @ApiOkResponse({ schema: schema(OneHotelSyncRun) })
  @HttpCode(200)
  finish(
    @Param("id", new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(OneHotelSyncFinishRequest))
    body: z.infer<typeof OneHotelSyncFinishRequest>,
  ) {
    return this.service.finish(id, body);
  }
  @Get("status")
  @ApiOkResponse({ schema: schema(OneHotelSyncStatus) })
  status() {
    return this.service.status();
  }
}
