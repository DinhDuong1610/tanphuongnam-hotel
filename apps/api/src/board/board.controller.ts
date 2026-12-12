import { Controller, Get, Inject, Query } from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { BoardResponse, type BoardQuery } from "@tpn/contracts";
import { z } from "zod";
import { ZodValidationPipe } from "../common/validation";
import { boardQuery } from "./board.helpers";
import { BoardService } from "./board.service";

@ApiTags("frontdesk")
@ApiCookieAuth()
@Controller("frontdesk")
export class BoardController {
  constructor(@Inject(BoardService) private readonly service: BoardService) {}

  @Get("board")
  @ApiOperation({
    summary: "Hotel-calendar room board and today's legend counters",
  })
  @ApiQuery({ name: "from", type: String, format: "date" })
  @ApiQuery({ name: "days", enum: [14, 21, 31], type: Number })
  @ApiOkResponse({
    schema: z.toJSONSchema(BoardResponse, {
      target: "openapi-3.0",
    }) as SchemaObject,
  })
  board(@Query(new ZodValidationPipe(boardQuery)) query: BoardQuery) {
    return this.service.board(query);
  }
}
