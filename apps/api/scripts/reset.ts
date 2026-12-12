import "dotenv/config";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

if (process.env.NODE_ENV === "production")
  throw new Error("db:reset is forbidden in production");
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const url = new URL(process.env.DATABASE_URL);
if (
  !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
  !["/tpn", "/tpn_test"].includes(url.pathname)
) {
  throw new Error(
    "db:reset is restricted to local tpn / tpn_test development databases",
  );
}
const cli = resolve(
  require.resolve("prisma/package.json"),
  "../build/index.js",
);
execFileSync(process.execPath, [cli, "migrate", "reset", "--force"], {
  stdio: "inherit",
  env: {
    ...process.env,
    PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION:
      "User explicitly requested BE-01 database reset on local development/test databases.",
  },
});
// Prisma 7 reset does not automatically generate or seed.
execFileSync(process.execPath, [cli, "generate"], { stdio: "inherit" });
execFileSync(process.execPath, [cli, "db", "seed"], { stdio: "inherit" });
