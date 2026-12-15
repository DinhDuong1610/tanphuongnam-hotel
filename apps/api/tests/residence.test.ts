import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { PrismaClient } from "@prisma/client";
import ExcelJS from "exceljs";
import request from "supertest";
import type { Response as SuperagentResponse } from "superagent";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import {
  ResidenceListResponse,
  ResidenceMarkDeclaredResponse,
  type ResidenceRow,
} from "@tpn/contracts";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma.module";
import { AuthService } from "../src/auth/auth.service";
import { configureApp } from "../src/bootstrap";
import { databaseAdapter } from "../src/database";
import { seedPassword } from "../prisma/seed";
import { serializeHotelDate } from "../src/common/serialize";

const db = new PrismaClient({
  adapter: databaseAdapter(process.env.TEST_DATABASE_URL!),
  log: [{ emit: "event", level: "query" }],
});
const declarationWrites: string[] = [];
db.$on("query", (event) => {
  if (
    /^(INSERT|UPDATE)\b/.test(event.query) &&
    event.query.includes('"residence_declaration"')
  )
    declarationWrites.push(event.query);
});
const base = "/api/v1/residence-declarations";
let app: INestApplication, cookie: string, user: string;
const ids: Record<string, string> = {};
const roomIds: string[] = [],
  guestIds: string[] = [],
  stayIds: string[] = [];
let reservationId: string;
const get = (q: object) =>
  request(app.getHttpServer()).get(base).query(q).set("Cookie", cookie);
const post = (path: string, body: object) =>
  request(app.getHttpServer())
    .post(`${base}/${path}`)
    .set("Cookie", cookie)
    .send(body);
const query = { date: "2042-02-01", direction: "ARRIVAL" };
const binary = (
  res: SuperagentResponse,
  callback: (error: Error | null, body?: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  res.on("data", (chunk: Buffer) => chunks.push(chunk));
  res.on("error", callback);
  res.on("end", () => callback(null, Buffer.concat(chunks)));
};
beforeAll(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .compile();
  app = configureApp(module.createNestApplication());
  await app.init();
  cookie = `tpn_session=${(await app.get(AuthService).login({ username: "admin", password: seedPassword() })).token}`;
  user = (await db.user.findUniqueOrThrow({ where: { username: "admin" } })).id;
  const cls = await db.roomClass.findFirstOrThrow();
  const price = await db.priceType.findFirstOrThrow();
  const method = await db.paymentMethod.findFirstOrThrow();
  reservationId = (
    await db.reservation.create({
      data: {
        code: `BE10-${randomUUID()}`,
        bookerName: "Residence fixture",
        paymentMethodId: method.id,
        currencyCode: "VND",
      },
    })
  ).id;
  const cases = [
    "vn",
    "vnMissing",
    "foreign",
    "foreignMissing",
    "virtual",
    "virtual1",
    "overdue",
    "cancelled",
    "noShow",
    "departed",
    "unknown",
    "oldCheckedOut",
  ];
  for (const [i, key] of cases.entries()) {
    const virtual = key.startsWith("virtual");
    const room = virtual
      ? await db.room.findUniqueOrThrow({
          where: { number: key === "virtual" ? "9000" : "9001" },
        })
      : await db.room.create({
          data: { number: `BE10-${i}`, roomClassId: cls.id, floor: 10 },
        });
    if (!virtual) roomIds.push(room.id);
    const vn = !key.startsWith("foreign");
    const guest = await db.guest.create({
      data: {
        fullName: key,
        gender: "FEMALE",
        dob: new Date("1990-05-15"),
        nationalityIso3: key === "unknown" ? null : vn ? "VNM" : "USA",
        idType: vn ? "CCCD" : "PASSPORT",
        idNumber: "000012345678",
        province: key === "vnMissing" ? "   " : "Đà Nẵng",
        ward: "Hòa Cường",
        addressLine: "1 Đường 2/9",
        visaType: "DL",
        visaNumber: key === "foreignMissing" ? null : "VISA-1",
        entryDate: new Date("2042-01-31"),
        entryPort: "Đà Nẵng",
        entryPurpose: "Du lịch",
      },
    });
    guestIds.push(guest.id);
    const arrivalAt = new Date(
      key === "oldCheckedOut"
        ? "2000-01-01T14:00:00+07:00"
        : key === "overdue"
          ? "2042-01-28T14:00:00+07:00"
          : "2042-02-01T00:30:00+07:00",
    );
    const stay = await db.reservationRoom.create({
      data: {
        reservationId,
        roomId: room.id,
        roomClassId: cls.id,
        priceTypeId: price.id,
        arrivalAt,
        departureAt: new Date(
          key === "oldCheckedOut"
            ? "2000-01-02T12:00:00+07:00"
            : key === "overdue"
              ? "2042-01-30T12:00:00+07:00"
              : "2042-02-02T12:00:00+07:00",
        ),
        status:
          key === "cancelled"
            ? "CANCELLED"
            : key === "noShow"
              ? "NO_SHOW"
              : ["departed", "oldCheckedOut"].includes(key)
                ? "CHECKED_OUT"
                : "IN_HOUSE",
        checkedInAt: ["cancelled", "noShow"].includes(key) ? null : arrivalAt,
        checkedOutAt:
          key === "oldCheckedOut"
            ? new Date("2000-01-02T12:00:00+07:00")
            : key === "departed"
              ? new Date("2042-02-03T00:30:00+07:00")
              : null,
      },
    });
    stayIds.push(stay.id);
    ids[key] = (
      await db.reservationGuest.create({
        data: { reservationRoomId: stay.id, guestId: guest.id },
      })
    ).id;
  }
});
afterAll(async () => {
  vi.useRealTimers();
  try {
    await db.residenceDeclaration.deleteMany({
      where: { reservationGuestId: { in: Object.values(ids) } },
    });
    await db.reservationGuest.deleteMany({
      where: { id: { in: Object.values(ids) } },
    });
    await db.reservationRoom.deleteMany({ where: { id: { in: stayIds } } });
    if (reservationId)
      await db.reservation.delete({ where: { id: reservationId } });
    await db.guest.deleteMany({ where: { id: { in: guestIds } } });
    await db.room.deleteMany({ where: { id: { in: roomIds } } });
  } finally {
    await app?.close();
    await db.$disconnect();
  }
});

describe("BE-10 residence declaration workflow", () => {
  it("requires auth and validates calendar dates, enums, and selection", async () => {
    await request(app.getHttpServer()).get(base).query(query).expect(401);
    await get({ date: "2042-02-30" }).expect(400);
    await get({ ...query, direction: "INVALID" }).expect(400);
    await get({ ...query, nationality: "USA" }).expect(400);
    await post("export", { reservationGuestIds: [] }).expect(400);
    await post("mark-declared", {
      reservationGuestIds: [ids.vn, ids.vn],
    }).expect(400);
    await post("export", {
      reservationGuestIds: [ids.vn],
      force: "true",
    }).expect(400);
    await post("export", {
      reservationGuestIds: [ids.vn],
      date: "2042-02-30",
    }).expect(400);
  });
  it("one row per guest with F12 fields, virtual/cancelled/no-show excluded; lazy PENDING", async () => {
    const response = await get(query).expect(200);
    const { rows } = ResidenceListResponse.parse(response.body);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(rows.map((r) => r.fullName).sort()).toEqual(
      [
        "vn",
        "vnMissing",
        "foreign",
        "foreignMissing",
        "departed",
        "unknown",
      ].sort(),
    );
    expect(rows.find((r) => r.fullName === "vn")).toMatchObject({
      status: "PENDING",
      missingFields: [],
      dob: "1990-05-15",
      arrivalAt: "2042-02-01T00:30:00.000+07:00",
    });
    expect(rows.find((r) => r.fullName === "vnMissing")?.missingFields).toEqual(
      ["province"],
    );
    expect(rows.find((r) => r.fullName === "foreign")?.missingFields).toEqual(
      [],
    );
    expect(
      rows.find((r) => r.fullName === "foreignMissing")?.missingFields,
    ).toEqual(["visaNumber"]);
    expect(rows.find((r) => r.fullName === "unknown")?.missingFields).toContain(
      "nationalityIso3",
    );
    expect(
      await db.residenceDeclaration.count({
        where: { reservationGuestId: { in: Object.values(ids) } },
      }),
    ).toBe(0);
  });
  it("filters nationality and actual versus expected departure on hotel dates", async () => {
    const vn = await get({ ...query, nationality: "VN" }).expect(200);
    expect(vn.body.rows.map((r: ResidenceRow) => r.fullName).sort()).toEqual(
      ["vn", "vnMissing", "departed"].sort(),
    );
    const foreign = await get({ ...query, nationality: "FOREIGN" }).expect(200);
    expect(foreign.body.rows.map((r: ResidenceRow) => r.fullName)).toEqual(
      expect.arrayContaining(["foreign", "foreignMissing", "unknown"]),
    );
    const departure = await get({
      date: "2042-02-03",
      direction: "DEPARTURE",
    }).expect(200);
    expect(departure.body.rows.map((r: ResidenceRow) => r.fullName)).toEqual([
      "departed",
    ]);
    const expected = await get({
      date: "2042-02-02",
      direction: "DEPARTURE",
    }).expect(200);
    expect(
      expected.body.rows.some((r: ResidenceRow) => r.fullName === "departed"),
    ).toBe(false);
  });
  it("does not load old checked-out stays from SQL for an in-house day", async () => {
    const findMany = vi.spyOn(db.reservationGuest, "findMany");
    try {
      const response = await get({
        date: query.date,
        direction: "IN_HOUSE",
      }).expect(200);
      const loaded: { id: string }[] = await findMany.mock.results[0]!.value;
      expect(loaded.some((link) => link.id === ids.oldCheckedOut)).toBe(false);
      expect(loaded.some((link) => link.id === ids.vn)).toBe(true);
      expect(
        response.body.rows.some(
          (row: ResidenceRow) => row.reservationGuestId === ids.oldCheckedOut,
        ),
      ).toBe(false);
    } finally {
      findMany.mockRestore();
    }
  });
  it("includes overdue stays through now, closes on actual checkout, excludes future overdue dates", async () => {
    const originalCookie = cookie;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2042-02-04T10:00:00+07:00"));
    try {
      cookie = `tpn_session=${(await app.get(AuthService).login({ username: "admin", password: seedPassword() })).token}`;
      const response = await get({
        date: "2042-02-04",
        direction: "IN_HOUSE",
      }).expect(200);
      expect(response.body.rows.map((r: ResidenceRow) => r.fullName)).toContain(
        "overdue",
      );
      expect(
        response.body.rows.map((r: ResidenceRow) => r.fullName),
      ).not.toContain("departed");
      const future = await get({
        date: "2042-02-05",
        direction: "IN_HOUSE",
      }).expect(200);
      expect(future.body.rows).toEqual([]);
    } finally {
      cookie = originalCookie;
      vi.useRealTimers();
    }
  });
  it("422 lists incomplete guests and rolls back the whole export", async () => {
    const response = await post("export", {
      reservationGuestIds: [ids.vn, ids.vnMissing, ids.foreignMissing],
    }).expect(422);
    expect(response.body.details.guests).toEqual(
      expect.arrayContaining([
        {
          reservationGuestId: ids.vnMissing,
          fullName: "vnMissing",
          missingFields: ["province"],
        },
        {
          reservationGuestId: ids.foreignMissing,
          fullName: "foreignMissing",
          missingFields: ["visaNumber"],
        },
      ]),
    );
    expect(
      await db.residenceDeclaration.count({
        where: { reservationGuestId: { in: Object.values(ids) } },
      }),
    ).toBe(0);
  });
  it("exports XLSX with two F12 sheets, safe text, hotel/date/author, shared batch and status filters", async () => {
    const response = await post("export", {
      reservationGuestIds: [ids.vn, ids.foreign],
      date: query.date,
    })
      .buffer(true)
      .parse(binary)
      .expect(200);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(response.body);
    expect(book.worksheets.map((s) => s.name)).toEqual([
      "Người Việt Nam",
      "Người nước ngoài",
    ]);
    const vn = book.worksheets[0]!,
      foreign = book.worksheets[1]!;
    expect(vn.getCell("A1").text).toBeTruthy();
    expect(vn.getCell("A3").text).toBe("01/02/2042");
    expect(foreign.getCell("A3").text).toBe("01/02/2042");
    expect(vn.getCell("A4").text).toContain(book.creator);
    expect(vn.getRow(5).values).toEqual([
      undefined,
      "STT",
      "Họ tên",
      "Ngày sinh",
      "Giới tính",
      "CCCD / Định danh",
      "Tỉnh",
      "Xã",
      "Địa chỉ chi tiết",
      "Phòng",
      "Giờ đến",
      "Ngày dự kiến đi",
      "Ngày đi thực tế",
    ]);
    expect(vn.getCell("B6").text).toBe("vn");
    expect(vn.getCell("E6").value).toBe("000012345678");
    expect(vn.getCell("J6").text).toContain("01/02/2042");
    expect(foreign.getCell("B6").text).toBe("foreign");
    expect(foreign.getCell("H6").text).toBe("VISA-1");
    const { rows } = ResidenceListResponse.parse(
      (await get({ ...query, status: "EXPORTED" }).expect(200)).body,
    );
    expect(rows).toHaveLength(2);
    expect(
      rows.every(
        (r) =>
          r.batchId === response.headers["x-residence-batch-id"] &&
          r.exportedAt,
      ),
    ).toBe(true);
    const pending = await get({ ...query, status: "PENDING" }).expect(200);
    expect(
      pending.body.rows.some(
        (r: ResidenceRow) => r.reservationGuestId === ids.vn,
      ),
    ).toBe(false);
  });
  it("force exports incomplete data; invalid or excluded IDs reject entire batch", async () => {
    await post("export", {
      reservationGuestIds: [ids.foreignMissing],
      force: true,
    }).expect(200);
    for (const id of [
      randomUUID(),
      ids.virtual!,
      ids.virtual1!,
      ids.cancelled!,
      ids.noShow!,
    ]) {
      await post("mark-declared", {
        reservationGuestIds: [ids.vnMissing, id],
      }).expect(404);
    }
    expect(
      await db.residenceDeclaration.count({
        where: { reservationGuestId: ids.vnMissing },
      }),
    ).toBe(0);
  });
  it("defaults export date to today in the hotel timezone", async () => {
    const originalCookie = cookie;
    vi.useFakeTimers({ toFake: ["Date"] });
    // In Honolulu this is still Feb 3; the hotel date is already Feb 4.
    vi.setSystemTime(new Date("2042-02-04T00:30:00+07:00"));
    try {
      cookie = `tpn_session=${(await app.get(AuthService).login({ username: "admin", password: seedPassword() })).token}`;
      const response = await post("export", {
        reservationGuestIds: [ids.foreign],
      })
        .buffer(true)
        .parse(binary)
        .expect(200);
      const book = new ExcelJS.Workbook();
      await book.xlsx.load(response.body);
      expect(serializeHotelDate(new Date())).toBe("2042-02-04");
      expect(
        book.worksheets.every(
          (sheet) => sheet.getCell("A3").text === "04/02/2042",
        ),
      ).toBe(true);
    } finally {
      cookie = originalCookie;
      vi.useRealTimers();
    }
  });
  it("marks from pending/exported and preserves DECLARED and declaration metadata on retry/re-export", async () => {
    const body = { reservationGuestIds: [ids.vn, ids.vnMissing] };
    const first = ResidenceMarkDeclaredResponse.parse(
      (await post("mark-declared", body).expect(200)).body,
    );
    expect(
      first.rows.every(
        (r) => r.status === "DECLARED" && r.declaredBy === user && r.declaredAt,
      ),
    ).toBe(true);
    const again = ResidenceMarkDeclaredResponse.parse(
      (await post("mark-declared", body).expect(200)).body,
    );
    expect(again).toEqual(first);
    const exported = await post("export", {
      reservationGuestIds: [ids.vn],
    }).expect(200);
    const declared = ResidenceListResponse.parse(
      (await get({ ...query, status: "DECLARED" }).expect(200)).body,
    );
    expect(
      declared.rows.find((r) => r.reservationGuestId === ids.vn)?.declaredAt,
    ).toBe(first.rows.find((r) => r.reservationGuestId === ids.vn)?.declaredAt);
    expect(
      declared.rows.find((r) => r.reservationGuestId === ids.vn),
    ).toMatchObject({
      status: "DECLARED",
      declaredBy: user,
      batchId: exported.headers["x-residence-batch-id"],
    });
    expect(
      declared.rows.find((r) => r.reservationGuestId === ids.vn)?.exportedAt,
    ).toBeTruthy();
    expect(
      ResidenceMarkDeclaredResponse.parse(
        (await post("mark-declared", body).expect(200)).body,
      ),
    ).toEqual(declared);
  });
  it("concurrent lazy mark calls create one record and preserve identity", async () => {
    const body = { reservationGuestIds: [ids.overdue] };
    const responses = await Promise.all([
      post("mark-declared", body),
      post("mark-declared", body),
    ]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect(responses[0]!.body).toEqual(responses[1]!.body);
    expect(
      await db.residenceDeclaration.count({
        where: { reservationGuestId: ids.overdue },
      }),
    ).toBe(1);
  });
  it("batches mixed existing/new guests with bounded declaration write counts", async () => {
    declarationWrites.length = 0;
    const exported = await post("export", {
      reservationGuestIds: [
        ids.vn,
        ids.vnMissing,
        ids.foreign,
        ids.departed,
        ids.unknown,
      ],
      force: true,
    }).expect(200);
    expect(
      declarationWrites.filter((sql) => sql.startsWith("UPDATE")),
    ).toHaveLength(2);
    expect(
      declarationWrites.filter((sql) => sql.startsWith("INSERT")),
    ).toHaveLength(1);
    const records = await db.residenceDeclaration.findMany({
      where: {
        reservationGuestId: {
          in: [
            ids.vn!,
            ids.vnMissing!,
            ids.foreign!,
            ids.departed!,
            ids.unknown!,
          ],
        },
      },
    });
    expect(records).toHaveLength(5);
    expect(
      records.every(
        (record) => record.batchId === exported.headers["x-residence-batch-id"],
      ),
    ).toBe(true);
    expect(
      records.filter((record) => record.status === "DECLARED"),
    ).toHaveLength(2);
    expect(
      records.filter((record) => record.status === "EXPORTED"),
    ).toHaveLength(3);
    declarationWrites.length = 0;
    const marked = ResidenceMarkDeclaredResponse.parse(
      (
        await post("mark-declared", {
          reservationGuestIds: [
            ids.vn,
            ids.foreign,
            ids.departed,
            ids.unknown,
            ids.oldCheckedOut,
          ],
        }).expect(200)
      ).body,
    );
    expect(
      declarationWrites.filter((sql) => sql.startsWith("UPDATE")),
    ).toHaveLength(1);
    expect(
      declarationWrites.filter((sql) => sql.startsWith("INSERT")),
    ).toHaveLength(1);
    expect(
      marked.rows.every(
        (row) => row.status === "DECLARED" && row.declaredBy === user,
      ),
    ).toBe(true);
  });
  it("keeps separate reservation-guest rows for companions and repeat guests", async () => {
    const vn = await db.reservationGuest.findUniqueOrThrow({
      where: { id: ids.vn },
    });
    const foreign = await db.reservationGuest.findUniqueOrThrow({
      where: { id: ids.foreign },
    });
    const companion = await db.reservationGuest.create({
      data: {
        guestId: vn.guestId,
        reservationRoomId: foreign.reservationRoomId,
      },
    });
    try {
      const { rows } = ResidenceListResponse.parse(
        (await get(query).expect(200)).body,
      );
      expect(rows.filter((r) => r.guestId === vn.guestId)).toHaveLength(2);
      expect(
        rows.filter((r) => r.reservationRoomId === foreign.reservationRoomId),
      ).toHaveLength(2);
      expect(
        rows.find((r) => r.reservationGuestId === companion.id)?.status,
      ).toBe("PENDING");
    } finally {
      await db.reservationGuest.delete({ where: { id: companion.id } });
    }
  });
  it("publishes all endpoints and contract schemas in Swagger", () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    expect(doc.paths[base]?.get?.responses["200"]).toBeTruthy();
    expect(doc.paths[`${base}/export`]?.post?.responses["422"]).toBeTruthy();
    expect(doc.paths[`${base}/mark-declared`]?.post?.requestBody).toBeTruthy();
  });
});
