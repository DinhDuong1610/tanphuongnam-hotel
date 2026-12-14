import "dotenv/config";
import { inject } from "vitest";

declare module "vitest" {
  export interface ProvidedContext {
    testDatabaseUrl: string;
  }
}

const url = inject("testDatabaseUrl");
if (
  !url ||
  new URL(url).pathname !== "/tpn_test" ||
  !/^t_\d+_[a-f0-9]+$/.test(new URL(url).searchParams.get("schema") ?? "")
) {
  throw new Error(
    "Tests require a separate TEST_DATABASE_URL ending in /tpn_test",
  );
}
// Runs before AppModule imports and ConfigModule.forRoot evaluation.
process.env.DATABASE_URL = url;
process.env.TEST_DATABASE_URL = url;
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
