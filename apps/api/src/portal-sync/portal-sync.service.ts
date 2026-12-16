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
import { BusinessRuleException } from "../common/errors";
import { PrismaService } from "../prisma.module";
import { CodeSequenceService } from "../code-sequence.service";
import { FinanceService } from "../finance/finance.service";
import { PricingService } from "../pricing/pricing.service";
import { serializeHotelDate } from "../common/serialize";
import { DAY, dayStart, validDate } from "../reservations/reservation.helpers";
import {
  canonicalJson,
  declarationInterval,
  partyInterval,
  sameParty,
  nightDate,
  groupFailureReason,
  groupKey,
  intervalGroups,
  normalize,
  overlaps,
} from "./portal-sync.helpers";

class RunNotRunningException extends ConflictException {}
class PortalGroupException extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}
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
    if (rows[0]!.status !== "RUNNING") throw new RunNotRunningException();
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
    const accepted: Normalized[] = [];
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
            ? "INVALID_DATES"
            : !row.fullName
              ? "INVALID_NAME"
              : (row.departedAt && row.departedAt < row.arrivalAt) ||
                  (!row.departedAt &&
                    row.expectedDepartureAt &&
                    row.expectedDepartureAt < row.arrivalAt)
                ? "INVALID_DATES"
                : null;
      if (reason) {
        result.skipped.push({ portalId: row.portalId, reason });
        continue;
      }
      accepted.push(row);
    }
    let unaccountedSkipped = result.skipped.length;
    for (const rows of intervalGroups(accepted)) {
      try {
        const counts = await this.db.$transaction(
          async (tx) => {
            await this.running(tx, id);
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(741117)`;
            let created = 0,
              updated = 0;
            const activePortalIds: string[] = [];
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
              activePortalIds.push(row.portalId);
              if (old?.reservationGuestId && old.roomNumber !== row.roomNumber)
                throw new PortalGroupException("GROUP_CHANGED");
              if (!old) {
                await tx.portalDeclaration.create({ data: row });
                created++;
              } else {
                if (canonicalJson(old.raw) !== canonicalJson(row.raw))
                  updated++;
                await tx.portalDeclaration.update({
                  where,
                  data: { ...row, syncedAt: new Date() },
                });
              }
            }
            const declarations = await tx.portalDeclaration.findMany({
              where: {
                kind: input.kind,
                portalId: { in: activePortalIds },
              },
            });
            const built = declarations.length
              ? await this.build(tx, declarations, user)
              : { staysCreated: 0, reason: null };
            await tx.portalSyncRun.update({
              where: { id },
              data: {
                received: { increment: rows.length },
                created: { increment: created },
                updated: { increment: updated },
                staysCreated: { increment: built.staysCreated },
                skipped: { increment: built.reason ? rows.length : 0 },
              },
            });
            return { created, updated, ...built };
          },
          { timeout: 120_000 },
        );
        result.created += counts.created; // declaration count, not stay count
        result.updated += counts.updated;
        result.staysCreated += counts.staysCreated;
        if (counts.reason)
          result.skipped.push(
            ...rows.map((row) => ({
              portalId: row.portalId,
              reason: counts.reason!,
            })),
          );
      } catch (error) {
        if (
          error instanceof RunNotRunningException ||
          error instanceof NotFoundException
        )
          throw error;
        const reason =
          error instanceof PortalGroupException
            ? error.reason
            : (groupFailureReason(error) ??
              (error instanceof ConflictException ||
              error instanceof BusinessRuleException
                ? "GROUP_CONFLICT"
                : null));
        if (!reason) throw error; // connection errors, timeouts and programming failures are not row rejections.
        result.skipped.push(
          ...rows.map((row) => ({ portalId: row.portalId, reason })),
        );
        unaccountedSkipped += rows.length;
      }
    }
    if (unaccountedSkipped)
      await this.db.$transaction(async (tx) => {
        await this.running(tx, id);
        await tx.portalSyncRun.update({
          where: { id },
          data: {
            received: { increment: unaccountedSkipped },
            skipped: { increment: unaccountedSkipped },
          },
        });
      });
    return result;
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
  private async build(tx: Tx, incoming: PortalDeclaration[], user: string) {
    const number = incoming[0]!.roomNumber!;
    const room = await tx.room.findUniqueOrThrow({
      where: { number },
      include: { roomClass: true },
    });
    let candidates = await tx.reservationRoom.findMany({
      where: { roomId: room.id, status: { notIn: ["CANCELLED", "NO_SHOW"] } },
      include: { reservation: true },
      orderBy: [{ arrivalAt: "asc" }, { id: "asc" }],
    });
    // Use hotel-night ordinals for stored/manual stays, exactly as for declarations.
    const intervalOfStay = (stay: (typeof candidates)[number]) =>
      declarationInterval({
        arrivalAt: stay.arrivalAt,
        departedAt: stay.departureAt,
        expectedDepartureAt: null,
      });
    const incomingIntervals = incoming.map(declarationInterval);
    // KBTT takes precedence over imported One Hotel rooms, including checked-in ones.
    const superseded = candidates.filter(
      (stay) =>
        stay.legacyCode?.startsWith("OH:") &&
        incomingIntervals.some((i) => overlaps(i, intervalOfStay(stay))),
    );
    if (superseded.length) {
      await tx.reservationRoom.updateMany({
        where: { id: { in: superseded.map((s) => s.id) } },
        data: {
          status: "CANCELLED",
          cancelReason: "Thay bởi KBTT",
          cancelledAt: new Date(),
          cancelledBy: user,
        },
      });
      candidates = candidates.filter(
        (s) => !superseded.some((other) => other.id === s.id),
      );
    }
    const linked = await tx.reservationGuest.findMany({
      where: {
        id: {
          in: incoming.flatMap((m) =>
            m.reservationGuestId ? [m.reservationGuestId] : [],
          ),
        },
      },
    });
    const bound = new Set(linked.map((r) => r.reservationRoomId));
    const manual = candidates.find(
      (stay) =>
        !stay.reservation.legacyCode?.startsWith("KBTT:") &&
        (bound.has(stay.id) ||
          incomingIntervals.some((i) => overlaps(i, intervalOfStay(stay)))),
    );
    const declarations = await tx.portalDeclaration.findMany({
      where: {
        reservationGuest: {
          reservationRoomId: { in: candidates.map((s) => s.id) },
        },
      },
      include: { reservationGuest: { select: { reservationRoomId: true } } },
    });
    const membersByStay = new Map<string, PortalDeclaration[]>();
    for (const member of declarations) {
      const id = member.reservationGuest!.reservationRoomId;
      membersByStay.set(id, [...(membersByStay.get(id) ?? []), member]);
    }
    const partyOfStay = (stay: (typeof candidates)[number]) => {
      const members = membersByStay.get(stay.id);
      return members?.length
        ? {
            ...intervalOfStay(stay),
            plannedEnd: partyInterval(members).plannedEnd,
          }
        : { ...intervalOfStay(stay), plannedEnd: intervalOfStay(stay).end };
    };
    const plannedMembers: Parameters<typeof partyInterval>[0] = [...incoming];
    let extent = partyInterval(incoming);
    const matches = new Set<string>();
    if (!manual) {
      let expanded = true;
      while (expanded) {
        expanded = false;
        for (const candidate of candidates.filter((s) =>
          s.reservation.legacyCode?.startsWith("KBTT:"),
        )) {
          const interval = partyOfStay(candidate);
          if (
            !matches.has(candidate.id) &&
            (bound.has(candidate.id) || sameParty(extent, interval))
          ) {
            matches.add(candidate.id);
            plannedMembers.push(
              ...(membersByStay.get(candidate.id) ?? [
                {
                  arrivalAt: candidate.arrivalAt,
                  departedAt: candidate.departureAt,
                  expectedDepartureAt: null,
                },
              ]),
            );
            extent = {
              start: Math.min(extent.start, interval.start),
              end: Math.max(extent.end, interval.end),
              plannedEnd: partyInterval(plannedMembers).plannedEnd,
            };
            expanded = true;
          }
        }
      }
    }
    let stay = manual ?? candidates.find((s) => matches.has(s.id));
    const own = !manual;
    let members = incoming;
    if (stay) {
      const attached = await tx.portalDeclaration.findMany({
        where: { reservationGuest: { reservationRoomId: stay.id } },
      });
      members = [
        ...new Map([...attached, ...incoming].map((m) => [m.id, m])).values(),
      ];
    }
    members.sort(
      (a, b) =>
        (a.registeredAt?.getTime() ?? Infinity) -
          (b.registeredAt?.getTime() ?? Infinity) ||
        a.portalId.localeCompare(b.portalId) ||
        a.kind.localeCompare(b.kind),
    );
    const proposed = partyInterval(members);
    const arrivalAt = new Date(
      Math.min(...members.map((m) => m.arrivalAt!.getTime())),
    );
    const otherCandidates = candidates.filter(
      (c) => c.id !== stay?.id && overlaps(proposed, intervalOfStay(c)),
    );
    const mergeRequired =
      own &&
      otherCandidates.some(
        (c) =>
          !c.reservation.legacyCode?.startsWith("KBTT:") ||
          sameParty(proposed, partyOfStay(c)),
      );
    let capNight: number | undefined;
    if (own && !mergeRequired) {
      for (const candidate of otherCandidates) {
        const interval = partyOfStay(candidate);
        if (
          interval.start < proposed.start &&
          proposed.start >= interval.plannedEnd
        ) {
          const previousMembers = membersByStay.get(candidate.id);
          if (!previousMembers?.length)
            throw new PortalGroupException("MERGE_REQUIRED");
          await this.applyPortalStay(
            tx,
            candidate,
            previousMembers,
            room.roomClass,
            user,
            proposed.start,
          );
        } else if (
          interval.start > proposed.start &&
          interval.start >= proposed.plannedEnd
        ) {
          capNight = Math.min(capNight ?? Infinity, interval.start);
        }
      }
    }
    const dates = this.effectiveDates(members, capNight);
    const departureAt = dates.departureAt;
    let created = 0;
    if (!stay) {
      const method = await tx.paymentMethod.findUniqueOrThrow({
        where: { code: "CASH" },
      });
      const price = await tx.priceType.findUniqueOrThrow({
        where: { code: "CB" },
      });
      let key = groupKey(number, arrivalAt);
      if (await tx.reservation.findUnique({ where: { legacyCode: key } }))
        key += `:${incoming[0]!.id}`;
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
        include: { reservation: true },
      });
      created = 1;
    }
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
    if (!own || mergeRequired)
      return {
        staysCreated: created,
        reason: mergeRequired ? "MERGE_REQUIRED" : null,
      }; // Front-desk stays retain their status, pricing, representative and payments.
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
    await this.applyPortalStay(
      tx,
      stay,
      members,
      room.roomClass,
      user,
      capNight,
    );
    await tx.reservation.update({
      where: { id: stay.reservationId },
      data: { bookerName: first.fullName },
    });
    return { staysCreated: created, reason: null };
  }
  private effectiveDates(members: PortalDeclaration[], capNight?: number) {
    const arrivalAt = new Date(
      Math.min(...members.map((m) => m.arrivalAt!.getTime())),
    );
    const actual = members.every((m) => m.departedAt)
      ? new Date(Math.max(...members.map((m) => m.departedAt!.getTime())))
      : null;
    let departureAt = new Date(
      Math.max(
        ...members.map((m) =>
          (
            m.departedAt ??
            m.expectedDepartureAt ??
            new Date(m.arrivalAt!.getTime() + DAY)
          ).getTime(),
        ),
      ),
    );
    let checkedOutAt = actual;
    if (
      capNight !== undefined &&
      capNight <
        declarationInterval({
          arrivalAt,
          departedAt: departureAt,
          expectedDepartureAt: null,
        }).end
    ) {
      const minimum = declarationInterval({
        arrivalAt,
        departedAt: arrivalAt,
        expectedDepartureAt: null,
      }).end;
      departureAt = dayStart(nightDate(Math.max(minimum, capNight)));
      checkedOutAt = departureAt;
    }
    return { arrivalAt, departureAt, checkedOutAt };
  }
  private async applyPortalStay(
    tx: Tx,
    stay: { id: string; reservationId: string },
    members: PortalDeclaration[],
    roomClass: { rackRateVnd: bigint; rackRateUsd: Prisma.Decimal },
    user: string,
    capNight?: number,
  ) {
    const dates = this.effectiveDates(members, capNight);
    await tx.reservationRoom.update({
      where: { id: stay.id },
      data: {
        ...dates,
        checkedInAt: dates.arrivalAt,
        status: dates.checkedOutAt ? "CHECKED_OUT" : "IN_HOUSE",
        adults: members.length,
      },
    });
    const quote = this.pricing.calculate({
      roomClass: {
        rackRateVnd: roomClass.rackRateVnd,
        rackRateUsd: roomClass.rackRateUsd.toFixed(2),
      },
      arrivalAt: dates.arrivalAt,
      departureAt: dates.departureAt,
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
    const method = await tx.paymentMethod.findUniqueOrThrow({
      where: { code: "CASH" },
    });
    await this.finance.settlePortal(
      tx,
      stay,
      dates.checkedOutAt,
      user,
      method.id,
    );
  }
}
