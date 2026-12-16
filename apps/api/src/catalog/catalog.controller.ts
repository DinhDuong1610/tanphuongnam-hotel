import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Res,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from "@nestjs/swagger";
import {
  CatalogResponse,
  Company,
  CreateCompanyRequest,
  CreateContactRequest,
  RoomClass,
  Room,
  UpdateRoomVisibilityRequest,
  UpdateRoomClassPriceRequest,
  Uuid,
} from "@tpn/contracts";
import type { CurrentUser as User } from "@tpn/contracts";
import type { Response } from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { CurrentUser } from "../auth/auth.guard";
import { ZodValidationPipe } from "../common/validation";
import { CatalogService } from "./catalog.service";

const schema = (value: z.ZodType) =>
  z.toJSONSchema(value, { target: "openapi-3.0" }) as SchemaObject;
// The shared Usd contract permits negatives; rack rates must be nonnegative.
const priceRequest = UpdateRoomClassPriceRequest.refine(
  (value) => !value.rackRateUsd.startsWith("-"),
  { path: ["rackRateUsd"], message: "USD cannot be negative" },
);

@ApiTags("catalog")
@ApiCookieAuth()
@Controller()
export class CatalogController {
  constructor(
    @Inject(CatalogService) private readonly catalogService: CatalogService,
  ) {}

  @Get("catalog")
  @ApiOperation({
    summary: "All front-desk catalogs (private cache, 60 seconds)",
  })
  @ApiOkResponse({
    schema: schema(CatalogResponse),
    headers: {
      ETag: { schema: { type: "string" } },
      "Cache-Control": { schema: { type: "string" } },
    },
  })
  async catalog(@Res({ passthrough: true }) response: Response) {
    const result = await this.catalogService.catalog();
    response.setHeader("Cache-Control", "private, max-age=60");
    response.setHeader(
      "ETag",
      `"${createHash("sha256").update(JSON.stringify(result)).digest("hex")}"`,
    );
    return result;
  }

  @Patch("rooms/:id/visibility")
  @ApiParam({ name: "id", format: "uuid" })
  @ApiBody({ schema: schema(UpdateRoomVisibilityRequest) })
  @ApiOkResponse({ schema: schema(Room) })
  updateVisibility(
    @Param("id", new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(UpdateRoomVisibilityRequest))
    input: UpdateRoomVisibilityRequest,
  ) {
    return this.catalogService.updateVisibility(id, input);
  }

  @Get("room-classes")
  @ApiOkResponse({ schema: schema(z.array(RoomClass)) })
  roomClasses() {
    return this.catalogService.roomClasses();
  }

  @Patch("room-classes/:id")
  @ApiParam({ name: "id", format: "uuid" })
  @ApiBody({ schema: schema(UpdateRoomClassPriceRequest) })
  @ApiOkResponse({ schema: schema(RoomClass) })
  updatePrice(
    @Param("id", new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(priceRequest))
    input: UpdateRoomClassPriceRequest,
    @CurrentUser() user: User,
  ) {
    return this.catalogService.updatePrice(id, input, user.id);
  }

  @Post("companies")
  @ApiBody({ schema: schema(CreateCompanyRequest) })
  @ApiCreatedResponse({ schema: schema(Company) })
  createCompany(
    @Body(new ZodValidationPipe(CreateCompanyRequest))
    input: z.infer<typeof CreateCompanyRequest>,
    @CurrentUser() user: User,
  ) {
    return this.catalogService.createCompany(input, user.id);
  }

  @Post("companies/:id/contacts")
  @ApiParam({ name: "id", format: "uuid" })
  @ApiBody({ schema: schema(CreateContactRequest) })
  @ApiCreatedResponse({ schema: schema(Company) })
  createContact(
    @Param("id", new ZodValidationPipe(Uuid)) id: string,
    @Body(new ZodValidationPipe(CreateContactRequest))
    input: z.infer<typeof CreateContactRequest>,
    @CurrentUser() user: User,
  ) {
    return this.catalogService.createContact(id, input, user.id);
  }
}
