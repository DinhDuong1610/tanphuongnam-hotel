import {
  BadRequestException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Query,
} from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import { IsoDate, PriceQuoteResponse, Uuid, Vnd } from "@tpn/contracts";
import { z } from "zod";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { ZodValidationPipe } from "../common/validation";
import { serializeUsd, serializeVnd } from "../common/serialize";
import { PrismaService } from "../prisma.module";
import { PricingService } from "./pricing.service";

const calendarDate = IsoDate.refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}, "Invalid calendar date");
// No shared quote-query schema exists yet. Compose it from shared primitives.
export const PriceQuoteQuery = z
  .object({
    roomClassId: Uuid,
    from: calendarDate,
    to: calendarDate,
    priceTypeId: Uuid.optional(),
    priceVnd: z
      .string()
      .regex(/^\d+$/)
      .transform(Number)
      .pipe(Vnd.min(0))
      .optional(),
  })
  .refine((value) => value.to >= value.from, {
    path: ["to"],
    message: "Departure must not precede arrival",
  });

@ApiTags("pricing")
@ApiCookieAuth()
@Controller("pricing")
export class PricingController {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PricingService) private readonly pricing: PricingService,
  ) {}

  @Get("quote")
  @ApiQuery({ name: "roomClassId", format: "uuid" })
  @ApiQuery({ name: "from", type: String, format: "date" })
  @ApiQuery({
    name: "to",
    type: String,
    format: "date",
    description:
      "Departure date (exclusive); same-day stays count as one night",
  })
  @ApiQuery({ name: "priceTypeId", required: false, format: "uuid" })
  @ApiQuery({
    name: "priceVnd",
    required: false,
    type: Number,
    description: "Fixed nightly VND override; USD retains the rack rate",
  })
  @ApiOkResponse({
    schema: z.toJSONSchema(PriceQuoteResponse, {
      target: "openapi-3.0",
    }) as SchemaObject,
  })
  async quote(
    @Query(new ZodValidationPipe(PriceQuoteQuery))
    input: z.infer<typeof PriceQuoteQuery>,
  ) {
    const roomClass = await this.db.roomClass.findUnique({
      where: { id: input.roomClassId },
    });
    if (!roomClass) throw new NotFoundException();
    const priceType = input.priceTypeId
      ? await this.db.priceType.findUnique({ where: { id: input.priceTypeId } })
      : undefined;
    if (priceType === null) throw new NotFoundException();
    try {
      const result = this.pricing.calculate({
        roomClass: {
          rackRateVnd: roomClass.rackRateVnd,
          rackRateUsd: serializeUsd(roomClass.rackRateUsd),
        },
        arrivalAt: `${input.from}T00:00:00+07:00`,
        departureAt: `${input.to}T00:00:00+07:00`,
        priceType,
        fixedPrice: input.priceVnd !== undefined,
        priceVnd: input.priceVnd,
      });
      return PriceQuoteResponse.parse({
        nights: result.nights.map((night) => ({
          ...night,
          priceVnd: serializeVnd(night.priceVnd),
        })),
        totalVnd: serializeVnd(result.totalVnd),
      });
    } catch (error) {
      if (error instanceof RangeError || error instanceof z.ZodError)
        throw new BadRequestException();
      throw error;
    }
  }
}
