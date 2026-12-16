import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import {
  CatalogResponse,
  Company,
  RoomClass,
  Room,
  UpdateRoomVisibilityRequest,
  UpdateRoomClassPriceRequest,
  CreateCompanyRequest,
  CreateContactRequest,
} from "@tpn/contracts";
import { z } from "zod";
import { PrismaService } from "../prisma.module";
import {
  serializeDateTime,
  serializeUsd,
  serializeVnd,
} from "../common/serialize";

const editor = { priceUpdatedByUser: { select: { fullName: true } } } as const;
const contacts = {
  contactCompanyIdRecords: { orderBy: [{ name: "asc" }, { id: "asc" }] },
} satisfies Prisma.CompanyInclude;
type RoomClassRecord = Prisma.RoomClassGetPayload<{ include: typeof editor }>;
type CompanyRecord = Prisma.CompanyGetPayload<{ include: typeof contacts }>;
const byName = { name: "asc" } as const;
const named = { id: true, code: true, name: true } as const;

function roomClass(value: RoomClassRecord): RoomClass {
  return RoomClass.parse({
    ...value,
    rackRateVnd: serializeVnd(value.rackRateVnd),
    rackRateUsd: serializeUsd(value.rackRateUsd),
    priceUpdatedAt: value.priceUpdatedAt
      ? serializeDateTime(value.priceUpdatedAt)
      : null,
    priceUpdatedBy: value.priceUpdatedByUser?.fullName ?? null,
  });
}
function company(value: CompanyRecord): Company {
  return Company.parse({ ...value, contacts: value.contactCompanyIdRecords });
}

@Injectable()
export class CatalogService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async updateVisibility(id: string, input: UpdateRoomVisibilityRequest) {
    try {
      const room = await this.db.room.update({
        where: { id },
        data: input,
        include: { roomClass: { select: { code: true } } },
      });
      return Room.parse({ ...room, roomClassCode: room.roomClass.code });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2025"
      )
        throw new NotFoundException();
      throw error;
    }
  }

  async roomClasses() {
    return (
      await this.db.roomClass.findMany({
        orderBy: [{ sort: "asc" }, { code: "asc" }],
        include: editor,
      })
    ).map(roomClass);
  }

  async updatePrice(
    id: string,
    input: UpdateRoomClassPriceRequest,
    userId: string,
  ) {
    if (
      !(await this.db.roomClass.findUnique({
        where: { id },
        select: { id: true },
      }))
    )
      throw new NotFoundException();
    return roomClass(
      await this.db.roomClass.update({
        where: { id },
        data: {
          ...input,
          rackRateVnd: BigInt(input.rackRateVnd),
          priceUpdatedAt: new Date(),
          priceUpdatedBy: userId,
        },
        include: editor,
      }),
    );
  }

  async catalog(): Promise<CatalogResponse> {
    const [
      roomClasses,
      rooms,
      companies,
      customerTypes,
      markets,
      provinces,
      salePlaces,
      paymentMethods,
      currencies,
      priceTypes,
      discountPresets,
      voucherReasons,
      nations,
      users,
    ] = await Promise.all([
      this.roomClasses(),
      this.db.room.findMany({
        orderBy: { number: "asc" },
        include: { roomClass: { select: { code: true } } },
      }),
      this.db.company.findMany({
        orderBy: [byName, { code: "asc" }],
        include: contacts,
      }),
      this.db.customerType.findMany({ orderBy: byName, select: named }),
      this.db.market.findMany({ orderBy: byName, select: named }),
      this.db.province.findMany({ orderBy: byName, select: named }),
      this.db.salePlace.findMany({ orderBy: byName, select: named }),
      this.db.paymentMethod.findMany({
        orderBy: byName,
        select: { ...named, isDebt: true },
      }),
      this.db.currency.findMany({
        orderBy: { code: "asc" },
        select: { code: true, rateToVnd: true },
      }),
      this.db.priceType.findMany({
        orderBy: byName,
        select: { ...named, isFoc: true },
      }),
      this.db.discountPreset.findMany({
        orderBy: { percent: "asc" },
        select: { id: true, percent: true },
      }),
      this.db.voucherReason.findMany({ orderBy: byName, select: named }),
      this.db.nation.findMany({
        select: { iso3: true, nameVi: true, nameEn: true },
      }),
      this.db.user.findMany({
        where: { active: true },
        orderBy: [{ fullName: "asc" }, { username: "asc" }],
        select: { id: true, username: true, fullName: true },
      }),
    ]);
    const collator = new Intl.Collator("vi");
    nations.sort((a, b) =>
      a.iso3 === "VNM"
        ? -1
        : b.iso3 === "VNM"
          ? 1
          : collator.compare(a.nameVi, b.nameVi) ||
            a.iso3.localeCompare(b.iso3),
    );
    rooms.sort((a, b) =>
      a.number.localeCompare(b.number, "en", { numeric: true }),
    );
    companies.sort(
      (a, b) =>
        collator.compare(a.name, b.name) || a.code.localeCompare(b.code),
    );
    return CatalogResponse.parse({
      roomClasses,
      rooms: rooms.map((room) => ({
        ...room,
        roomClassCode: room.roomClass.code,
      })),
      companies: companies.map(company),
      customerTypes,
      markets,
      provinces,
      salePlaces,
      paymentMethods,
      currencies: currencies.map((currency) => ({
        ...currency,
        rateToVnd: serializeVnd(currency.rateToVnd),
      })),
      priceTypes,
      discountPresets,
      voucherReasons,
      nations,
      users,
    });
  }

  async createCompany(
    input: z.infer<typeof CreateCompanyRequest>,
    userId: string,
  ) {
    return company(
      await this.db.company.create({
        data: { ...input, createdBy: userId },
        include: contacts,
      }),
    );
  }

  async createContact(
    id: string,
    input: z.infer<typeof CreateContactRequest>,
    userId: string,
  ) {
    // Return the company and new contact from the same transaction.
    return this.db.$transaction(async (tx) => {
      if (
        !(await tx.company.findUnique({ where: { id }, select: { id: true } }))
      )
        throw new NotFoundException();
      await tx.contact.create({
        data: { ...input, companyId: id, createdBy: userId },
      });
      return company(
        await tx.company.findUniqueOrThrow({
          where: { id },
          include: contacts,
        }),
      );
    });
  }
}
