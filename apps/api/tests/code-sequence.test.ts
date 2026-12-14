import "reflect-metadata";
import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ConfigService } from "@nestjs/config";
import { CodeSequenceService, formatCode } from "../src/code-sequence.service";
import { PrismaService } from "../src/prisma.module";
import { BusinessRuleException } from "../src/common/errors";
import { seed } from "../prisma/seed";

const db = new PrismaService(
  new ConfigService({ DATABASE_URL: process.env.TEST_DATABASE_URL }),
);
const service = new CodeSequenceService(db);
let original: { prefix: string; nextValue: bigint }[];
beforeAll(async () => {
  await db.$connect();
  original = await db.codeSequence.findMany();
});
afterAll(async () => {
  for (const row of original)
    await db.codeSequence.update({
      where: { prefix: row.prefix },
      data: { nextValue: row.nextValue },
    });
  await db.$disconnect();
});

describe("code sequences", () => {
  it("issues the seeded legacy group code without seed consuming or rewinding it", async () => {
    await db.codeSequence.update({ where: { prefix: "B" }, data: { nextValue: 2n } });
    await seed(db);
    expect(await service.next("B")).toBe("B000002");
    await seed(db);
    expect(await service.next("B")).toBe("B000003");
  });
  it("formats all five prefixes with six digits", () => {
    expect(formatCode("W", 32128n)).toBe("W032128");
    expect(formatCode("B", 2n)).toBe("B000002");
    expect(formatCode("P", 22554n)).toBe("P022554");
    expect(formatCode("C", 1n)).toBe("C000001");
    expect(formatCode("PC", 2663n)).toBe("002663");
  });
  it("returns 50 unique consecutive codes under concurrent requests", async () => {
    await db.codeSequence.update({
      where: { prefix: "W" },
      data: { nextValue: 32128n },
    });
    const codes = await Promise.all(
      Array.from({ length: 50 }, () => service.next("W")),
    );
    expect(new Set(codes).size).toBe(50);
    expect(codes.sort()).toEqual(
      Array.from(
        { length: 50 },
        (_, i) => `W${String(32128 + i).padStart(6, "0")}`,
      ),
    );
    expect(
      (await db.codeSequence.findUniqueOrThrow({ where: { prefix: "W" } }))
        .nextValue,
    ).toBe(32178n);
  });
  it("does not consume a value when the six-digit space is exhausted", async () => {
    await db.codeSequence.update({
      where: { prefix: "C" },
      data: { nextValue: 999999n },
    });
    expect(await service.next("C")).toBe("C999999");
    await expect(service.next("C")).rejects.toBeInstanceOf(
      BusinessRuleException,
    );
    expect(
      (await db.codeSequence.findUniqueOrThrow({ where: { prefix: "C" } }))
        .nextValue,
    ).toBe(1000000n);
  });
});
