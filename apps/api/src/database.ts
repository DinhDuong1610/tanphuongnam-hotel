import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

/** Match Prisma CLI's optional schema URL parameter for isolated test worktrees. */
export function databaseAdapter(url: string) {
  return new PrismaPg(
    { connectionString: url },
    {
      schema: new URL(url).searchParams.get("schema") ?? "public",
    },
  );
}

export function createDatabase(url: string): PrismaClient {
  return new PrismaClient({ adapter: databaseAdapter(url) });
}
