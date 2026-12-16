import "dotenv/config";
import { hash } from "argon2";
import countries from "i18n-iso-countries";
import en from "i18n-iso-countries/langs/en.json";
import vi from "i18n-iso-countries/langs/vi.json";
import { PrismaClient } from "@prisma/client";
import { createDatabase } from "../src/database";

const roomClasses = [
  ["TWJUI", "Twin Junior", 1090000, "201 301 401 501"],
  ["KINDB", "King Double", 1090000, "202 203 302 303 402 403 502 503"],
  ["SUIKIN", "Suite King", 1290000, "204 304 404 504"],
  [
    "DLXFAM",
    "Deluxe Family",
    1490000,
    "205 206 207 305 306 307 405 406 407 505 506 507",
  ],
  ["TOWAPT", "Tower Apartment", 1650000, "601 603 701 703"],
  ["SUTAPT", "Suite Apartment", 2550000, "602 702"],
  ["STUAPT", "Studio Apartment", 2250000, "604 605 606 704 705 706"],
  ["SINGLE", "Single Room", 1200000, "801 802"],
  ["DOOM", "Doom", 0, "9000 9001"],
] as const;
const companies = [
  "WALKIN",
  "BOOKING",
  "AGODA",
  "EXPEDIA",
  "TRAVELOKA",
  "AIRBNB",
  "VNTRIP",
  "DLPĐ",
  "DUSTY TOUR",
  "HAWCO MIỀN TRUNG",
  "HAWACO MIỀN TRUNG",
  "SBAY TRAVEL",
  "GREENTOUR",
  "CLB 67",
  "LOCAL TRAVEL",
  "DANANG SEATOUR",
  "CENT TOUR",
  "FIDITOUR",
  "FACEBOOK",
  "TIKET",
  "SAVARTI",
  "TRAVELLINE",
  "LĐBC",
  "KHACHQUEN",
];
const ota = new Set([
  "BOOKING",
  "AGODA",
  "EXPEDIA",
  "TRAVELOKA",
  "AIRBNB",
  "VNTRIP",
  "TIKET",
  "TRAVELLINE",
]);
const reasons = [
  "Chi nhà hàng",
  "Chi tiền giặt là",
  "Chi lương",
  "Chi tiền hàng buồng phòng",
  "Chi tiền giặt là cho khách",
  "Chi tiền điện",
  "Chi tiền nước",
  "Chi tiền viễn thông",
  "Chi tiền NCC dịch vụ",
  "Chi TM cho Owner",
  "Chi khác",
  "Chi tiền nhà CC giặt là",
  "Chi ngoài",
  "Chi thưởng",
  "Chi lễ tân",
  "Chi văn phòng phẩm",
  "Chi mua đồ free",
  "Mua công cụ dụng cụ cho khách sạn",
  "Chi đồng phục khách sạn",
  "Chi tiền đi chợ",
  "Chi casual",
];
const users = [
  ["admin", "Quản Trị Hệ Thống"],
  ["huyen", "Huyền"],
  ["duong", "Dương"],
  ["thuy", "Thủy"],
  ["quy", "Quý"],
  ["nhattan", "Nhật Tân"],
  ["dung", "Dũng"],
  ["loan", "Loan"],
  ["minh", "Minh"],
  ["hoa", "Hòa"],
] as const;

export function seedPassword(): string {
  const password = process.env.SEED_DEFAULT_PASSWORD;
  if (password) return password;
  if (process.env.NODE_ENV === "production")
    throw new Error("SEED_DEFAULT_PASSWORD is required in production");
  return "ChangeMe@123";
}

/** Bootstrap missing records only: reruns preserve edited prices, credentials and counters. */
export async function seed(db: PrismaClient): Promise<void> {
  const password = seedPassword();
  for (const [sort, [code, name, rate, numbers]] of roomClasses.entries()) {
    const roomClass = await db.roomClass.upsert({
      where: { code },
      update: {},
      create: {
        code,
        name,
        rackRateVnd: BigInt(rate),
        rackRateUsd: "0.00",
        stdPersons: 2,
        sort,
      },
    });
    for (const number of numbers.split(" ")) {
      const isVirtual = number === "9000" || number === "9001";
      await db.room.upsert({
        where: { number },
        update: {},
        create: {
          number,
          roomClassId: roomClass.id,
          floor: isVirtual ? 0 : Number(number.slice(0, -2)),
          isVirtual,
          hidden: ["801", "802", "9000", "9001"].includes(number),
          hkStatus: ["206", "307"].includes(number) ? "REPAIR" : "CLEAN",
        },
      });
    }
  }
  for (const code of companies)
    await db.company.upsert({
      where: { code },
      update: {},
      create: { code, name: code, isOta: ota.has(code) },
    });
  for (const code of ["OTA", "TA", "WALKIN", "CORP", "AGE", "FIT", "KHACHQUEN"])
    await db.customerType.upsert({
      where: { code },
      update: {},
      create: { code, name: code },
    });
  for (const code of ["TT CHÂU ÂU", "CHÂU Á"])
    await db.market.upsert({
      where: { code },
      update: {},
      create: { code, name: code },
    });
  for (const code of ["HCM", "TTH", "DN", "KH", "CT", "LX"])
    await db.province.upsert({
      where: { code },
      update: {},
      create: { code, name: code },
    });
  const methods = [
    ["CASH", "Tiền mặt"],
    ["DEBT", "Nợ thanh toán"],
    ["CARD", "Thẻ"],
    ["BANK_TRANSFER", "Chuyển khoản"],
    ["OTHER", "Khác"],
    ["VISA", "Thẻ Visa"],
    ["MASTERCARD", "MasterCard"],
  ] as const;
  for (const [code, name] of methods)
    await db.paymentMethod.upsert({
      where: { code },
      update: {},
      create: { code, name, isDebt: code === "DEBT" },
    });
  for (const [code, rateToVnd] of [
    ["VND", 1n],
    ["USD", 25000n],
  ] as const)
    await db.currency.upsert({
      where: { code },
      update: {},
      create: { code, rateToVnd },
    });
  for (const code of ["CB", "FOC", "GIA KHUYEN MAI"])
    await db.priceType.upsert({
      where: { code },
      update: {},
      create: { code, name: code, isFoc: code === "FOC" },
    });
  for (const percent of [5, 10])
    await db.discountPreset.upsert({
      where: { percent },
      update: {},
      create: { percent },
    });
  for (const [i, name] of reasons.entries()) {
    const code = `VR${String(i + 1).padStart(2, "0")}`;
    await db.voucherReason.upsert({
      where: { code },
      update: {},
      create: { code, name },
    });
  }
  countries.registerLocale(en);
  countries.registerLocale(vi);
  for (const [iso2, iso3] of Object.entries(countries.getAlpha2Codes())) {
    // The library also includes user-assigned XK/XKK; seed official ISO entries.
    if (iso2 === "XK") continue;
    const nameEn = countries.getName(iso2, "en");
    const nameVi = iso3 === "VNM" ? "Việt Nam" : countries.getName(iso2, "vi");
    if (!nameEn || !nameVi)
      throw new Error(`Missing country translation: ${iso3}`);
    await db.nation.upsert({
      where: { iso3 },
      update: {},
      create: { iso3, nameEn, nameVi },
    });
  }
  for (const [username, fullName] of users) {
    if (await db.user.findUnique({ where: { username } })) continue;
    await db.user.upsert({
      where: { username },
      update: {},
      create: {
        username,
        fullName,
        passwordHash: await hash(password),
        mustChangePassword: true,
      },
    });
  }
  for (const [prefix, nextValue] of [
    ["W", 32128n],
    // Intentional legacy continuation: docs/legacy/modules/reservation.md shows
    // B000002. nextValue is the next issued code; seeding never consumes it.
    ["B", 2n],
    ["P", 22554n],
    ["C", 1n],
    ["PC", 2663n],
  ] as const)
    await db.codeSequence.upsert({
      where: { prefix },
      update: {},
      create: { prefix, nextValue },
    });
}

if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required");
  const db = createDatabase(url);
  seed(db)
    .then(() => console.log("Seed completed"))
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : "Seed failed");
      process.exitCode = 1;
    })
    .finally(() => db.$disconnect());
}
