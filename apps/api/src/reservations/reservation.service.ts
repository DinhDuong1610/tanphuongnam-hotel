import { balance, loadBalances } from "../finance/finance.helpers";
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, type ReservationRoomStatus } from "@prisma/client";
import {
  StayRoomUpdate,
  StaySelection,
  MoveRoomRequest,
  StayListQuery,
  StayListResponse,
  AvailabilityResponse,
  Reservation,
  ReservationRoom,
  ReservationSearchResponse,
  type Folio,
  type AvailabilityQuery,
  type CreateIndividualReservationRequest,
  type CreateGroupReservationRequest,
  type ReservationSearchQuery,
  type UpdateReservationRequest,
  type RoomGuestInput,
} from "@tpn/contracts";
import { z } from "zod";
import { PrismaService } from "../prisma.module";
import { CodeSequenceService } from "../code-sequence.service";
import { BusinessRuleException } from "../common/errors";
import {
  serializeDateTime,
  serializeUsd,
  serializeVnd,
  serializeHotelDate,
} from "../common/serialize";
import { PricingService } from "../pricing/pricing.service";
import {
  DAY,
  dayStart,
  discountedTotal,
  validDate,
} from "./reservation.helpers";
type StayAction =
  "check-in" | "check-out" | "restore-check-in" | "revert-check-in";

type Tx = Prisma.TransactionClient;
type RoomInput = CreateIndividualReservationRequest["room"];
type Header = z.infer<typeof UpdateReservationRequest>;
const bookable = ["CLEAN", "DIRTY", "CLEANING"] as const;
const active = { notIn: ["CANCELLED", "NO_SHOW"] as ReservationRoomStatus[] };
const roomInclude = {
  room: true,
  roomClass: true,
  roomNightReservationRoomIdRecords: { orderBy: { stayDate: "asc" as const } },
  reservationGuestReservationRoomIdRecords: {
    include: { guest: true },
    orderBy: { id: "asc" as const },
  },
  depositReservationRoomIdRecords: {
    where: { status: "ACTIVE" as const },
    include: {
      invoiceDepositDepositIdRecords: {
        where: { invoice: { status: "PAID" as const } },
      },
    },
  },
  invoiceLineReservationRoomIdRecords: {
    where: { invoice: { status: "PAID" as const } },
  },
} satisfies Prisma.ReservationRoomInclude;
const reservationInclude = {
  createdByUser: { select: { fullName: true } },
  reservationRoomReservationIdRecords: {
    include: roomInclude,
    orderBy: { id: "asc" as const },
  },
} satisfies Prisma.ReservationInclude;
type RoomRow = Prisma.ReservationRoomGetPayload<{
  include: typeof roomInclude;
}>;

function roomDetails(row: RoomRow) {
  return {
    ...row,
    roomClassCode: row.roomClass.code,
    roomNumber: row.room?.number ?? null,
    arrivalAt: serializeDateTime(row.arrivalAt),
    departureAt: serializeDateTime(row.departureAt),
    nights: row.roomNightReservationRoomIdRecords.length,
    discountAmountVnd: serializeVnd(row.discountAmount),
    checkedInAt: row.checkedInAt && serializeDateTime(row.checkedInAt),
    checkedOutAt: row.checkedOutAt && serializeDateTime(row.checkedOutAt),
    roomNights: row.roomNightReservationRoomIdRecords.map((night) => ({
      ...night,
      stayDate: night.stayDate.toISOString().slice(0, 10),
      priceVnd: serializeVnd(night.priceVnd),
      priceUsd: serializeUsd(night.priceUsd),
    })),
    guests: row.reservationGuestReservationRoomIdRecords.map((link) => ({
      isRepresentative: link.isRepresentative,
      guest: {
        ...link.guest,
        isAdult: link.isAdult,
        dob: link.guest.dob?.toISOString().slice(0, 10) ?? null,
        entryDate: link.guest.entryDate?.toISOString().slice(0, 10) ?? null,
      },
    })),
  };
}

export function serializeRoom(
  row: RoomRow,
  financial: Folio["rooms"][number],
): ReservationRoom {
  return ReservationRoom.parse({
    ...roomDetails(row),
    totalVnd: financial.totalVnd - financial.discountVnd,
    depositVnd: financial.depositVnd,
    paidVnd: financial.paidVnd,
    remainingVnd: financial.remainingVnd,
  });
}

@Injectable()
export class ReservationService {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaService,
    @Inject(PricingService) private readonly pricing: PricingService,
    @Inject(CodeSequenceService) private readonly codes: CodeSequenceService,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  private async financialRoom(tx: Tx, row: RoomRow): Promise<ReservationRoom> {
    const financial = (await balance(tx, row.reservationId, row.id)).rooms[0]!;
    return serializeRoom(row, financial);
  }

  private async read(tx: Tx, id: string) {
    const row = await tx.reservation.findUnique({
      where: { id },
      include: reservationInclude,
    });
    if (!row) throw new NotFoundException();
    const folio = await balance(tx, id);
    return Reservation.parse({
      ...row,
      currency: row.currencyCode,
      exchangeRate: serializeVnd(row.exchangeRate),
      createdAt: serializeDateTime(row.createdAt),
      createdBy: row.createdByUser?.fullName ?? "System",
      rooms: row.reservationRoomReservationIdRecords.map((room) => {
        const financial = folio.rooms.find(
          (r) => r.reservationRoomId === room.id,
        )!;
        return serializeRoom(room, financial);
      }),
    });
  }
  listStays(query: StayListQuery) {
    return this.db.$transaction(
      async (tx) => {
        const start = dayStart(query.date);
        const interval = { gte: start, lt: new Date(start.getTime() + DAY) };
        const contains = { contains: query.q, mode: "insensitive" as const };
        const rows = await tx.reservationRoom.findMany({
          where: {
            status:
              query.mode === "arrivals"
                ? { in: ["TENTATIVE", "CONFIRMED"] }
                : "IN_HOUSE",
            ...(query.mode === "arrivals"
              ? { arrivalAt: interval }
              : query.mode === "departures"
                ? { departureAt: interval }
                : {}),
            roomId: query.roomId,
            reservationId: query.reservationId,
            ...(query.q
              ? {
                  OR: [
                    { reservation: { code: contains } },
                    { reservation: { groupName: contains } },
                    { reservation: { company: { name: contains } } },
                    { room: { number: contains } },
                    {
                      reservationGuestReservationRoomIdRecords: {
                        some: { guest: { fullName: contains } },
                      },
                    },
                  ],
                }
              : {}),
          },
          include: {
            reservation: { include: { company: true } },
            room: true,
            roomClass: true,
            reservationGuestReservationRoomIdRecords: {
              include: { guest: true },
              orderBy: [{ isRepresentative: "desc" }, { id: "asc" }],
            },
            _count: { select: { roomNightReservationRoomIdRecords: true } },
          },
          orderBy: [{ arrivalAt: "asc" }, { id: "asc" }],
        });
        if (!rows.length) return { items: [] };
        const ids = [...new Set(rows.map((r) => r.reservationId))];
        const data = await loadBalances(tx, ids);
        const financial = new Map<string, Folio["rooms"][number]>();
        for (const id of ids) {
          for (const room of (await balance(tx, id, undefined, data)).rooms)
            financial.set(room.reservationRoomId, room);
        }
        return StayListResponse.parse({
          items: rows.map((r) => {
            const f = financial.get(r.id)!;
            return {
              reservationId: r.reservationId,
              code: r.reservation.code,
              kind: r.reservation.kind,
              groupName: r.reservation.groupName,
              reservationRoomId: r.id,
              status: r.status,
              roomId: r.roomId,
              roomNumber: r.room?.number ?? null,
              roomClassCode: r.roomClass.code,
              hkStatus: r.room?.hkStatus ?? null,
              arrivalAt: serializeDateTime(r.arrivalAt),
              departureAt: serializeDateTime(r.departureAt),
              nights: r._count.roomNightReservationRoomIdRecords,
              guestName:
                r.reservationGuestReservationRoomIdRecords[0]?.guest.fullName ??
                null,
              companyName: r.reservation.company?.name ?? null,
              currency: r.reservation.currencyCode,
              totalVnd: f.totalVnd - f.discountVnd,
              depositVnd: f.depositVnd,
              paidVnd: f.paidVnd,
              remainingVnd: f.remainingVnd,
              note: r.reservation.note,
            };
          }),
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  get(id: string) {
    return this.db.$transaction((tx) => this.read(tx, id), {
      isolationLevel: "RepeatableRead",
    });
  }

  /** Parent row is the common lock for every mutation of a reservation or child. */
  private async lock(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM reservation WHERE id = ${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException();
  }
  private async child(tx: Tx, rid: string) {
    const child = await tx.reservationRoom.findUnique({
      where: { id: rid },
      select: { reservationId: true },
    });
    if (!child) throw new NotFoundException();
    await this.lock(tx, child.reservationId);
    return tx.reservationRoom.findUniqueOrThrow({
      where: { id: rid },
      include: roomInclude,
    });
  }
  private editable(status: ReservationRoomStatus) {
    if (status !== "TENTATIVE" && status !== "CONFIRMED")
      throw new BusinessRuleException(
        "Chỉ sửa phòng đang chờ hoặc đã xác nhận.",
      );
  }
  private interval(arrivalAt: string | Date, departureAt: string | Date) {
    if (new Date(departureAt) <= new Date(arrivalAt))
      throw new BusinessRuleException("Ngày đi phải sau ngày đến.");
  }
  private async header(tx: Tx, input: Header) {
    const { currency, exchangeRate, ...rest } = input;
    const lookups: (() => Promise<unknown>)[] = [];
    if (input.companyId)
      lookups.push(() =>
        tx.company.findUnique({ where: { id: input.companyId! } }),
      );
    if (input.contactId)
      lookups.push(() =>
        tx.contact.findUnique({ where: { id: input.contactId! } }),
      );
    if (input.customerTypeId)
      lookups.push(() =>
        tx.customerType.findUnique({ where: { id: input.customerTypeId! } }),
      );
    if (input.marketId)
      lookups.push(() =>
        tx.market.findUnique({ where: { id: input.marketId! } }),
      );
    if (input.provinceId)
      lookups.push(() =>
        tx.province.findUnique({ where: { id: input.provinceId! } }),
      );
    if (input.salePlaceId)
      lookups.push(() =>
        tx.salePlace.findUnique({ where: { id: input.salePlaceId! } }),
      );
    if (input.paymentMethodId)
      lookups.push(() =>
        tx.paymentMethod.findUnique({ where: { id: input.paymentMethodId! } }),
      );
    for (const lookup of lookups) {
      if (!(await lookup()))
        throw new BusinessRuleException("Danh mục tham chiếu không tồn tại.");
    }
    if (input.contactId && input.companyId) {
      const contact = await tx.contact.findUniqueOrThrow({
        where: { id: input.contactId },
      });
      if (contact.companyId !== input.companyId)
        throw new BusinessRuleException("Liên hệ không thuộc công ty.");
    }
    return {
      ...rest,
      ...(currency === undefined ? {} : { currencyCode: currency }),
      ...(exchangeRate === undefined
        ? {}
        : { exchangeRate: BigInt(exchangeRate) }),
    };
  }
  private async validateRoom(tx: Tx, roomId: string, classId: string) {
    await tx.$queryRaw`SELECT id FROM room WHERE id = ${roomId}::uuid FOR UPDATE`;
    const room = await tx.room.findUnique({ where: { id: roomId } });
    if (!room) throw new NotFoundException();
    if (
      room.roomClassId !== classId ||
      !bookable.includes(room.hkStatus as (typeof bookable)[number])
    )
      throw new BusinessRuleException(
        "Phòng không cùng hạng hoặc không được kinh doanh.",
      );
  }
  private async quote(tx: Tx, input: RoomInput) {
    this.interval(input.arrivalAt, input.departureAt);
    const roomClass = await tx.roomClass.findUnique({
      where: { id: input.roomClassId },
    });
    const priceType = await tx.priceType.findUnique({
      where: { id: input.priceTypeId },
    });
    if (!roomClass || !priceType)
      throw new BusinessRuleException(
        "Hạng phòng hoặc loại giá không tồn tại.",
      );
    try {
      return this.pricing.calculate({
        ...input,
        roomClass: {
          ...roomClass,
          rackRateUsd: serializeUsd(roomClass.rackRateUsd),
        },
        priceType,
      });
    } catch (error) {
      if (error instanceof RangeError)
        throw new BusinessRuleException(error.message);
      throw error;
    }
  }
  private async guests(
    tx: Tx,
    rid: string,
    inputs: z.infer<typeof RoomGuestInput>[],
    user: string,
  ) {
    if (inputs.filter((item) => item.isRepresentative).length > 1)
      throw new BusinessRuleException("Chỉ có một khách đại diện.");
    for (const { guest, isRepresentative } of inputs) {
      const { id, isAdult, dob, entryDate, ...fields } = guest;
      if ((dob && !validDate(dob)) || (entryDate && !validDate(entryDate)))
        throw new BusinessRuleException("Ngày hồ sơ khách không hợp lệ.");
      if (
        guest.nationalityIso3 &&
        !(await tx.nation.findUnique({
          where: { iso3: guest.nationalityIso3 },
        }))
      )
        throw new BusinessRuleException("Quốc tịch không tồn tại.");
      let guestId = id;
      if (id) {
        if (!(await tx.guest.findUnique({ where: { id } })))
          throw new NotFoundException();
      } else {
        guestId = (
          await tx.guest.create({
            data: {
              ...fields,
              dob: dob ? new Date(`${dob}T00:00:00Z`) : null,
              entryDate: entryDate ? new Date(`${entryDate}T00:00:00Z`) : null,
              createdBy: user,
            },
          })
        ).id;
      }
      await tx.reservationGuest.create({
        data: {
          reservationRoomId: rid,
          guestId: guestId!,
          isRepresentative,
          isAdult,
          createdBy: user,
        },
      });
    }
  }
  private async addRoom(
    tx: Tx,
    reservationId: string,
    input: RoomInput,
    confirmed: boolean,
    user: string,
    checkInNow = false,
    snapshot?: ReturnType<PricingService["calculate"]>,
  ) {
    const quote = snapshot ?? (await this.quote(tx, input));
    if (input.roomId)
      await this.validateRoom(tx, input.roomId, input.roomClassId);
    if (
      checkInNow &&
      (!input.roomId || !input.guests.some((g) => g.isRepresentative))
    )
      throw new BusinessRuleException("Check-in cần phòng và khách đại diện.");
    const row = await tx.reservationRoom.create({
      data: {
        reservationId,
        roomId: input.roomId,
        roomClassId: input.roomClassId,
        arrivalAt: new Date(input.arrivalAt),
        departureAt: new Date(input.departureAt),
        adults: input.adults,
        children: input.children,
        breakfast: input.breakfast,
        priceTypeId: input.priceTypeId,
        fixedPrice: input.fixedPrice,
        discountPercent: input.discountPercent,
        discountAmount: BigInt(input.discountAmountVnd),
        status: checkInNow || confirmed ? "CONFIRMED" : "TENTATIVE",
        createdBy: user,
        roomNightReservationRoomIdRecords: {
          create: quote.nights.map((night) => ({
            ...night,
            stayDate: new Date(`${night.stayDate}T00:00:00Z`),
            createdBy: user,
          })),
        },
      },
    });
    await this.guests(tx, row.id, input.guests, user);
    if (checkInNow) {
      const stay = await tx.reservationRoom.findUniqueOrThrow({
        where: { id: row.id },
        include: roomInclude,
      });
      await this.applyStay(tx, stay, "check-in", new Date(), user);
    }
  }
  async individual(input: CreateIndividualReservationRequest, user: string) {
    const { room, checkInNow, ...header } = input;
    const code = await this.codes.next("W");
    return this.db.$transaction(
      async (tx) => {
        const data = await this.header(tx, header);
        const row = await tx.reservation.create({
          data: {
            ...data,
            paymentMethodId: input.paymentMethodId,
            currencyCode: input.currency,
            code,
            kind: "INDIVIDUAL",
            createdBy: user,
          },
        });
        await this.addRoom(tx, row.id, room, input.confirmed, user, checkInNow);
        return this.read(tx, row.id);
      },
      { timeout: 30000 },
    );
  }
  async group(input: CreateGroupReservationRequest, user: string) {
    const { lines, arrivalAt, departureAt, ...header } = input;
    const code = await this.codes.next("B");
    return this.db.$transaction(
      async (tx) => {
        const data = await this.header(tx, header);
        const row = await tx.reservation.create({
          data: {
            ...data,
            paymentMethodId: input.paymentMethodId,
            currencyCode: input.currency,
            code,
            kind: "GROUP",
            createdBy: user,
          },
        });
        for (const line of lines) {
          const room: RoomInput = {
            ...line,
            roomId: null,
            arrivalAt,
            departureAt,
            adults: line.personsPerRoom,
            children: 0,
            breakfast: 0,
            guests: [],
          };
          // Every room on a line receives the same rate snapshot, even during a rack edit.
          const snapshot = await this.quote(tx, room);
          for (let i = 0; i < line.quantity; i++)
            await this.addRoom(
              tx,
              row.id,
              room,
              input.confirmed,
              user,
              false,
              snapshot,
            );
        }
        return this.read(tx, row.id);
      },
      { timeout: 30000 },
    );
  }
  async update(id: string, input: Header) {
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const existing = await tx.reservation.findUniqueOrThrow({
        where: { id },
      });
      if (input.confirmed === false && existing.confirmed)
        throw new BusinessRuleException(
          "Không thể hoàn tác xác nhận qua thông tin chung.",
        );
      const effective = {
        ...input,
        companyId:
          input.companyId === undefined ? existing.companyId : input.companyId,
        contactId:
          input.contactId === undefined ? existing.contactId : input.contactId,
      };
      await tx.reservation.update({
        where: { id },
        data: await this.header(tx, effective),
      });
      if (input.confirmed)
        await tx.reservationRoom.updateMany({
          where: { reservationId: id, status: "TENTATIVE" },
          data: { status: "CONFIRMED" },
        });
      return this.read(tx, id);
    });
  }
  async assign(id: string, rid: string, roomId: string, user: string) {
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const row = await tx.reservationRoom.findFirst({
        where: { id: rid, reservationId: id },
      });
      if (!row) throw new NotFoundException();
      this.editable(row.status);
      await this.validateRoom(tx, roomId, row.roomClassId);
      if (row.roomId && row.roomId !== roomId)
        await tx.roomMove.create({
          data: {
            reservationRoomId: rid,
            fromRoomId: row.roomId,
            toRoomId: roomId,
            movedAt: new Date(),
            keepPrice: true,
            createdBy: user,
          },
        });
      await tx.reservationRoom.update({ where: { id: rid }, data: { roomId } });
      return this.read(tx, id);
    });
  }
  async autoAssign(id: string) {
    return this.db.$transaction(
      async (tx) => {
        await this.lock(tx, id);
        const rows = await tx.reservationRoom.findMany({
          where: {
            reservationId: id,
            roomId: null,
            status: { in: ["TENTATIVE", "CONFIRMED"] },
          },
          orderBy: { id: "asc" },
        });
        if (!rows.length) return this.read(tx, id);
        // Lock inventory in stable order. All allocations are atomic; no partial group assignment.
        const classes = [...new Set(rows.map((row) => row.roomClassId))];
        await tx.$queryRaw`SELECT id FROM room WHERE room_class_id IN (${Prisma.join(classes.map((value) => Prisma.sql`${value}::uuid`))}) ORDER BY id FOR UPDATE`;
        const rooms = await tx.room.findMany({
          where: {
            roomClassId: { in: classes },
            hkStatus: { in: [...bookable] },
          },
          orderBy: { number: "asc" },
        });
        const busy = await tx.reservationRoom.findMany({
          where: {
            roomId: { in: rooms.map((room) => room.id) },
            status: active,
          },
          select: { roomId: true, arrivalAt: true, departureAt: true },
        });
        for (const row of rows) {
          const room = rooms.find(
            (room) =>
              room.roomClassId === row.roomClassId &&
              !busy.some(
                (stay) =>
                  stay.roomId === room.id &&
                  stay.arrivalAt < row.departureAt &&
                  stay.departureAt > row.arrivalAt,
              ),
          );
          if (!room)
            throw new BusinessRuleException(
              "Không đủ phòng trống để tự gán toàn bộ.",
            );
          await tx.reservationRoom.update({
            where: { id: row.id },
            data: { roomId: room.id },
          });
          busy.push({
            roomId: room.id,
            arrivalAt: row.arrivalAt,
            departureAt: row.departureAt,
          });
        }
        return this.read(tx, id);
      },
      { timeout: 30000 },
    );
  }
  async confirm(id: string) {
    return this.update(id, { confirmed: true });
  }
  async cancel(id: string, reason: string | undefined, user: string) {
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, id);
      const rows = await tx.reservationRoom.findMany({
        where: { reservationId: id },
      });
      if (
        rows.some(
          (row) =>
            !["TENTATIVE", "CONFIRMED", "NO_SHOW", "CANCELLED"].includes(
              row.status,
            ),
        )
      )
        throw new BusinessRuleException(
          "Không thể hủy đoàn có khách đang ở hoặc đã trả phòng.",
        );
      await tx.reservationRoom.updateMany({
        where: { reservationId: id, status: { not: "CANCELLED" } },
        data: {
          status: "CANCELLED",
          cancelReason: reason ?? null,
          cancelledAt: new Date(),
          cancelledBy: user,
        },
      });
      return this.read(tx, id);
    });
  }
  async roomAction(
    rid: string,
    action: "cancel" | "no-show" | "revert-no-show",
    user: string,
    reason?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const row = await this.child(tx, rid);
      if (action === "cancel") {
        if (
          !["TENTATIVE", "CONFIRMED", "NO_SHOW", "CANCELLED"].includes(
            row.status,
          )
        )
          throw new BusinessRuleException();
        if (row.status !== "CANCELLED")
          await tx.reservationRoom.update({
            where: { id: rid },
            data: {
              status: "CANCELLED",
              cancelledBy: user,
              cancelledAt: new Date(),
              cancelReason: reason ?? null,
            },
          });
      } else {
        if (row.status !== (action === "no-show" ? "CONFIRMED" : "NO_SHOW"))
          throw new BusinessRuleException();
        if (action === "revert-no-show" && row.roomId)
          await this.validateRoom(tx, row.roomId, row.roomClassId);
        await tx.reservationRoom.update({
          where: { id: rid },
          data: { status: action === "no-show" ? "NO_SHOW" : "CONFIRMED" },
        });
      }
      const updated = await tx.reservationRoom.findUniqueOrThrow({
        where: { id: rid },
        include: roomInclude,
      });
      return this.financialRoom(tx, updated);
    });
  }

  async updateRoom(
    rid: string,
    input: z.infer<typeof StayRoomUpdate>,
    user: string,
  ) {
    return this.db.$transaction(
      async (tx) => {
        const row = await this.child(tx, rid);
        if (row.status !== "IN_HOUSE") this.editable(row.status);
        else if (
          input.arrivalAt ||
          input.roomClassId ||
          input.adults !== undefined ||
          input.children !== undefined ||
          input.breakfast !== undefined
        )
          throw new BusinessRuleException(
            "Khách đang ở phải dùng luồng chuyển phòng; không đổi ngày đến.",
          );
        const classId = input.roomClassId ?? row.roomClassId;
        if (row.roomId && row.status !== "IN_HOUSE")
          await this.validateRoom(tx, row.roomId, classId);
        const arrivalAt = input.arrivalAt ?? row.arrivalAt.toISOString();
        const departureAt = input.departureAt ?? row.departureAt.toISOString();
        this.interval(arrivalAt, departureAt);
        const repricing =
          (input.roomClassId !== undefined &&
            input.roomClassId !== row.roomClassId) ||
          (input.priceTypeId !== undefined &&
            input.priceTypeId !== row.priceTypeId) ||
          (input.fixedPrice !== undefined &&
            input.fixedPrice !== row.fixedPrice) ||
          input.priceVnd != null ||
          input.priceUsd != null;
        const dateChange =
          new Date(arrivalAt).getTime() !== row.arrivalAt.getTime() ||
          new Date(departureAt).getTime() !== row.departureAt.getTime();
        const first = row.roomNightReservationRoomIdRecords[0];
        const priceFrom = input.priceFromDate;
        if (
          priceFrom &&
          (input.arrivalAt ||
            input.departureAt ||
            input.roomClassId ||
            input.discountPercent !== undefined ||
            input.discountAmountVnd !== undefined)
        )
          throw new BusinessRuleException(
            "Đổi giá từ ngày X không kèm thay đổi ngày, hạng hoặc giảm giá toàn kỳ.",
          );
        if (
          priceFrom &&
          !row.roomNightReservationRoomIdRecords.some(
            (n) => n.stayDate.toISOString().slice(0, 10) === priceFrom,
          )
        )
          throw new BusinessRuleException(
            "Ngày áp dụng phải là một đêm trong kỳ ở.",
          );
        if (row.status === "IN_HOUSE" && repricing && !priceFrom)
          throw new BusinessRuleException(
            "Đổi giá khách đang ở cần priceFromDate.",
          );
        const effectiveNight = priceFrom
          ? row.roomNightReservationRoomIdRecords.find(
              (n) => n.stayDate.toISOString().slice(0, 10) === priceFrom,
            )
          : first;
        const roomInput: RoomInput = {
          roomId: row.roomId,
          roomClassId: classId,
          arrivalAt,
          departureAt,
          adults: input.adults ?? row.adults,
          children: input.children ?? row.children,
          breakfast: input.breakfast ?? row.breakfast,
          priceTypeId: input.priceTypeId ?? row.priceTypeId,
          fixedPrice: input.fixedPrice ?? row.fixedPrice,
          priceVnd:
            input.priceVnd === undefined
              ? effectiveNight
                ? serializeVnd(effectiveNight.priceVnd)
                : null
              : input.priceVnd,
          priceUsd:
            input.priceUsd === undefined
              ? effectiveNight
                ? serializeUsd(effectiveNight.priceUsd)
                : null
              : input.priceUsd,
          discountPercent: input.discountPercent ?? row.discountPercent,
          discountAmountVnd:
            input.discountAmountVnd ?? serializeVnd(row.discountAmount),
          guests: input.guests ?? [],
        };
        if (
          dateChange ||
          repricing ||
          priceFrom ||
          input.discountPercent !== undefined ||
          input.discountAmountVnd !== undefined
        ) {
          const invoiced = await tx.invoiceLine.count({
            where: {
              reservationRoomId: rid,
              invoice: { status: "PAID" },
              ...(priceFrom
                ? {
                    OR: [
                      { roomNightId: null },
                      {
                        roomNight: {
                          stayDate: { gte: new Date(`${priceFrom}T00:00:00Z`) },
                        },
                      },
                    ],
                  }
                : {}),
            },
          });
          if (invoiced)
            throw new BusinessRuleException(
              "Phòng đã lập hóa đơn không thể đổi giá/ngày.",
            );
        }
        if (dateChange || repricing || priceFrom) {
          const quote = await this.quote(tx, {
            ...roomInput,
            ...(priceFrom
              ? { arrivalAt: dayStart(priceFrom).toISOString() }
              : {}),
          });
          const old = new Map(
            row.roomNightReservationRoomIdRecords.map((night) => [
              night.stayDate.toISOString().slice(0, 10),
              night,
            ]),
          );
          const dates = quote.nights.map((night) => night.stayDate);
          if (
            !priceFrom &&
            (await tx.invoiceLine.count({
              where: {
                roomNight: {
                  reservationRoomId: rid,
                  stayDate: {
                    notIn: dates.map((date) => new Date(`${date}T00:00:00Z`)),
                  },
                },
              },
            }))
          )
            throw new BusinessRuleException(
              "Cannot remove nights retained by financial documents.",
            );
          // Only unbilled pricing snapshots can be adjusted; invoice records are never deleted.
          if (!priceFrom)
            await tx.roomNight.deleteMany({
              where: {
                reservationRoomId: rid,
                stayDate: {
                  notIn: dates.map((date) => new Date(`${date}T00:00:00Z`)),
                },
              },
            });
          for (const night of quote.nights) {
            const previous = old.get(night.stayDate);
            const values =
              !repricing && !priceFrom && first
                ? {
                    priceVnd: previous?.priceVnd ?? first.priceVnd,
                    priceUsd: previous?.priceUsd ?? first.priceUsd,
                    source: previous?.source ?? first.source,
                  }
                : night;
            await tx.roomNight.upsert({
              where: {
                reservationRoomId_stayDate: {
                  reservationRoomId: rid,
                  stayDate: new Date(`${night.stayDate}T00:00:00Z`),
                },
              },
              create: {
                ...values,
                stayDate: new Date(`${night.stayDate}T00:00:00Z`),
                reservationRoomId: rid,
                createdBy: user,
              },
              update: {
                priceVnd: values.priceVnd,
                priceUsd: values.priceUsd,
                source: values.source,
              },
            });
          }
        }
        await tx.reservationRoom.update({
          where: { id: rid },
          data: {
            roomClassId: classId,
            arrivalAt: new Date(arrivalAt),
            departureAt: new Date(departureAt),
            adults: roomInput.adults,
            children: roomInput.children,
            breakfast: roomInput.breakfast,
            priceTypeId: roomInput.priceTypeId,
            fixedPrice: roomInput.fixedPrice,
            discountPercent: roomInput.discountPercent,
            discountAmount: BigInt(roomInput.discountAmountVnd),
          },
        });
        if (input.guests) {
          await tx.reservationGuest.deleteMany({
            where: { reservationRoomId: rid },
          });
          await this.guests(tx, rid, input.guests, user);
        }
        return this.financialRoom(
          tx,
          await tx.reservationRoom.findUniqueOrThrow({
            where: { id: rid },
            include: roomInclude,
          }),
        );
      },
      { timeout: 30000 },
    );
  }

  private validateStayGuests(row: RoomRow) {
    const links = row.reservationGuestReservationRoomIdRecords;
    const missing: { path: (string | number)[]; message: string }[] = [];
    if (!links.some((link) => link.isRepresentative))
      missing.push({ path: ["guests"], message: "Thiếu khách đại diện." });
    else if (
      !links.some(
        (link) => link.isRepresentative && link.guest.fullName?.trim(),
      )
    )
      missing.push({
        path: [
          "guests",
          links.findIndex((link) => link.isRepresentative),
          "guest",
          "fullName",
        ],
        message: "Khách đại diện phải có họ tên.",
      });
    if (
      this.config.get<boolean>("RESIDENCE_REQUIRED_ON_CHECKIN") &&
      !row.room?.isVirtual
    )
      links.forEach((link, index) => {
        const guest = link.guest;
        const required = [
          "fullName",
          "gender",
          "dob",
          "nationalityIso3",
          "idType",
          "idNumber",
        ] as const;
        const fields: (keyof typeof guest)[] = [
          ...required,
          ...(guest.nationalityIso3 === "VNM"
            ? (["addressLine", "ward", "province"] as const)
            : ([
                "visaType",
                "visaNumber",
                "entryDate",
                "entryPort",
                "entryPurpose",
              ] as const)),
        ];
        for (const field of fields)
          if (
            guest[field] == null ||
            (typeof guest[field] === "string" && !String(guest[field]).trim())
          )
            missing.push({
              path: ["guests", index, "guest", field],
              message: "Trường bắt buộc để khai báo lưu trú.",
            });
        if (
          guest.nationalityIso3 &&
          guest.nationalityIso3 !== "VNM" &&
          guest.idType &&
          guest.idType !== "PASSPORT"
        )
          missing.push({
            path: ["guests", index, "guest", "idType"],
            message: "Khách nước ngoài cần hộ chiếu.",
          });
        if (
          guest.nationalityIso3 === "VNM" &&
          guest.idType &&
          !["CCCD", "CMND", "OTHER"].includes(guest.idType)
        )
          missing.push({
            path: ["guests", index, "guest", "idType"],
            message: "Cần giấy tờ định danh Việt Nam.",
          });
      });
    if (missing.length)
      throw new BusinessRuleException("Thiếu thông tin khách bắt buộc.", {
        reservationRoomId: row.id,
        fields: missing,
      });
  }

  /** Physical occupancy is checked independently of planned dates (including overdue stays). */
  private async vacant(tx: Tx, roomId: string, rid: string) {
    if (
      await tx.reservationRoom.count({
        where: { roomId, id: { not: rid }, status: "IN_HOUSE" },
      })
    )
      throw new ConflictException("Room is occupied");
  }
  private async lockRooms(tx: Tx, ids: string[]) {
    if (ids.length)
      await tx.$queryRaw`SELECT id FROM room WHERE id IN (${Prisma.join([...new Set(ids)].sort().map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`;
  }
  private async applyStay(
    tx: Tx,
    row: RoomRow,
    action: StayAction,
    now: Date,
    user: string,
  ) {
    if (!row.roomId)
      throw new BusinessRuleException(
        "Phải gán phòng trước khi thao tác lưu trú.",
        action === "check-in"
          ? {
              fields: [
                {
                  path: ["roomId"],
                  message: "Phải gán phòng trước khi nhận phòng.",
                },
              ],
            }
          : undefined,
      );
    await this.lockRooms(tx, [row.roomId]);
    const room = await tx.room.findUniqueOrThrow({ where: { id: row.roomId } });
    if (action === "check-in" || action === "restore-check-in") {
      if (row.status !== (action === "check-in" ? "CONFIRMED" : "CHECKED_OUT"))
        throw new BusinessRuleException(
          "Trạng thái phòng không cho phép nhận phòng.",
        );
      if (
        action === "restore-check-in" &&
        (!row.checkedOutAt ||
          serializeHotelDate(row.checkedOutAt) !== serializeHotelDate(now))
      )
        throw new BusinessRuleException(
          "Chỉ khôi phục trả phòng trong cùng ngày khách sạn.",
        );
      if (!bookable.includes(room.hkStatus as (typeof bookable)[number]))
        throw new BusinessRuleException("Phòng không được kinh doanh.");
      await this.vacant(tx, row.roomId, row.id);
      if (action === "check-in") this.validateStayGuests(row);
      await tx.reservationRoom.update({
        where: { id: row.id },
        data: {
          status: "IN_HOUSE",
          checkedInAt: action === "check-in" ? now : row.checkedInAt,
          checkedOutAt: null,
        },
      });
      // Shared HK enum has no OCCUPIED: IN_HOUSE records occupancy and DIRTY
      // marks the used room as needing cleaning. Dirty check-in is permitted by F7.
      await tx.room.update({
        where: { id: row.roomId },
        data: { hkStatus: "DIRTY", hkUpdatedAt: new Date(), hkUpdatedBy: user },
      });
    } else {
      if (row.status !== "IN_HOUSE")
        throw new BusinessRuleException("Phòng không có khách đang ở.");
      if (action === "revert-check-in") {
        if (
          !row.checkedInAt ||
          serializeHotelDate(row.checkedInAt) !== serializeHotelDate(now)
        )
          throw new BusinessRuleException(
            "Chỉ hoàn tác nhận phòng trong cùng ngày khách sạn.",
          );
        await tx.reservationRoom.update({
          where: { id: row.id },
          data: { status: "CONFIRMED", checkedInAt: null, checkedOutAt: null },
        });
      } else {
        const header = await tx.reservation.findUniqueOrThrow({
          where: { id: row.reservationId },
          include: { paymentMethod: true },
        });
        const remaining = (await balance(tx, row.reservationId, row.id))
          .remainingVnd;
        if (
          remaining > 0 &&
          !this.config.get<boolean>("ALLOW_CHECKOUT_WITH_DEBT") &&
          !header.paymentMethod.isDebt &&
          !header.companyPaysRoom
        )
          throw new BusinessRuleException(
            "Phải thanh toán hết số dư trước khi trả phòng.",
            { reservationRoomId: row.id, remainingVnd: remaining },
          );
        await tx.reservationRoom.update({
          where: { id: row.id },
          data: { status: "CHECKED_OUT", checkedOutAt: now },
        });
      }
      await tx.room.update({
        where: { id: row.roomId },
        data: { hkStatus: "DIRTY", hkUpdatedAt: new Date(), hkUpdatedBy: user },
      });
    }
    return this.financialRoom(
      tx,
      await tx.reservationRoom.findUniqueOrThrow({
        where: { id: row.id },
        include: roomInclude,
      }),
    );
  }

  async stay(rid: string, action: StayAction, user: string) {
    return this.db.$transaction(async (tx) =>
      this.applyStay(tx, await this.child(tx, rid), action, new Date(), user),
    );
  }
  async stays(
    input: z.infer<typeof StaySelection>,
    action: StayAction,
    user: string,
  ) {
    return this.db.$transaction(
      async (tx) => {
        // Lock all parents and inventory in stable order before touching children.
        const selected = await tx.reservationRoom.findMany({
          where: input.reservationId
            ? { reservationId: input.reservationId }
            : { id: { in: input.reservationRoomIds } },
          select: { id: true, reservationId: true },
        });
        if (
          !selected.length ||
          (input.reservationRoomIds &&
            selected.length !== new Set(input.reservationRoomIds).size)
        )
          throw new NotFoundException();
        for (const id of [
          ...new Set(selected.map((row) => row.reservationId)),
        ].sort())
          await this.lock(tx, id);
        const rows = await tx.reservationRoom.findMany({
          where: { id: { in: selected.map((row) => row.id) } },
          include: roomInclude,
          orderBy: { id: "asc" },
        });
        await this.lockRooms(
          tx,
          rows.flatMap((row) => (row.roomId ? [row.roomId] : [])),
        );
        const now = new Date();
        const items: ReservationRoom[] = [];
        for (const row of rows)
          items.push(await this.applyStay(tx, row, action, now, user));
        return { items };
      },
      { timeout: 30000 },
    );
  }
  async move(
    rid: string,
    input: z.infer<typeof MoveRoomRequest>,
    user: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const row = await this.child(tx, rid);
      if (
        !["CONFIRMED", "TENTATIVE", "IN_HOUSE"].includes(row.status) ||
        !row.roomId
      )
        throw new BusinessRuleException(
          "Chỉ chuyển phòng đã gán và chưa trả/hủy.",
        );
      if (row.roomId === input.roomId)
        throw new BusinessRuleException("Phòng đích phải khác phòng hiện tại.");
      await this.lockRooms(tx, [row.roomId, input.roomId]);
      const target = await tx.room.findUnique({ where: { id: input.roomId } });
      if (!target) throw new NotFoundException();
      if (!bookable.includes(target.hkStatus as (typeof bookable)[number]))
        throw new BusinessRuleException("Phòng đích không được kinh doanh.");
      if (target.roomClassId !== row.roomClassId && !input.allowDifferentClass)
        throw new BusinessRuleException(
          "Cần cho phép chuyển khác hạng và ghi lý do.",
        );
      await this.vacant(tx, target.id, rid);
      await tx.reservationRoom.update({
        where: { id: rid },
        data: { roomId: target.id, roomClassId: target.roomClassId },
      });
      await tx.roomMove.create({
        data: {
          reservationRoomId: rid,
          fromRoomId: row.roomId,
          toRoomId: target.id,
          reason: input.reason,
          keepPrice: true,
          movedAt: new Date(),
          createdBy: user,
        },
      });
      await tx.room.update({
        where: { id: row.roomId },
        data: { hkStatus: "DIRTY", hkUpdatedAt: new Date(), hkUpdatedBy: user },
      });
      return this.financialRoom(
        tx,
        await tx.reservationRoom.findUniqueOrThrow({
          where: { id: rid },
          include: roomInclude,
        }),
      );
    });
  }

  async search(query: z.infer<typeof ReservationSearchQuery>) {
    const contains = (value: string) => ({
      contains: value,
      mode: "insensitive" as const,
    });
    const range = (from?: string, to?: string) => ({
      ...(from ? { gte: dayStart(from) } : {}),
      ...(to ? { lt: new Date(dayStart(to).getTime() + DAY) } : {}),
    });
    const reservation: Prisma.ReservationWhereInput = {
      createdAt: range(query.createdFrom, query.createdTo),
      ...(query.code ? { code: contains(query.code) } : {}),
      ...(query.groupCode ? { groupCode: contains(query.groupCode) } : {}),
      ...(query.groupName ? { groupName: contains(query.groupName) } : {}),
      ...(query.bookerName ? { bookerName: contains(query.bookerName) } : {}),
    };
    const states: Prisma.ReservationRoomWhereInput[] = (query.state ?? []).map(
      (state) => {
        if (state === "CANCELLED" || state === "CHECKED_OUT")
          return { status: state };
        return {
          roomId: state === "UNASSIGNED" ? null : { not: null },
          status: { notIn: ["CANCELLED", "CHECKED_OUT"] },
        };
      },
    );
    const where: Prisma.ReservationRoomWhereInput = {
      reservation,
      arrivalAt: range(query.arrivalFrom, query.arrivalTo),
      departureAt: range(query.departureFrom, query.departureTo),
      ...(query.guestName
        ? {
            reservationGuestReservationRoomIdRecords: {
              some: { guest: { fullName: contains(query.guestName) } },
            },
          }
        : {}),
      ...(states.length ? { OR: states } : {}),
    };
    return this.db.$transaction(
      async (tx) => {
        const total = await tx.reservationRoom.count({ where });
        const rows = await tx.reservationRoom.findMany({
          where,
          skip: (query.page - 1) * query.pageSize,
          take: query.pageSize,
          orderBy: [
            { reservation: { createdAt: "desc" } },
            { reservationId: "desc" },
            { id: "asc" },
          ],
          include: {
            ...roomInclude,
            reservation: {
              include: {
                createdByUser: { select: { fullName: true } },
                company: { select: { name: true } },
                depositReservationIdRecords: {
                  where: { status: "ACTIVE", reservationRoomId: null },
                  select: { id: true },
                },
              },
            },
          },
        });
        return ReservationSearchResponse.parse({
          total,
          page: query.page,
          pageSize: query.pageSize,
          items: rows.map((row) => {
            const room = roomDetails(row);
            const header = row.reservation;
            return {
              reservationId: header.id,
              reservationRoomId: row.id,
              code: header.code,
              groupCode: header.groupCode,
              createdAt: serializeDateTime(header.createdAt),
              createdBy: header.createdByUser?.fullName ?? "System",
              companyName: header.company?.name ?? null,
              guestName:
                room.guests.find((g) => g.isRepresentative)?.guest.fullName ??
                room.guests[0]?.guest.fullName ??
                null,
              bookerName: header.bookerName,
              arrivalAt: room.arrivalAt,
              departureAt: room.departureAt,
              roomNumber: room.roomNumber,
              nights: room.nights,
              priceVnd: room.roomNights[0]?.priceVnd ?? 0,
              totalVnd: serializeVnd(
                discountedTotal(
                  row.roomNightReservationRoomIdRecords.reduce(
                    (sum, n) => sum + n.priceVnd,
                    0n,
                  ),
                  row.discountPercent,
                  row.discountAmount,
                ),
              ),
              status: room.status,
              hasDeposit:
                row.depositReservationRoomIdRecords.length > 0 ||
                header.depositReservationIdRecords.length > 0,
              currency: header.currencyCode,
              roomClassCode: room.roomClassCode,
              note: header.note,
            };
          }),
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async availability(query: z.infer<typeof AvailabilityQuery>) {
    const start = dayStart(query.from),
      end = dayStart(query.to);
    return this.db.$transaction(
      async (tx) => {
        const classes = await tx.roomClass.findMany({
          where: query.roomClassId ? { id: query.roomClassId } : {},
          orderBy: { sort: "asc" },
          include: {
            roomRoomClassIdRecords: {
              where: {
                OR: [
                  { hidden: false },
                  {
                    reservationRoomRoomIdRecords: {
                      some: {
                        status: { not: "CANCELLED" },
                        arrivalAt: { lt: end },
                        departureAt: { gt: start },
                      },
                    },
                  },
                ],
              },
              orderBy: { number: "asc" },
              include: {
                reservationRoomRoomIdRecords: {
                  where: {
                    status: active,
                    arrivalAt: { lt: end },
                    departureAt: { gt: start },
                  },
                  select: { id: true },
                },
              },
            },
          },
        });
        const freeRooms: {
          roomId: string;
          number: string;
          roomClassCode: string;
          floor: number;
        }[] = [];
        const byClass = classes.map((roomClass) => {
          const free = roomClass.roomRoomClassIdRecords.filter(
            (room) =>
              // Occupied hidden rooms remain in the query but are never offered for sale.
              !room.hidden &&
              bookable.includes(room.hkStatus as (typeof bookable)[number]) &&
              !room.reservationRoomRoomIdRecords.length,
          );
          freeRooms.push(
            ...free.map((room) => ({
              roomId: room.id,
              number: room.number,
              roomClassCode: roomClass.code,
              floor: room.floor,
            })),
          );
          return {
            roomClassId: roomClass.id,
            code: roomClass.code,
            name: roomClass.name,
            total: roomClass.roomRoomClassIdRecords.filter(
              (room) => !room.hidden,
            ).length,
            free: free.length,
            rackRateVnd: serializeVnd(roomClass.rackRateVnd),
          };
        });
        return AvailabilityResponse.parse({ byClass, freeRooms });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
