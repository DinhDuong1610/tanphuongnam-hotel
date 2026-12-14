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
  ApiCookieAuth,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { z } from "zod";
import {
  ApiError,
  BulkHkStatusRequest,
  CleanFloorResponse,
  HousekeepingBoardQuery,
  HousekeepingBoardResponse,
  SetHkStatusRequest,
  Uuid,
  type CurrentUser as User,
} from "@tpn/contracts";
import { CurrentUser } from "../auth/auth.guard";
import { ZodValidationPipe } from "../common/validation";
import { HousekeepingService } from "./housekeeping.service";
const schema = (s: z.ZodType) =>
  z.toJSONSchema(s, { target: "openapi-3.0", io: "input" }) as SchemaObject;
const pipe = (s: z.ZodType) => new ZodValidationPipe(s);
const floorSchema = z.coerce.number().int().min(0).max(999);
const result = CleanFloorResponse.omit({ floor: true });

@ApiTags("housekeeping")
@ApiCookieAuth()
@ApiResponse({ status: 400, schema: schema(ApiError) })
@ApiResponse({ status: 404, schema: schema(ApiError) })
@ApiResponse({
  status: 409,
  description:
    "Active or future assigned reservations listed in details.reservations",
  schema: schema(ApiError),
})
@Controller()
export class HousekeepingController {
  constructor(
    @Inject(HousekeepingService) private readonly service: HousekeepingService,
  ) {}
  @Get("housekeeping/board")
  @ApiQuery({ name: "floor", required: false, type: Number })
  @ApiQuery({
    name: "status",
    required: false,
    enum: SetHkStatusRequest.shape.status.options,
  })
  @ApiOkResponse({ schema: schema(HousekeepingBoardResponse) })
  board(
    @Query(pipe(HousekeepingBoardQuery))
    q: z.infer<typeof HousekeepingBoardQuery>,
  ) {
    return this.service.board(q);
  }

  @Post("rooms/:id/hk-status")
  @HttpCode(200)
  @ApiParam({ name: "id", schema: schema(Uuid) })
  @ApiBody({ schema: schema(SetHkStatusRequest) })
  @ApiOkResponse({ schema: schema(result) })
  set(
    @Param("id", pipe(Uuid)) id: string,
    @Body(pipe(SetHkStatusRequest)) body: SetHkStatusRequest,
    @CurrentUser() user: User,
  ) {
    return this.service.set([id], body, user.id);
  }
  @Post("rooms/hk-status")
  @HttpCode(200)
  @ApiBody({ schema: schema(BulkHkStatusRequest) })
  @ApiOkResponse({ schema: schema(result) })
  bulk(
    @Body(pipe(BulkHkStatusRequest)) body: BulkHkStatusRequest,
    @CurrentUser() user: User,
  ) {
    return this.service.set(body.roomIds, body, user.id);
  }
  @Post("floors/:floor/clean")
  @HttpCode(200)
  @ApiParam({ name: "floor", type: Number })
  @ApiOkResponse({ schema: schema(CleanFloorResponse) })
  clean(
    @Param("floor", pipe(floorSchema)) floor: number,
    @CurrentUser() user: User,
  ) {
    return this.service.cleanFloor(floor, user.id);
  }
}
