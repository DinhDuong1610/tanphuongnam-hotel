import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type PortalDeclaration } from "@prisma/client";
import {
  PortalSyncRun,
  PortalSyncStatus,
  PortalDeclarationPage,
  type PortalSyncBatchRequest,
  type PortalSyncFinishRequest,
  type PortalDeclarationQuery,
  type PortalSyncRunStartRequest,
  type PortalSyncBatchResponse,
} from "@tpn/contracts";
import { PrismaService } from "../prisma.module";
import { CodeSequenceService } from "../code-sequence.service";
import { FinanceService } from "../finance/finance.service";
import { PricingService } from "../pricing/pricing.service";
import { serializeHotelDate } from "../common/serialize";
import { DAY, dayStart, validDate } from "../reservations/reservation.helpers";
import { canonicalJson, groupKey, normalize } from "./portal-sync.helpers";

type Tx = Prisma.TransactionClient;
type Normalized = ReturnType<typeof normalize>;
const runInclude = { startedByUser: { select: { fullName: true } } } as const;
const runJson = (
  row: Prisma.PortalSyncRunGetPayload<{ include: typeof runInclude }>,
) =>
  PortalSyncRun.parse({
    ...row,
    startedByName: row.startedByUser.fullName,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  });
@Injectable()
export class PortalSyncService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(CodeSequenceService) private readonly codes: CodeSequenceService,
    @Inject(PricingService) private readonly pricing: PricingService,
    @Inject(FinanceService) private readonly finance: FinanceService,
  ) {}

  async start(input: PortalSyncRunStartRequest, user: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(741116)`;
      await tx.portalSyncRun.updateMany({
        where: {
          status: "RUNNING",
          startedAt: { lt: new Date(Date.now() - 30 * 60_000) },
        },
        data: {
          status: "FAILED",
          finishedAt: new Date(),
          error: "SYNC_TIMEOUT",
        },
      });
      return runJson(
        await tx.portalSyncRun.create({
          data: {
            trigger: input.trigger,
            startedBy: user,
            startedAt: new Date(),
          },
          include: runInclude,
        }),
      );
    });
  }
  private async running(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<
      { status: string }[]
    >`SELECT status FROM portal_sync_run WHERE id=${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException();
    if (rows[0]!.status !== "RUNNING") throw new ConflictException();
  }
  async finish(id: string, input: PortalSyncFinishRequest) {
    return this.db.$transaction(async (tx) => {
      await this.running(tx, id);
      return runJson(
        await tx.portalSyncRun.update({
          where: { id },
          data: {
            status: input.status,
            error: input.error ?? null,
            finishedAt: new Date(),
          },
          include: runInclude,
        }),
      );
    });
  }
  async status() {
    return this.db.$transaction(
      async (tx) => {
        const last = await tx.portalSyncRun.findFirst({
          orderBy: { startedAt: "desc" },
          include: runInclude,
        });
        const success = await tx.portalSyncRun.findFirst({
          where: { status: "SUCCESS" },
          orderBy: { finishedAt: "desc" },
        });
        const date = success?.finishedAt;
        return PortalSyncStatus.parse({
          lastRun: last && runJson(last),
          lastSuccessAt: date?.toISOString() ?? null,
          fetchFrom: date
            ? serializeHotelDate(new Date(date.getTime() - 3 * DAY))
            : "2025-01-01",
          intervalMinutes: 60,
          counts: {
            VN: await tx.portalDeclaration.count({ where: { kind: "VN" } }),
            FOREIGN: await tx.portalDeclaration.count({
              where: { kind: "FOREIGN" },
            }),
          },
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async list(q: PortalDeclarationQuery) {
    if (
      (q.from && !validDate(q.from)) ||
      (q.to && !validDate(q.to)) ||
      (q.from && q.to && q.from > q.to)
    )
      throw new BadRequestException("Invalid range");
    const where: Prisma.PortalDeclarationWhereInput = {
      kind: q.kind,
      roomNumber: q.room,
      arrivalAt: {
        ...(q.from && { gte: dayStart(q.from) }),
        ...(q.to && { lt: new Date(dayStart(q.to).getTime() + DAY) }),
      },
      ...(q.q && {
        OR: [
          { fullName: { contains: q.q, mode: "insensitive" } },
          { documentNumber: { contains: q.q, mode: "insensitive" } },
        ],
      }),
      ...(q.stayStatus && {
        reservationGuest: { reservationRoom: { status: q.stayStatus } },
      }),
    };
    return this.db.$transaction(
      async (tx) => {
        const rows = await tx.portalDeclaration.findMany({
          where,
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          orderBy: [{ arrivalAt: "desc" }, { id: "asc" }],
          include: {
            reservationGuest: {
              include: { reservationRoom: { include: { reservation: true } } },
            },
          },
        });
        return PortalDeclarationPage.parse({
          items: rows.map((row) => ({
            ...row,
            dob: row.dob?.toISOString().slice(0, 10) ?? null,
            arrivalAt: row.arrivalAt?.toISOString() ?? null,
            expectedDepartureAt: row.expectedDepartureAt?.toISOString() ?? null,
            departedAt: row.departedAt?.toISOString() ?? null,
            registeredAt: row.registeredAt?.toISOString() ?? null,
            syncedAt: row.syncedAt.toISOString(),
            reservationId:
              row.reservationGuest?.reservationRoom.reservationId ?? null,
            reservationCode:
              row.reservationGuest?.reservationRoom.reservation.code ?? null,
          })),
          total: await tx.portalDeclaration.count({ where }),
          page: q.page,
          pageSize: q.pageSize,
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async batch(
    id: string,
    input: PortalSyncBatchRequest,
    user: string,
  ): Promise<PortalSyncBatchResponse> {
    // Validate run even for an empty/all-skipped batch.
    await this.db.$transaction((tx) => this.running(tx, id));
    const result: PortalSyncBatchResponse = {
      received: input.rows.length,
      created: 0,
      updated: 0,
      staysCreated: 0,
      skipped: [],
    };
    const groups = new Map<string, Normalized[]>();
    const rooms = new Set(
      (await this.db.room.findMany({ select: { number: true } })).map(
        (r) => r.number,
      ),
    );
    for (const raw of input.rows) {
      const row = normalize(input.kind, raw);
      const invalidDate = [
        [raw.ngayDenCslt, row.arrivalAt],
        [raw.ngayDiDuKien, row.expectedDepartureAt],
        [raw.ngayDiCslt, row.departedAt],
        [raw.regDate, row.registeredAt],
        [raw.lastUpdate, row.portalLastUpdate],
        [raw.ngayThangNamSinh, row.dob],
      ].some(([value, date]) => value && !date);
      const reason =
        !row.roomNumber || !rooms.has(row.roomNumber)
          ? "UNKNOWN_ROOM"
          : !row.arrivalAt || invalidDate
            ? "INVALID_DATE"
            : !row.fullName
              ? "INVALID_NAME"
              : (row.departedAt && row.departedAt < row.arrivalAt) ||
                  (!row.departedAt &&
                    row.expectedDepartureAt &&
                    row.expectedDepartureAt < row.arrivalAt)
                ? "INVALID_INTERVAL"
                : null;
      if (reason) {
        result.skipped.push({ portalId: row.portalId, reason });
        continue;
      }
      const key = groupKey(row.roomNumber!, row.arrivalAt!);
      groups.set(key, [...(groups.get(key) ?? []), row]);
    }
    // Each group and its counters commit together, so a later failed group can be retried safely.
    for (const [key, rows] of [...groups].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const counts = await this.db.$transaction(
        async (tx) => {
          await this.running(tx, id);
          // Serialize groups across runs, including guest matching and finance updates.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(741117)`;
          let created = 0,
            updated = 0;
          for (const row of rows) {
            const where = {
              kind_portalId: { kind: row.kind, portalId: row.portalId },
            };
            const old = await tx.portalDeclaration.findUnique({ where });
            if (
              old?.portalLastUpdate &&
              (!row.portalLastUpdate ||
                row.portalLastUpdate < old.portalLastUpdate)
            )
              continue;
            if (
              old?.reservationGuestId &&
              (old.roomNumber !== row.roomNumber ||
                (old.arrivalAt &&
                  groupKey(old.roomNumber!, old.arrivalAt) !== key))
            )
              throw new ConflictException("KBTT group changed");
            if (!old) {
              await tx.portalDeclaration.create({ data: row });
              created++;
            } else {
              if (canonicalJson(old.raw) !== canonicalJson(row.raw)) updated++;
              await tx.portalDeclaration.update({
                where,
                data: { ...row, syncedAt: new Date() },
              });
            }
          }
          const staysCreated = await this.build(
            tx,
            key,
            rows[0]!.roomNumber!,
            rows[0]!.arrivalAt!,
            user,
          );
          await tx.portalSyncRun.update({
            where: { id },
            data: {
              received: { increment: rows.length },
              created: { increment: created },
              updated: { increment: updated },
              staysCreated: { increment: staysCreated },
            },
          });
          return { created, updated, staysCreated };
        },
        { timeout: 120_000 },
      );
      result.created += counts.created;
      result.updated += counts.updated;
      result.staysCreated += counts.staysCreated;
    }
    if (result.skipped.length)
      await this.db.$transaction(async (tx) => {
        await this.running(tx, id);
        await tx.portalSyncRun.update({
          where: { id },
          data: {
            received: { increment: result.skipped.length },
            skipped: { increment: result.skipped.length },
          },
        });
      });
    return result;
  }
  private identity(row: PortalDeclaration): Prisma.GuestWhereInput {
    return {
      OR: [
        ...(row.documentNumber ? [{ idNumber: row.documentNumber }] : []),
        {
          fullName: { equals: row.fullName, mode: "insensitive" },
          dob: row.dob,
        },
      ],
    };
  }
  private async guest(tx: Tx, row: PortalDeclaration, user: string) {
    // Prefer document+dob, then name+dob; source key also protects guests with incomplete identities.
    const legacyCode = `KBTT:${row.kind}:${row.portalId}`;
    let guest = row.documentNumber
      ? await tx.guest.findFirst({
          where: { idNumber: row.documentNumber, dob: row.dob },
          orderBy: { createdAt: "asc" },
        })
      : null;
    guest ??= await tx.guest.findFirst({
      where: {
        fullName: { equals: row.fullName, mode: "insensitive" },
        dob: row.dob,
      },
      orderBy: { createdAt: "asc" },
    });
    guest ??= await tx.guest.findUnique({ where: { legacyCode } });
    const nation =
      row.nationalityIso3 &&
      (await tx.nation.findUnique({ where: { iso3: row.nationalityIso3 } }));
    const data = {
      fullName: row.fullName,
      dob: row.dob,
      gender: row.gender,
      idType: row.documentType,
      idNumber: row.documentNumber,
      phone: row.phone,
      addressLine: row.addressLine,
      nationalityIso3: nation ? row.nationalityIso3 : null,
    };
    if (!guest)
      return tx.guest.create({
        data: { ...data, legacyCode, createdBy: user },
      });
    const empty = Object.fromEntries(
      Object.entries(data).filter(
        ([k, v]) => v != null && !guest![k as keyof typeof data],
      ),
    );
    return tx.guest.update({ where: { id: guest.id }, data: empty });
  }
  private async build(
    tx: Tx,
    key: string,
    number: string,
    arrival: Date,
    user: string,
  ) {
    const start = dayStart(serializeHotelDate(arrival)),
      end = new Date(start.getTime() + DAY);
    const members = await tx.portalDeclaration.findMany({
      where: { roomNumber: number, arrivalAt: { gte: start, lt: end } },
      orderBy: [
        { registeredAt: { sort: "asc", nulls: "last" } },
        { portalId: "asc" },
      ],
    });
    const room = await tx.room.findUniqueOrThrow({
      where: { number },
      include: { roomClass: true },
    });
    const method = await tx.paymentMethod.findUniqueOrThrow({
      where: { code: "CASH" },
    });
    const price = await tx.priceType.findUniqueOrThrow({
      where: { code: "CB" },
    });
    const arrivalAt = new Date(
      Math.min(...members.map((m) => m.arrivalAt!.getTime())),
    );
    const departed = members.every((m) => m.departedAt)
      ? new Date(Math.max(...members.map((m) => m.departedAt!.getTime())))
      : null;
    const expected = members
      .filter((m) => !m.departedAt && m.expectedDepartureAt)
      .map((m) => m.expectedDepartureAt!.getTime());
    const departureAt =
      departed ??
      new Date(
        expected.length ? Math.max(...expected) : arrivalAt.getTime() + DAY,
      );
    let stay = await tx.reservationRoom.findFirst({
      where: { reservation: { legacyCode: key } },
    });
    if (!stay) {
      const attached = members.find((m) => m.reservationGuestId);
      if (attached)
        stay = (
          await tx.reservationGuest.findUniqueOrThrow({
            where: { id: attached.reservationGuestId! },
            include: { reservationRoom: true },
          })
        ).reservationRoom;
    }
    if (!stay)
      stay = await tx.reservationRoom.findFirst({
        where: {
          roomId: room.id,
          arrivalAt: { lt: end },
          departureAt: { gt: start },
          status: { notIn: ["CANCELLED", "NO_SHOW"] },
          reservationGuestReservationRoomIdRecords: {
            some: { guest: { OR: members.map((m) => this.identity(m)) } },
          },
        },
        orderBy: { arrivalAt: "asc" },
      });
    let created = 0;
    if (!stay) {
      const reservation = await tx.reservation.create({
        data: {
          legacyCode: key,
          code: await this.codes.next("W", tx),
          kind: "INDIVIDUAL",
          bookerName: members[0]!.fullName,
          paymentMethodId: method.id,
          currencyCode: "VND",
          createdBy: user,
        },
      });
      stay = await tx.reservationRoom.create({
        data: {
          reservationId: reservation.id,
          legacyCode: key,
          roomId: room.id,
          roomClassId: room.roomClassId,
          priceTypeId: price.id,
          arrivalAt,
          departureAt,
          createdBy: user,
        },
      });
      created = 1;
    }
    const own =
      (
        await tx.reservation.findUniqueOrThrow({
          where: { id: stay.reservationId },
        })
      ).legacyCode === key;
    const registrationByGuest = new Map<string, Date | null>();
    for (const member of members) {
      const guest = await this.guest(tx, member, user);
      const rg = await tx.reservationGuest.upsert({
        where: {
          reservationRoomId_guestId: {
            reservationRoomId: stay.id,
            guestId: guest.id,
          },
        },
        create: {
          reservationRoomId: stay.id,
          guestId: guest.id,
          createdBy: user,
        },
        update: {},
      });
      const declaration = await tx.residenceDeclaration.findFirst({
        where: { reservationGuestId: rg.id },
        orderBy: { createdAt: "asc" },
      });
      if (!registrationByGuest.has(rg.id))
        registrationByGuest.set(rg.id, member.registeredAt);
      const declared = {
        status: "DECLARED" as const,
        declaredAt: registrationByGuest.get(rg.id),
        declaredBy: user,
      };
      if (declaration)
        await tx.residenceDeclaration.update({
          where: { id: declaration.id },
          data: declared,
        });
      else
        await tx.residenceDeclaration.create({
          data: { ...declared, reservationGuestId: rg.id, createdBy: user },
        });
      await tx.portalDeclaration.update({
        where: { id: member.id },
        data: { guestId: guest.id, reservationGuestId: rg.id },
      });
    }
    if (!own) return created; // Front-desk stays retain their status, pricing, representative and payments.
    const first = members[0]!;
    await tx.reservationGuest.updateMany({
      where: { reservationRoomId: stay.id },
      data: { isRepresentative: false },
    });
    const representative = await tx.portalDeclaration.findUniqueOrThrow({
      where: { id: first.id },
    });
    await tx.reservationGuest.update({
      where: { id: representative.reservationGuestId! },
      data: { isRepresentative: true },
    });
    stay = await tx.reservationRoom.update({
      where: { id: stay.id },
      data: {
        arrivalAt,
        departureAt,
        checkedInAt: arrivalAt,
        checkedOutAt: departed,
        status: departed ? "CHECKED_OUT" : "IN_HOUSE",
        adults: members.length,
      },
    });
    const quote = this.pricing.calculate({
      roomClass: {
        rackRateVnd: room.roomClass.rackRateVnd,
        rackRateUsd: room.roomClass.rackRateUsd.toFixed(2),
      },
      arrivalAt,
      departureAt,
    });
    await this.finance.retirePortalNights(
      tx,
      stay.id,
      quote.nights.map((n) => new Date(n.stayDate)),
    );
    for (const night of quote.nights)
      await tx.roomNight.upsert({
        where: {
          reservationRoomId_stayDate: {
            reservationRoomId: stay.id,
            stayDate: new Date(night.stayDate),
          },
        },
        create: {
          reservationRoomId: stay.id,
          stayDate: new Date(night.stayDate),
          priceVnd: night.priceVnd,
          priceUsd: night.priceUsd,
          source: night.source,
          createdBy: user,
        },
        update: { priceVnd: night.priceVnd, priceUsd: night.priceUsd },
      });
    await this.finance.settlePortal(tx, stay, departed, user, method.id);
    await tx.reservation.update({
      where: { id: stay.reservationId },
      data: { bookerName: first.fullName },
    });
    return created;
  }
}
