import { createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  OneHotelSyncRun,
  OneHotelSyncStatus,
  type OneHotelBooking,
  type OneHotelSyncBatchRequest,
  type OneHotelSyncBatchResponse,
  type OneHotelSyncRunStartRequest,
  type OneHotelSyncFinishRequest,
} from "@tpn/contracts";
import { PrismaService } from "../prisma.module";
import { CodeSequenceService } from "../code-sequence.service";
import { serializeHotelDate } from "../common/serialize";
import { DAY, dayStart, validDate } from "../reservations/reservation.helpers";
import {
  canonicalJson,
  declarationInterval,
  overlaps,
} from "../portal-sync/portal-sync.helpers";

type Tx = Prisma.TransactionClient;
const runInclude = { startedByUser: { select: { fullName: true } } } as const;
const roomInclude = {
  roomNightReservationRoomIdRecords: { orderBy: { stayDate: "asc" as const } },
  reservationGuestReservationRoomIdRecords: {
    orderBy: { id: "asc" as const },
    include: { guest: true },
  },
  depositReservationRoomIdRecords: true,
  invoiceLineReservationRoomIdRecords: true,
  roomMoveReservationRoomIdRecords: true,
  paymentTransferFromReservationRoomIdRecords: true,
} as const;
const parentInclude = {
  depositReservationIdRecords: true,
  invoiceReservationIdRecords: true,
  paymentTransferToReservationIdRecords: true,
} as const;
function hash(value: unknown) {
  const normalized: unknown = JSON.parse(
    JSON.stringify(value, (key, v: unknown) =>
      ["updatedAt", "createdAt", "oneHotelHash", "oneHotelCellId"].includes(key)
        ? undefined
        : typeof v === "bigint"
          ? v.toString()
          : v,
    ),
  );
  return createHash("sha256").update(canonicalJson(normalized)).digest("hex");
}
const runJson = (
  row: Prisma.OneHotelSyncRunGetPayload<{ include: typeof runInclude }>,
) =>
  OneHotelSyncRun.parse({
    ...row,
    startedByName: row.startedByUser.fullName,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  });
class RunClosed extends ConflictException {}
@Injectable()
export class OneHotelSyncService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(CodeSequenceService) private readonly codes: CodeSequenceService,
  ) {}
  private async expire(tx: Tx) {
    await tx.oneHotelSyncRun.updateMany({
      where: {
        status: "RUNNING",
        startedAt: { lt: new Date(Date.now() - 30 * 60_000) },
      },
      data: { status: "FAILED", finishedAt: new Date(), error: "SYNC_TIMEOUT" },
    });
  }
  private async running(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<
      { status: string }[]
    >`SELECT status FROM onehotel_sync_run WHERE id=${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException();
    if (rows[0]!.status !== "RUNNING") throw new RunClosed();
    return tx.oneHotelSyncRun.findUniqueOrThrow({ where: { id } });
  }
  async start(input: OneHotelSyncRunStartRequest, user: string) {
    // The client cannot move the import boundary into historical KBTT data.
    if (
      !validDate(input.syncFrom) ||
      input.syncFrom !== serializeHotelDate(new Date())
    )
      throw new BadRequestException("syncFrom must be today's business date");
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(741118)`;
      await this.expire(tx);
      return runJson(
        await tx.oneHotelSyncRun.create({
          data: { ...input, startedBy: user, startedAt: new Date() },
          include: runInclude,
        }),
      );
    });
  }
  async status() {
    return this.db.$transaction(async (tx) => {
      await this.expire(tx);
      const last = await tx.oneHotelSyncRun.findFirst({
        orderBy: { startedAt: "desc" },
        include: runInclude,
      });
      const success = await tx.oneHotelSyncRun.findFirst({
        where: { status: "SUCCESS" },
        orderBy: { finishedAt: "desc" },
      });
      return OneHotelSyncStatus.parse({
        lastRun: last && runJson(last),
        lastSuccessAt: success?.finishedAt?.toISOString() ?? null,
        syncFrom: serializeHotelDate(new Date()),
        intervalMinutes: 60,
        activeImported: await tx.reservation.count({
          where: {
            legacyCode: { startsWith: "OH:" },
            reservationRoomReservationIdRecords: {
              some: { status: { in: ["CONFIRMED", "IN_HOUSE"] } },
            },
          },
        }),
      });
    });
  }
  async batch(
    id: string,
    input: OneHotelSyncBatchRequest,
    user: string,
  ): Promise<OneHotelSyncBatchResponse> {
    await this.db.$transaction((tx) => this.expire(tx));
    await this.db.$transaction((tx) => this.running(tx, id));
    const result: OneHotelSyncBatchResponse = {
      received: input.bookings.length,
      created: 0,
      updated: 0,
      skipped: [],
    };
    for (const booking of input.bookings) {
      const counts = await this.db.$transaction(
        async (tx) => {
          const run = await this.running(tx, id);
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(741117)`;
          // Preserve raw data and membership even when this booking fails.
          await tx.oneHotelBookingSnapshot.upsert({
            where: { reservationId: booking.reservationId },
            create: {
              reservationId: booking.reservationId,
              raw: booking,
              lastSeenRunId: id,
            },
            update: { raw: booking, lastSeenRunId: id, syncedAt: new Date() },
          });
          await tx.$executeRaw`SAVEPOINT onehotel_booking`;
          let counts: Omit<OneHotelSyncBatchResponse, "received">;
          try {
            counts = await this.ingest(tx, booking, run.syncFrom, user);
          } catch {
            await tx.$executeRaw`ROLLBACK TO SAVEPOINT onehotel_booking`;
            // Do not expose database messages containing personal data.
            counts = {
              created: 0,
              updated: 0,
              skipped: [
                { code: booking.code, roomNumber: null, reason: "INVALID" },
              ],
            };
          }
          await tx.$executeRaw`RELEASE SAVEPOINT onehotel_booking`;
          await tx.oneHotelSyncRun.update({
            where: { id },
            data: {
              seenReservationIds: run.seenReservationIds.includes(
                booking.reservationId,
              )
                ? undefined
                : { push: booking.reservationId },
              received: { increment: 1 },
              created: { increment: counts.created },
              updated: { increment: counts.updated },
              skipped: { increment: counts.skipped.length },
            },
          });
          return counts;
        },
        { timeout: 120_000 },
      );
      result.created += counts.created;
      result.updated += counts.updated;
      result.skipped.push(...counts.skipped);
    }
    return result;
  }
  private async ingest(
    tx: Tx,
    booking: OneHotelBooking,
    syncFrom: string,
    user: string,
  ) {
    const result: Omit<OneHotelSyncBatchResponse, "received"> = {
      created: 0,
      updated: 0,
      skipped: [],
    };
    const skip = (
      reason: OneHotelSyncBatchResponse["skipped"][number]["reason"],
      roomNumber: string | null = null,
    ) => result.skipped.push({ code: booking.code, roomNumber, reason });
    const sourceStatus = booking.status
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\u0111/gi, "d")
      .toLowerCase();
    if (
      !validDate(booking.arrivalDate) ||
      !validDate(booking.departureDate) ||
      booking.departureDate <= booking.arrivalDate ||
      booking.currency !== "VND" ||
      (booking.rate !== null &&
        (!Number.isSafeInteger(booking.rate) || booking.rate < 0)) ||
      /checkout|check[ -]out|huy|cancel|da tra phong/.test(sourceStatus)
    ) {
      skip("INVALID");
      return result;
    }
    if (booking.arrivalDate < syncFrom) {
      skip("BEFORE_SYNC_FROM");
      return result;
    }
    if (!booking.assignments.length) {
      skip("NO_ASSIGNMENT");
      return result;
    }
    const legacyCode = `OH:${booking.reservationId}`;
    let reservation = await tx.reservation.findUnique({
      where: { legacyCode },
      include: parentInclude,
    });
    if (reservation) {
      await tx.$queryRaw`SELECT id FROM reservation WHERE id=${reservation.id}::uuid FOR UPDATE`;
      reservation = await tx.reservation.findUniqueOrThrow({
        where: { id: reservation.id },
        include: parentInclude,
      });
    }
    const snapshot = await tx.oneHotelBookingSnapshot.findUniqueOrThrow({
      where: { reservationId: booking.reservationId },
    });
    // A staff-edited group label does not transfer ownership of other fields.
    // Compare those fields against the last sync while tracking the label separately.
    if (
      reservation &&
      snapshot.writtenHash !==
        hash({ ...reservation, groupName: snapshot.writtenGroupName })
    )
      return result;
    const existed = Boolean(reservation);
    const oldRooms = reservation
      ? await tx.reservationRoom.findMany({
          where: { reservationId: reservation.id },
          include: roomInclude,
        })
      : [];
    const company = booking.company
      ? await tx.company.findFirst({
          where: { name: { equals: booking.company, mode: "insensitive" } },
          orderBy: { id: "asc" },
        })
      : null;
    const note =
      [
        booking.note,
        booking.hasDeposit ? "Đã đặt cọc trên One Hotel (chỉ tham khảo)" : null,
        booking.company && !company ? `Công ty: ${booking.company}` : null,
      ]
        .filter(Boolean)
        .join("\n") || null;
    const isGroup = Boolean(
      booking.groupCode ||
      /^G/i.test(booking.code) ||
      booking.roomCount > 1 ||
      new Set(booking.assignments.map((a) => a.roomNumber)).size > 1,
    );
    const syncOwnsGroupName =
      !reservation?.groupName?.trim() ||
      reservation.groupName === snapshot.writtenGroupName;
    const groupName =
      isGroup && syncOwnsGroupName
        ? booking.guestName?.trim() || null
        : (reservation?.groupName ?? null);
    const parent = {
      kind: isGroup ? ("GROUP" as const) : ("INDIVIDUAL" as const),
      groupName,
      bookerName: booking.bookerName,
      companyId: company?.id ?? null,
      note,
    };
    const method = await tx.paymentMethod.findUniqueOrThrow({
      where: { code: "CASH" },
    });
    const price = await tx.priceType.findUniqueOrThrow({
      where: { code: "CB" },
    });
    const claimed = new Set<string>();
    let parentChanged = false;
    for (const assignment of booking.assignments) {
      if (
        !validDate(assignment.from) ||
        !Number.isSafeInteger(assignment.nights) ||
        assignment.nights < 1 ||
        assignment.nights > 3660
      ) {
        skip("INVALID", assignment.roomNumber);
        continue;
      }
      if (assignment.from < syncFrom) {
        skip("BEFORE_SYNC_FROM", assignment.roomNumber);
        continue;
      }
      const key = `${legacyCode}:${assignment.roomNumber}:${assignment.from}`;
      const exact = oldRooms.find(
        (r) => r.legacyCode === key && !claimed.has(r.id),
      );
      // Grid cells may share a cellId across rooms/windows; ambiguous matches must not steal an exact match.
      const matchingCells = oldRooms.filter(
        (r) =>
          r.oneHotelCellId === assignment.cellId &&
          !claimed.has(r.id) &&
          !booking.assignments.some(
            (a) => r.legacyCode === `${legacyCode}:${a.roomNumber}:${a.from}`,
          ),
      );
      const unassignedOld = oldRooms.filter(
        (r) =>
          !claimed.has(r.id) &&
          !booking.assignments.some(
            (a) => r.legacyCode === `${legacyCode}:${a.roomNumber}:${a.from}`,
          ),
      );
      const unassignedNew = booking.assignments.filter(
        (a) =>
          !oldRooms.some(
            (r) => r.legacyCode === `${legacyCode}:${a.roomNumber}:${a.from}`,
          ),
      );
      const old =
        exact ??
        (matchingCells.length === 1 &&
        booking.assignments.filter((a) => a.cellId === assignment.cellId)
          .length === 1
          ? matchingCells[0]
          : unassignedOld.length === 1 && unassignedNew.length === 1
            ? unassignedOld[0]
            : undefined);
      if (old) {
        claimed.add(old.id);
        if (!old.oneHotelHash || old.oneHotelHash !== hash(old)) continue;
      }
      const room = await tx.room.findUnique({
        where: { number: assignment.roomNumber },
      });
      if (!room) {
        skip("UNKNOWN_ROOM", assignment.roomNumber);
        continue;
      }
      await tx.$queryRaw`SELECT id FROM room WHERE id=${room.id}::uuid FOR UPDATE`;
      const arrivalAt = dayStart(assignment.from);
      const departureAt = new Date(
        arrivalAt.getTime() + assignment.nights * DAY,
      );
      const interval = declarationInterval({
        arrivalAt,
        departedAt: departureAt,
        expectedDepartureAt: null,
      });
      const candidates = await tx.reservationRoom.findMany({
        where: {
          roomId: room.id,
          id: { not: old?.id },
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
        },
        include: { reservation: true },
      });
      const conflicts = candidates.filter((c) =>
        overlaps(
          interval,
          declarationInterval({
            arrivalAt: c.arrivalAt,
            departedAt: c.departureAt,
            expectedDepartureAt: null,
          }),
        ),
      );
      if (conflicts.length) {
        skip(
          conflicts.some((c) => c.reservation.legacyCode?.startsWith("KBTT:"))
            ? "KBTT_CONFLICT"
            : "ROOM_CONFLICT",
          assignment.roomNumber,
        );
        continue;
      }
      if (!reservation) {
        let code = booking.code;
        while (await tx.reservation.findUnique({ where: { code } }))
          code = await this.codes.next(isGroup ? "B" : "W", tx);
        reservation = await tx.reservation.create({
          data: {
            ...parent,
            legacyCode,
            code,
            groupCode: booking.groupCode,
            currencyCode: "VND",
            paymentMethodId: method.id,
            confirmed: true,
            createdBy: user,
          },
          include: parentInclude,
        });
        // Imported display codes share W/B counters with manual bookings.
        // Reserve the numeric range so the next normal booking cannot collide.
        const sequenceCode = /^([WB])([0-9]{6})$/.exec(code);
        if (sequenceCode) {
          const value = BigInt(sequenceCode[2]!);
          await tx.$executeRaw`UPDATE code_sequence SET next_value = ${value + 1n}, updated_at = now() WHERE prefix = ${sequenceCode[1]!} AND next_value <= ${value}`;
        }
        result.created++;
      } else if (
        !parentChanged &&
        hash({
          kind: reservation.kind,
          groupName: reservation.groupName,
          bookerName: reservation.bookerName,
          companyId: reservation.companyId,
          note: reservation.note,
        }) !== hash(parent)
      ) {
        reservation = await tx.reservation.update({
          where: { id: reservation.id },
          data: parent,
          include: parentInclude,
        });
        parentChanged = true;
      }
      const status = /(?:^|\s)bg-(?:purple|blue)(?:$|\s)/.test(
        assignment.statusClass,
      )
        ? ("IN_HOUSE" as const)
        : ("CONFIRMED" as const);
      const data = {
        legacyCode: key,
        oneHotelCellId: assignment.cellId,
        arrivalAt,
        departureAt,
        roomId: room.id,
        roomClassId: room.roomClassId,
        fixedPrice: true,
        status,
        checkedInAt: status === "IN_HOUSE" ? arrivalAt : null,
        cancelledAt: null,
        cancelledBy: null,
        cancelReason: null,
      };
      const rate = BigInt(booking.rate ?? 0);
      const unchanged =
        old &&
        Object.entries(data).every(
          ([k, v]) => String(old[k as keyof typeof data]) === String(v),
        ) &&
        old.roomNightReservationRoomIdRecords.length === assignment.nights &&
        old.roomNightReservationRoomIdRecords.every((n) => n.priceVnd === rate);
      if (unchanged) continue;
      const stay = old
        ? await tx.reservationRoom.update({ where: { id: old.id }, data })
        : await tx.reservationRoom.create({
            data: {
              ...data,
              reservationId: reservation.id,
              priceTypeId: price.id,
              createdBy: user,
            },
          });
      // Untouched imported nights have no financial references. Never remove financial records.
      await tx.roomNight.deleteMany({ where: { reservationRoomId: stay.id } });
      for (let n = 0; n < assignment.nights; n++) {
        const date = serializeHotelDate(
          new Date(arrivalAt.getTime() + n * DAY),
        );
        await tx.roomNight.create({
          data: {
            reservationRoomId: stay.id,
            stayDate: new Date(date),
            priceVnd: rate,
            source: "MANUAL",
            createdBy: user,
          },
        });
      }
      if (booking.guestName?.trim()) {
        const guest = await tx.guest.upsert({
          where: { legacyCode },
          create: {
            legacyCode,
            fullName: booking.guestName.trim(),
            createdBy: user,
          },
          update: {},
        });
        await tx.reservationGuest.upsert({
          where: {
            reservationRoomId_guestId: {
              reservationRoomId: stay.id,
              guestId: guest.id,
            },
          },
          create: {
            reservationRoomId: stay.id,
            guestId: guest.id,
            isRepresentative: true,
            createdBy: user,
          },
          update: {},
        });
      }
      await this.refreshRoomHash(tx, stay.id);
      if (existed) result.updated = 1;
    }
    // Reconcile assignments removed at source only for a complete, valid booking.
    if (!result.skipped.length)
      for (const old of oldRooms) {
        if (
          !claimed.has(old.id) &&
          old.status === "CONFIRMED" &&
          old.oneHotelHash === hash(old) &&
          serializeHotelDate(old.arrivalAt) >= syncFrom
        ) {
          await tx.reservationRoom.update({
            where: { id: old.id },
            data: {
              status: "CANCELLED",
              cancelledAt: new Date(),
              cancelledBy: user,
              cancelReason: "Không còn trên One Hotel",
            },
          });
          await this.refreshRoomHash(tx, old.id);
          result.updated = 1;
        }
      }
    if (parentChanged && !result.updated) result.updated = 1;
    if (reservation)
      await tx.oneHotelBookingSnapshot.update({
        where: { reservationId: booking.reservationId },
        data: {
          localReservationId: reservation.id,
          writtenHash: hash({
            ...reservation,
            groupName: syncOwnsGroupName
              ? reservation.groupName
              : snapshot.writtenGroupName,
          }),
          writtenGroupName: syncOwnsGroupName
            ? reservation.groupName
            : snapshot.writtenGroupName,
        },
      });
    return result;
  }
  private async refreshRoomHash(tx: Tx, id: string) {
    const row = await tx.reservationRoom.findUniqueOrThrow({
      where: { id },
      include: roomInclude,
    });
    await tx.reservationRoom.update({
      where: { id },
      data: { oneHotelHash: hash(row) },
    });
  }
  async finish(id: string, input: OneHotelSyncFinishRequest) {
    await this.db.$transaction((tx) => this.expire(tx));
    return this.db.$transaction(
      async (tx) => {
        const run = await this.running(tx, id);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(741117)`;
        let cancelled = 0;
        if (input.status === "SUCCESS" && input.complete) {
          const missing = await tx.oneHotelBookingSnapshot.findMany({
            where: {
              reservationId: { notIn: run.seenReservationIds },
              localReservationId: { not: null },
              syncedAt: { lte: run.startedAt },
            },
            include: { localReservation: { include: parentInclude } },
          });
          for (const snapshot of missing) {
            await tx.$queryRaw`SELECT id FROM reservation WHERE id=${snapshot.localReservationId}::uuid FOR UPDATE`;
            const reservation = await tx.reservation.findUniqueOrThrow({
              where: { id: snapshot.localReservationId! },
              include: parentInclude,
            });
            if (snapshot.writtenHash !== hash(reservation)) continue;
            const rooms = await tx.reservationRoom.findMany({
              where: { reservationId: reservation.id },
              include: roomInclude,
            });
            let changed = false;
            for (const room of rooms) {
              if (
                room.legacyCode?.startsWith("OH:") &&
                room.status === "CONFIRMED" &&
                serializeHotelDate(room.arrivalAt) >= run.syncFrom &&
                room.oneHotelHash === hash(room)
              ) {
                await tx.reservationRoom.update({
                  where: { id: room.id },
                  data: {
                    status: "CANCELLED",
                    cancelledAt: new Date(),
                    cancelledBy: run.startedBy,
                    cancelReason: "Không còn trên One Hotel",
                  },
                });
                await this.refreshRoomHash(tx, room.id);
                changed = true;
              }
            }
            if (changed) cancelled++;
          }
        }
        return runJson(
          await tx.oneHotelSyncRun.update({
            where: { id },
            data: {
              status: input.status,
              error: input.error ?? null,
              finishedAt: new Date(),
              cancelled,
            },
            include: runInclude,
          }),
        );
      },
      { timeout: 120_000 },
    );
  }
}
