import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { GuestSearchQuery } from "../src/guests/guest.controller";
import { escapeLike, GuestService } from "../src/guests/guest.service";
import { PrismaService } from "../src/prisma.module";
import { httpLoggerOptions } from "../src/logging";
import pino from "pino";

describe("guest search units", () => {
  it("trims and rejects missing, short or non-string queries", () => {
    expect(GuestSearchQuery.parse({ q: "  nguyen van  " })).toEqual({ q: "nguyen van" });
    for (const q of [undefined, "", "   ", " a ", ["ab", "cd"], 12])
      expect(GuestSearchQuery.safeParse({ q }).success).toBe(false);
  });

  it("escapes LIKE metacharacters as literal text", () => {
    expect(escapeLike("ab%_\\cd")).toBe("ab\\%\\_\\\\cd");
  });

  it("serializes date-only fields and reuses the latest stay adult flag", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const db = {
      $queryRaw: vi.fn().mockResolvedValue([{ id }]),
      guest: { findMany: vi.fn().mockResolvedValue([{
        id, fullName: "Child", dob: new Date("2020-01-02T00:00:00Z"),
        entryDate: new Date("2026-01-03T00:00:00Z"),
        reservationGuestGuestIdRecords: [{ isAdult: false }],
      }]) },
    };
    const result = await new GuestService(db as unknown as PrismaService).search("ch");
    expect(result.items[0]).toMatchObject({ isAdult: false, dob: "2020-01-02", entryDate: "2026-01-03" });
    expect(result.items[0]).not.toHaveProperty("reservationGuestGuestIdRecords");
  });

  it("omits guest query values from request logs", () => {
    let output = "";
    const logger = pino({ ...httpLoggerOptions, level: "info" }, {
      write(chunk) { output += chunk; },
    });
    logger.info({ req: { id: "guest-test", method: "GET", url: "/api/v1/guests?q=private-id-number", query: { q: "private-id-number" } } });
    expect(output).not.toContain("private-id-number");
    expect(JSON.parse(output).req.url).toBe("/api/v1/guests");
  });
});
