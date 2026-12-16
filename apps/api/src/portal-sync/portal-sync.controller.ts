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
  Query,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCreatedResponse,
  ApiCookieAuth,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import {
  PortalSyncRun,
  PortalSyncBatchResponse,
  PortalSyncStatus,
  PortalDeclarationPage,
  PortalSyncRunStartRequest,
  PortalSyncBatchRequest,
  PortalSyncFinishRequest,
  PortalDeclarationQuery,
  Uuid,
  type CurrentUser as User,
} from "@tpn/contracts";
import { CurrentUser } from "../auth/auth.guard";
import { ZodValidationPipe } from "../common/validation";
import { PortalSyncService } from "./portal-sync.service";

const schema = (s: z.ZodType) =>
  z.toJSONSchema(s, { target: "openapi-3.0", io: "input" }) as SchemaObject;

@ApiTags("portal-sync")
@ApiCookieAuth()
@Controller("portal-sync")
export class PortalSyncController {
  constructor(
    @Inject(PortalSyncService) private readonly service: PortalSyncService,
  ) {}
  @Post("runs")
  @ApiBody({ schema: schema(PortalSyncRunStartRequest) })
  @ApiCreatedResponse({ schema: schema(PortalSyncRun) })
  start(
    @Body(new ZodValidationPipe(PortalSyncRunStartRequest))
    body: z.infer<typeof PortalSyncRunStartRequest>,
    @CurrentUser() user: User,
  ) {
    return this.service.start(body, user.id);
  }
  @Post("runs/:id/batches")
  @ApiBody({ schema: schema(PortalSyncBatchRequest) })
  @ApiOkResponse({ schema: schema(PortalSyncBatchResponse) })
  @HttpCode(200)
  batch(
    @Param("id", new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(PortalSyncBatchRequest))
    body: z.infer<typeof PortalSyncBatchRequest>,
    @CurrentUser() user: User,
  ) {
    return this.service.batch(id, body, user.id);
  }
  @Post("runs/:id/finish")
  @ApiBody({ schema: schema(PortalSyncFinishRequest) })
  @ApiOkResponse({ schema: schema(PortalSyncRun) })
  @HttpCode(200)
  finish(
    @Param("id", new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(PortalSyncFinishRequest))
    body: z.infer<typeof PortalSyncFinishRequest>,
  ) {
    return this.service.finish(id, body);
  }
  @Get("status")
  @ApiOkResponse({ schema: schema(PortalSyncStatus) })
  status() {
    return this.service.status();
  }
  @Get("declarations")
  @ApiOkResponse({ schema: schema(PortalDeclarationPage) })
  @ApiQuery({ name: "page", required: false, type: Number })
  @ApiQuery({ name: "pageSize", required: false, type: Number })
  @ApiQuery({ name: "kind", required: false, type: String })
  @ApiQuery({ name: "from", required: false, type: String })
  @ApiQuery({ name: "to", required: false, type: String })
  @ApiQuery({ name: "room", required: false, type: String })
  @ApiQuery({ name: "q", required: false, type: String })
  @ApiQuery({ name: "stayStatus", required: false, type: String })
  list(
    @Query(new ZodValidationPipe(PortalDeclarationQuery))
    query: z.infer<typeof PortalDeclarationQuery>,
  ) {
    return this.service.list(query);
  }
}
