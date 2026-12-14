import { Controller, Get, Inject, Query, Res } from "@nestjs/common";
import {
  ApiBadRequestResponse, ApiCookieAuth, ApiOkResponse, ApiOperation,
  ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { GuestSearchResponse } from "@tpn/contracts";
import type { Response } from "express";
import { z } from "zod";
import { ZodValidationPipe } from "../common/validation";
import { GuestService } from "./guest.service";

// No shared query contract exists yet; keep the response contract authoritative.
export const GuestSearchQuery = z.object({ q: z.string().trim().min(2) });

@ApiTags("guests")
@ApiCookieAuth()
@Controller("guests")
export class GuestController {
  constructor(@Inject(GuestService) private readonly guests: GuestService) {}

  @Get()
  @ApiOperation({ summary: "Find up to 20 guest profiles, most recently updated first" })
  @ApiQuery({
    name: "q", required: true,
    schema: { type: "string", minLength: 2 },
    description: "Trimmed name substring (Vietnamese case/diacritic insensitive), phone or ID prefix. Treated as literal text.",
  })
  @ApiOkResponse({ schema: z.toJSONSchema(GuestSearchResponse, { target: "openapi-3.0" }) as SchemaObject })
  @ApiBadRequestResponse({ description: "Missing query or fewer than two characters after trimming" })
  @ApiUnauthorizedResponse({ description: "Session required" })
  search(
    @Query(new ZodValidationPipe(GuestSearchQuery)) query: z.infer<typeof GuestSearchQuery>,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    return this.guests.search(query.q);
  }
}
