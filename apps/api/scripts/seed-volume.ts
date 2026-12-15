import "dotenv/config";
import { createHash } from "node:crypto";
import { createDatabase } from "../src/database";
import { seed } from "../prisma/seed";

const id = (kind: string, n: number) => {
  const hex = createHash("sha256").update(`BE13-v1-${kind}-${n}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/** Deterministic IDs + per-batch transactions make interrupted runs resumable. */
export async function seedVolume(url: string, count = 20_000) {
  if (
    process.env.NODE_ENV === "production" ||
    new URL(url).pathname !== "/tpn_perf"
  )
    throw new Error(
      "Volume seed only supports the separate development database tpn_perf",
    );
  if (!Number.isInteger(count) || count < 1 || count > 20_000)
    throw new Error("Invalid volume count");
  const db = createDatabase(url);
  try {
    await seed(db);
    const rooms = await db.room.findMany({
      where: { isVirtual: false },
      orderBy: { number: "asc" },
      include: { roomClass: true },
    });
    const payment = await db.paymentMethod.findFirstOrThrow();
    const price = await db.priceType.findUniqueOrThrow({
      where: { code: "CB" },
    });
    const user = await db.user.findUniqueOrThrow({
      where: { username: "admin" },
    });
    // 20 arrivals/day, two nights, 42 physical rooms; deterministic gaps span three years.
    // Twenty additional confirmed arrivals exercise the operational stay list.
    const start = Date.parse("2024-01-01T07:00:00Z");
    for (let offset = 0; offset < count + 20; offset += 250) {
      await db.$transaction(
        async (tx) => {
          const reservations = [],
            stays = [],
            guests = [],
            links = [],
            nights = [];
          const invoices = [],
            lines = [],
            deposits = [],
            applied = [],
            payments = [];
          for (let n = offset; n < Math.min(offset + 250, count + 20); n++) {
            const day = Math.floor((Math.floor(n / 20) * 1095) / 1000);
            const arrivalAt = new Date(start + day * 86400000);
            const departureAt = new Date(
              arrivalAt.getTime() + 2 * 86400000 - 7200000,
            );
            // Day-based assignment prevents collision even at variable arrival gaps.
            const room = rooms[(day % 2) * 20 + (n % 20)]!;
            const rate = room.roomClass.rackRateVnd;
            const total = rate * 2n,
              deposit = rate;
            const reservationId = id("booking", n),
              stayId = id("stay", n),
              invoiceId = id("invoice", n),
              depositId = id("deposit", n);
            reservations.push({
              id: reservationId,
              code: `PERF-W${n.toString().padStart(6, "0")}`,
              bookerName: `Volume Guest ${n}`,
              confirmed: true,
              currencyCode: "VND",
              paymentMethodId: payment.id,
              createdAt: arrivalAt,
              createdBy: user.id,
            });
            stays.push({
              id: stayId,
              reservationId,
              roomId: room.id,
              roomClassId: room.roomClassId,
              priceTypeId: price.id,
              arrivalAt,
              departureAt,
              checkedInAt: n < count ? arrivalAt : null,
              checkedOutAt: n < count ? departureAt : null,
              status:
                n < count ? ("CHECKED_OUT" as const) : ("CONFIRMED" as const),
              adults: 2,
              createdBy: user.id,
            });
            guests.push({
              id: id("guest", n),
              fullName: `Volume Guest ${n}`,
              nationalityIso3: "VNM",
              phone: `090${n.toString().padStart(7, "0")}`,
              gender: "MALE" as const,
              dob: new Date("1990-01-01"),
              createdBy: user.id,
            });
            links.push({
              id: id("link", n),
              reservationRoomId: stayId,
              guestId: id("guest", n),
              isRepresentative: true,
            });
            deposits.push({
              id: depositId,
              code: `PERF-P${n}`,
              reservationId,
              reservationRoomId: stayId,
              amount: deposit,
              currencyCode: "VND",
              paymentMethodId: payment.id,
              cashierId: user.id,
              receivedAt: arrivalAt,
              status: n < count ? ("APPLIED" as const) : ("ACTIVE" as const),
              createdBy: user.id,
            });
            if (n < count)
              invoices.push({
                id: invoiceId,
                code: `PERF-C${n}`,
                reservationId,
                cashierId: user.id,
                paidAt: departureAt,
                createdBy: user.id,
              });
            if (n < count)
              applied.push({
                id: id("applied", n),
                invoiceId,
                depositId,
                appliedVnd: deposit,
              });
            if (n < count)
              payments.push({
                id: id("payment", n),
                invoiceId,
                amount: total - deposit,
                amountVnd: total - deposit,
                currencyCode: "VND",
                paymentMethodId: payment.id,
              });
            for (let d = 0; d < 2; d++) {
              const nightId = id("night", n * 2 + d);
              nights.push({
                id: nightId,
                reservationRoomId: stayId,
                stayDate: new Date(arrivalAt.getTime() + d * 86400000),
                priceVnd: rate,
              });
              if (n < count)
                lines.push({
                  id: id("line", n * 2 + d),
                  invoiceId,
                  reservationRoomId: stayId,
                  roomNightId: nightId,
                  description: "Room night",
                  amountVnd: rate,
                });
            }
          }
          await tx.reservation.createMany({
            data: reservations,
            skipDuplicates: true,
          });
          await tx.reservationRoom.createMany({
            data: stays,
            skipDuplicates: true,
          });
          await tx.guest.createMany({ data: guests, skipDuplicates: true });
          await tx.reservationGuest.createMany({
            data: links,
            skipDuplicates: true,
          });
          await tx.roomNight.createMany({ data: nights, skipDuplicates: true });
          await tx.deposit.createMany({ data: deposits, skipDuplicates: true });
          await tx.invoice.createMany({ data: invoices, skipDuplicates: true });
          await tx.invoiceLine.createMany({
            data: lines,
            skipDuplicates: true,
          });
          await tx.invoiceDeposit.createMany({
            data: applied,
            skipDuplicates: true,
          });
          await tx.invoicePayment.createMany({
            data: payments,
            skipDuplicates: true,
          });
        },
        { timeout: 60_000 },
      );
      console.info(
        `Volume seed: ${Math.min(offset + 250, count + 20)}/${count + 20}`,
      );
    }
    await db.$executeRawUnsafe("ANALYZE");
    console.info(
      `Bookings=${await db.reservation.count()} guests=${await db.guest.count()} invoices=${await db.invoice.count()} deposits=${await db.deposit.count()}`,
    );
  } finally {
    await db.$disconnect();
  }
}
if (require.main === module)
  seedVolume(process.env.DATABASE_URL ?? "").catch(() => {
    console.error(
      "Volume seed failed; verify tpn_perf connectivity and migrations",
    );
    process.exitCode = 1;
  });
