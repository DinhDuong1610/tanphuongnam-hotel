import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { GuestSearchResponse } from "@tpn/contracts";
import { PrismaService } from "../prisma.module";

/** Literal LIKE matching: user input must never act as a wildcard. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export function guestSearchQuery(q: string): Prisma.Sql {
  const literal = escapeLike(q);
  return Prisma.sql`
    SELECT id FROM guest
    WHERE (
      char_length(guest_search_fold(${q})) >= 2
      AND guest_search_bigrams(guest_search_fold(full_name))
          @> guest_search_bigrams(guest_search_fold(${q}))
      AND guest_search_fold(full_name) LIKE guest_search_fold(${"%" + literal + "%"})
    )
    OR phone LIKE ${literal + "%"}
    OR lower(id_number) LIKE lower(${literal + "%"})
    ORDER BY updated_at DESC, id DESC
    LIMIT 20`;
}

@Injectable()
export class GuestService {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  async search(q: string) {
    const ids = await this.db.$queryRaw<{ id: string }[]>(guestSearchQuery(q));
    const rows = await this.db.guest.findMany({
      where: { id: { in: ids.map((row) => row.id) } },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      include: {
        reservationGuestGuestIdRecords: {
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          take: 1,
          select: { isAdult: true },
        },
      },
    });
    return GuestSearchResponse.parse({
      items: rows.map((row) => ({
        ...row,
        // Adult/child is stored on the stay link, not the reusable profile.
        isAdult: row.reservationGuestGuestIdRecords[0]?.isAdult ?? true,
        dob: row.dob?.toISOString().slice(0, 10) ?? null,
        entryDate: row.entryDate?.toISOString().slice(0, 10) ?? null,
      })),
    });
  }
}
