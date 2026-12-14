import { createDatabase } from "../../src/database";

/** Deterministic BE-09 scenario; amounts and dates deliberately easy to calculate by hand. */
export async function seedReports(
  db: ReturnType<typeof createDatabase>,
  user: string,
) {
  const method = (
    await db.paymentMethod.findFirstOrThrow({ where: { isDebt: false } })
  ).id;
  const debt = (
    await db.paymentMethod.findFirstOrThrow({ where: { isDebt: true } })
  ).id;
  const price = (await db.priceType.findFirstOrThrow()).id;
  const cls = await db.roomClass.create({
    data: { code: "BE09", name: "Report fixture", rackRateVnd: 1000000n },
  });
  const company = await db.company.create({
    data: { code: "BE09", name: "BE09 Company" },
  });
  const market = await db.market.create({
    data: { code: "BE09", name: "BE09 Source" },
  });
  const physical = await Promise.all(
    ["BE09-A", "BE09-B", "BE09-LOCK"].map((number, i) =>
      db.room.create({
        data: {
          number,
          floor: 909,
          roomClassId: cls.id,
          hkStatus: i === 2 ? "LOCKED" : "CLEAN",
        },
      }),
    ),
  );
  const reservations = [];
  const rooms = [];
  const statuses = ["CHECKED_OUT", "IN_HOUSE", "NO_SHOW", "TENTATIVE"] as const;
  const arrivals = [
    "2040-01-31T23:30:00+07:00",
    "2040-02-01T00:30:00+07:00",
    "2040-02-01T14:00:00+07:00",
    "2040-02-01T14:00:00+07:00",
  ];
  const departures = [
    "2040-02-02T12:00:00+07:00",
    "2040-02-03T12:00:00+07:00",
    "2040-02-02T12:00:00+07:00",
    "2040-02-02T12:00:00+07:00",
  ];
  for (let i = 0; i < 4; i++) {
    const r = await db.reservation.create({
      data: {
        code: `BE09-${i}`,
        bookerName: `Guest ${i}`,
        paymentMethodId: i === 1 ? debt : method,
        currencyCode: "VND",
        companyId: company.id,
        companyPaysRoom: i === 0,
        marketId: market.id,
      },
    });
    reservations.push(r);
    const rr = await db.reservationRoom.create({
      data: {
        reservationId: r.id,
        roomClassId: cls.id,
        priceTypeId: price,
        roomId: i < 2 ? physical[i]!.id : null,
        arrivalAt: new Date(arrivals[i]!),
        departureAt: new Date(departures[i]!),
        status: statuses[i],
        adults: 1,
        checkedInAt: i < 2 ? new Date(arrivals[i]!) : null,
        checkedOutAt: i === 0 ? new Date("2040-02-02T14:00:00+07:00") : null,
        roomNightReservationRoomIdRecords: {
          create: (i < 2
            ? [
                i === 0 ? "2040-01-31" : "2040-02-01",
                i === 0 ? "2040-02-01" : "2040-02-02",
              ]
            : ["2040-02-01"]
          ).map((date) => ({
            stayDate: new Date(date),
            priceVnd: BigInt((i + 3) * 100000),
          })),
        },
        reservationGuestReservationRoomIdRecords: {
          create: {
            guest: {
              create: {
                fullName: `Guest ${i}`,
                dob: new Date("1990-05-15"),
                nationalityIso3: "VNM",
              },
            },
          },
        },
      },
    });
    rooms.push(rr);
  }
  const deposit = await db.deposit.create({
    data: {
      code: "BE09-D",
      reservationId: reservations[0]!.id,
      cashierId: user,
      amount: 100000n,
      currencyCode: "VND",
      paymentMethodId: method,
      receivedAt: new Date("2040-02-01T01:00:00+07:00"),
      status: "APPLIED",
    },
  });
  await db.deposit.create({
    data: {
      code: "BE09-D-CANCEL",
      reservationId: reservations[0]!.id,
      cashierId: user,
      amount: 999000n,
      currencyCode: "VND",
      paymentMethodId: method,
      receivedAt: new Date("2040-02-01T01:00:00+07:00"),
      status: "CANCELLED",
      cancelledBy: user,
      cancelledAt: new Date("2040-02-01T02:00:00+07:00"),
    },
  });
  const bill = await db.invoice.create({
    data: {
      code: "BE09-P",
      companyId: company.id,
      reservationId: reservations[0]!.id,
      cashierId: user,
      paidAt: new Date("2040-02-01T23:30:00+07:00"),
      invoiceLineInvoiceIdRecords: {
        create: {
          reservationRoomId: rooms[0]!.id,
          amountVnd: 300000n,
          description: "Room",
        },
      },
      invoiceDepositInvoiceIdRecords: {
        create: { depositId: deposit.id, appliedVnd: 100000n },
      },
      invoicePaymentInvoiceIdRecords: {
        create: [
          {
            paymentMethodId: method,
            currencyCode: "VND",
            amount: 100000n,
            amountVnd: 100000n,
          },
          {
            paymentMethodId: method,
            currencyCode: "USD",
            amountUsd: "4.00",
            exchangeRate: 25000n,
            amountVnd: 100000n,
          },
        ],
      },
    },
  });
  await db.invoice.create({
    data: {
      code: "BE09-DEBT",
      companyId: company.id,
      reservationId: reservations[1]!.id,
      cashierId: user,
      paidAt: new Date("2040-02-02T00:30:00+07:00"),
      invoiceLineInvoiceIdRecords: {
        create: {
          reservationRoomId: rooms[1]!.id,
          amountVnd: 200000n,
          description: "Partial",
        },
      },
      invoicePaymentInvoiceIdRecords: {
        create: {
          paymentMethodId: debt,
          currencyCode: "VND",
          amount: 200000n,
          amountVnd: 200000n,
        },
      },
    },
  });
  await db.invoice.create({
    data: {
      code: "BE09-CANCELLED",
      reservationId: reservations[0]!.id,
      cashierId: user,
      status: "CANCELLED",
      cancelledBy: user,
      cancelledAt: new Date("2040-02-01T10:00:00+07:00"),
      paidAt: new Date("2040-02-01T09:00:00+07:00"),
      invoicePaymentInvoiceIdRecords: {
        create: {
          paymentMethodId: method,
          currencyCode: "VND",
          amount: 999000n,
          amountVnd: 999000n,
        },
      },
    },
  });
  const reasonId = (await db.voucherReason.findFirstOrThrow()).id;
  await db.paymentVoucher.createMany({
    data: [
      {
        code: "BE09-V",
        receiver: "Recipient",
        accountingDate: new Date("2040-02-01"),
        amount: 50000n,
        paymentMethodId: method,
        reasonId,
        createdBy: user,
      },
      {
        code: "BE09-V-CANCEL",
        receiver: "Recipient",
        accountingDate: new Date("2040-02-01"),
        amount: 999000n,
        paymentMethodId: method,
        reasonId,
        cancelledAt: new Date(),
        cancelledBy: user,
      },
      {
        code: "BE09-V-DELETE",
        receiver: "Recipient",
        accountingDate: new Date("2040-02-01"),
        amount: 999000n,
        paymentMethodId: method,
        reasonId,
        deletedAt: new Date(),
        deletedBy: user,
      },
    ],
  });
  return {
    companyId: company.id,
    method,
    debt,
    price,
    cls: cls.id,
    physical,
    reservations,
    rooms,
    bill: bill.id,
  };
}
