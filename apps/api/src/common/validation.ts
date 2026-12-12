import { PipeTransform } from "@nestjs/common";
import { z } from "zod";

/** Reusable with @Body, @Query and @Param; pass schemas from @tpn/contracts. */
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: z.ZodType) {}
  transform(value: unknown) {
    return this.schema.parse(value);
  }
}
