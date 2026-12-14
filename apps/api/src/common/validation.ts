import { PipeTransform } from "@nestjs/common";
import { z } from "zod";

/** Reusable with @Body, @Query and @Param; pass schemas from @tpn/contracts. */
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: z.ZodType) {}
  transform(value: unknown) {
    return this.schema.parse(value);
  }
}

/** Zod 4 applies inner defaults in partial schemas. PATCH must keep omitted keys absent. */
export class ZodPatchValidationPipe extends ZodValidationPipe {
  override transform(value: unknown) {
    const parsed = super.transform(value) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(parsed).filter(([key]) =>
        Object.prototype.hasOwnProperty.call(value, key),
      ),
    );
  }
}
