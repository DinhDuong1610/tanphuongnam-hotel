import { Prisma } from "@prisma/client";
import { Inject } from "@nestjs/common";
import { Injectable } from "@nestjs/common";
import { PrismaService } from "./prisma.module";
import { BusinessRuleException } from "./common/errors";

export type CodePrefix = "W" | "B" | "P" | "C" | "PC";

export function formatCode(prefix: CodePrefix, value: bigint): string {
  return `${prefix === "PC" ? "" : prefix}${value.toString().padStart(6, "0")}`;
}

@Injectable()
export class CodeSequenceService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  async next(
    prefix: CodePrefix,
    tx?: Prisma.TransactionClient,
  ): Promise<string> {
    if (!["W", "B", "P", "C", "PC"].includes(prefix))
      throw new BusinessRuleException("Tiền tố mã không hợp lệ.");
    const allocate = async (tx: Prisma.TransactionClient) => {
      const rows = await tx.$queryRaw<{ value: bigint }[]>`
        UPDATE code_sequence SET next_value = next_value + 1, updated_at = now()
        WHERE prefix = ${prefix} AND next_value BETWEEN 0 AND 999999
        RETURNING next_value - 1 AS value`;
      if (!rows[0])
        throw new BusinessRuleException(
          "Bộ đếm mã chưa được cấu hình hoặc đã hết.",
        );
      return formatCode(prefix, rows[0].value);
    };
    return tx ? allocate(tx) : this.db.$transaction(allocate);
  }
}
