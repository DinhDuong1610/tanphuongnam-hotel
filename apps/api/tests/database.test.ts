import "dotenv/config";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { Pool } from "pg";
import { verify } from "argon2";
import { beforeAll, afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  ReservationRoomStatus,
  HousekeepingStatus,
  ReservationKind,
  Gender,
  IdDocType,
} from "@tpn/contracts";
import {
  ReservationRoomStatus as DbStatus,
  HousekeepingStatus as DbHk,
  ReservationKind as DbKind,
  Gender as DbGender,
  IdDocType as DbId,
} from "@prisma/client";
import { createDatabase } from "../src/database";
import { seed, seedPassword } from "../prisma/seed";

const url = process.env.TEST_DATABASE_URL;
if (!url)
  throw new Error(
    "TEST_DATABASE_URL is required; tests never fall back to DATABASE_URL",
  );
const target = new URL(url);
if (target.pathname !== "/tpn_test" || url === process.env.DATABASE_URL)
  throw new Error("Tests may reset only a separate tpn_test database");
const db = createDatabase(url);
const pool = new Pool({ connectionString: url });
let reservationId: string;
let roomId: string;
let otherRoomId: string;
let roomClassId: string;
let priceTypeId: string;

beforeAll(async () => {
  const cli = resolve(
    require.resolve("prisma/package.json"),
    "../build/index.js",
  );
  execFileSync(process.execPath, [cli, "migrate", "reset", "--force"], {
    env: {
      ...process.env,
      DATABASE_URL: url,
      PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION:
        "User explicitly requested reset of TEST_DATABASE_URL schema before BE-01 tests.",
    },
    stdio: "pipe",
  });
  await seed(db);
  const room = await db.room.findUniqueOrThrow({ where: { number: "201" } });
  roomId = room.id;
  roomClassId = room.roomClassId;
  otherRoomId = (await db.room.findUniqueOrThrow({ where: { number: "301" } }))
    .id;
  priceTypeId = (
    await db.priceType.findUniqueOrThrow({ where: { code: "CB" } })
  ).id;
}, 120000);
afterAll(async () => {
  await db.$disconnect();
  await pool.end();
});

describe("seed and schema", () => {
  it("seeds exact legacy catalog counts and is idempotent", async () => {
    const counts = async () =>
      Promise.all([
        db.roomClass.count(),
        db.room.count(),
        db.room.count({ where: { isVirtual: true } }),
        db.company.count(),
        db.voucherReason.count(),
        db.nation.count(),
        db.user.count(),
      ]);
    const first = await counts();
    expect(first.slice(0, 5)).toEqual([9, 44, 2, 24, 21]);
    expect(first[5]).toBeGreaterThanOrEqual(240);
    expect(first[6]).toBe(10);
    const identities = await db.user.findMany({ orderBy: { username: "asc" } });
    await seed(db);
    expect(await counts()).toEqual(first);
    expect(await db.user.findMany({ orderBy: { username: "asc" } })).toEqual(
      identities,
    );
  });
  it("matches room classes, floors, housekeeping, rates and Vietnamese nation names", async () => {
    expect(
      await db.room.findUnique({
        where: { number: "602" },
        include: { roomClass: true },
      }),
    ).toMatchObject({ floor: 6, roomClass: { code: "SUTAPT" } });
    expect(
      await db.room.findUnique({ where: { number: "9001" } }),
    ).toMatchObject({ isVirtual: true, floor: 0 });
    expect(
      await db.roomClass.findUnique({ where: { code: "KINDB" } }),
    ).toMatchObject({ rackRateVnd: 1090000n, stdPersons: 2 });
    expect(
      (
        await db.room.findMany({
          where: { hkStatus: "REPAIR" },
          orderBy: { number: "asc" },
        })
      ).map((r) => r.number),
    ).toEqual(["206", "307"]);
    expect(await db.room.count({ where: { hkStatus: "CLEAN" } })).toBe(42);
    expect(await db.company.count({ where: { isOta: true } })).toBe(8);
    expect(
      await db.nation.findUnique({ where: { iso3: "VNM" } }),
    ).toMatchObject({ nameVi: "Vi\u1ec7t Nam", nameEn: "Vietnam" });
  });
  it("hashes every user password with argon2 and requires password change", async () => {
    for (const user of await db.user.findMany()) {
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
      expect(await verify(user.passwordHash, seedPassword())).toBe(true);
      expect(user.mustChangePassword).toBe(true);
    }
  });
  it("continues legacy code sequences without rewinding on seed", async () => {
    const rows = await db.codeSequence.findMany();
    expect(
      Object.fromEntries(rows.map((r) => [r.prefix, r.nextValue])),
    ).toEqual({ W: 32128n, B: 2n, P: 22554n, C: 1n, PC: 2663n });
    await db.codeSequence.update({
      where: { prefix: "W" },
      data: { nextValue: { increment: 1 } },
    });
    await seed(db);
    expect(
      (await db.codeSequence.findUniqueOrThrow({ where: { prefix: "W" } }))
        .nextValue,
    ).toBe(32129n);
  });
  it("uses the same persisted enums as contracts", () => {
    for (const [contract, persisted] of [
      [ReservationRoomStatus, DbStatus],
      [HousekeepingStatus, DbHk],
      [ReservationKind, DbKind],
      [Gender, DbGender],
      [IdDocType, DbId],
    ] as const)
      expect(contract.options).toEqual(Object.values(persisted));
  });
  it("stores VND as bigint and USD as numeric(12,2)", async () => {
    const { rows } = await pool.query<{
      column_name: string;
      data_type: string;
      numeric_precision: number;
      numeric_scale: number;
    }>(
      "SELECT column_name, data_type, numeric_precision, numeric_scale FROM information_schema.columns WHERE table_schema='public' AND (column_name LIKE '%vnd' OR column_name LIKE '%usd' OR column_name IN ('amount', 'refund_amount', 'discount_amount', 'exchange_rate'))",
    );
    expect(rows.length).toBeGreaterThan(15);
    for (const column of rows) {
      if (column.column_name.endsWith("usd"))
        expect(column).toMatchObject({
          data_type: "numeric",
          numeric_precision: 12,
          numeric_scale: 2,
        });
      else expect(column.data_type).toBe("bigint");
    }
  });
});

describe("database reservation integrity", () => {
  beforeEach(async () => {
    await pool.query("TRUNCATE reservation CASCADE");
    const payment = await db.paymentMethod.findUniqueOrThrow({
      where: { code: "CASH" },
    });
    reservationId = (
      await db.reservation.create({
        data: {
          code: "TEST",
          paymentMethodId: payment.id,
          currencyCode: "VND",
        },
      })
    ).id;
  });
  const arrival = "2027-01-01T14:00:00+07:00";
  const departure = "2027-01-03T12:00:00+07:00";
  async function stay(
    status = "CONFIRMED",
    room: string | null = roomId,
    from = arrival,
    to = departure,
  ): Promise<string> {
    const result = await pool.query<{ id: string }>(
      "INSERT INTO reservation_room (id, updated_at, reservation_id, room_class_id, price_type_id, room_id, arrival_at, departure_at, status) VALUES (gen_random_uuid(), now(), $1, $2, $3, $4, $5, $6, $7) RETURNING id",
      [reservationId, roomClassId, priceTypeId, room, from, to, status],
    );
    return result.rows[0]!.id;
  }
  it.each(["TENTATIVE", "CONFIRMED", "IN_HOUSE", "CHECKED_OUT"])(
    "rejects overlapping %s with exclusion SQLSTATE 23P01",
    async (status) => {
      await stay();
      await expect(stay(status)).rejects.toMatchObject({
        code: "23P01",
        constraint: "reservation_room_no_overlap",
      });
    },
  );
  it.each(["CANCELLED", "NO_SHOW"])(
    "allows %s overlap in either insertion order",
    async (status) => {
      await stay(status);
      await stay();
      await stay(status);
    },
  );
  it("allows back-to-back stays at the exact departure instant", async () => {
    await stay();
    await stay("CONFIRMED", roomId, departure, "2027-01-04T12:00:00+07:00");
  });
  it("allows different rooms and unassigned overlapping reservations", async () => {
    await stay();
    await stay("CONFIRMED", otherRoomId);
    await stay("CONFIRMED", null);
    await stay("CONFIRMED", null);
  });
  it.each([arrival, "2026-12-31T14:00:00+07:00"])(
    "rejects departure <= arrival (%s)",
    async (to) => {
      await expect(
        stay("CONFIRMED", roomId, arrival, to),
      ).rejects.toMatchObject({
        code: "23514",
        constraint: "reservation_room_departure_after_arrival",
      });
    },
  );
  it("rejects conflicting reactivation and assignment updates", async () => {
    await stay();
    const cancelled = await stay("CANCELLED");
    await expect(
      pool.query("UPDATE reservation_room SET status='CONFIRMED' WHERE id=$1", [
        cancelled,
      ]),
    ).rejects.toMatchObject({ code: "23P01" });
    const unassigned = await stay("CONFIRMED", null);
    await expect(
      pool.query("UPDATE reservation_room SET room_id=$1 WHERE id=$2", [
        roomId,
        unassigned,
      ]),
    ).rejects.toMatchObject({ code: "23P01" });
  });
  it("retains financial records when a hard delete is attempted", async () => {
    const cashier = await db.user.findUniqueOrThrow({
      where: { username: "admin" },
    });
    const invoice = await db.invoice.create({
      data: { code: "P_TEST", reservationId, cashierId: cashier.id },
    });
    await expect(
      pool.query("DELETE FROM invoice WHERE id=$1", [invoice.id]),
    ).rejects.toMatchObject({ code: "23514" });
    await db.invoice.update({
      where: { id: invoice.id },
      data: {
        status: "CANCELLED",
        cancelledBy: cashier.id,
        cancelledAt: new Date(),
        cancelReason: "Test",
      },
    });
    expect(await db.invoice.count()).toBe(1);
  });
});
