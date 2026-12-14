import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

/** Shared by Prisma and raw pg clients so both target the same schema/instant. */
export function databasePoolConfig(url: string) {
  const target = new URL(url);
  const schema = target.searchParams.get("schema") ?? "public";
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema))
    throw new Error("Database schema must be a simple SQL identifier");
  const options = target.searchParams.get("options") ?? "";
  target.searchParams.delete("options");
  target.searchParams.delete("schema");
  return {
    connectionString: target.toString(),
    // adapter-pg formats UTC dates without an offset and assumes UTC on reads.
    options: `${options} -c timezone=UTC -c search_path=${schema},public`.trim(),
  };
}

/** Match Prisma CLI's optional schema URL parameter for isolated test worktrees. */
export function databaseAdapter(url: string) {
  return new PrismaPg(
    databasePoolConfig(url),
    {
      schema: new URL(url).searchParams.get("schema") ?? "public",
    },
  );
}

export function createDatabase(url: string): PrismaClient {
  return new PrismaClient({ adapter: databaseAdapter(url) });
}
