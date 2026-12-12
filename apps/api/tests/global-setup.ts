import "dotenv/config";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { createDatabase } from "../src/database";
import { seed } from "../prisma/seed";

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL;
  if (
    !url ||
    new URL(url).pathname !== "/tpn_test" ||
    url === process.env.DATABASE_URL
  ) {
    throw new Error(
      "TEST_DATABASE_URL must point to a separate tpn_test database",
    );
  }
  const cli = resolve(
    require.resolve("prisma/package.json"),
    "../build/index.js",
  );
  execFileSync(process.execPath, [cli, "migrate", "reset", "--force"], {
    env: {
      ...process.env,
      DATABASE_URL: url,
      PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION:
        "User explicitly requested migrate+seed of TEST_DATABASE_URL in BE-02 globalSetup.",
    },
    stdio: "pipe",
  });
  const db = createDatabase(url);
  try {
    await seed(db);
  } finally {
    await db.$disconnect();
  }
}
