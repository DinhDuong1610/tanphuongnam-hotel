import "dotenv/config";

const url = process.env.TEST_DATABASE_URL;
if (
  !url ||
  new URL(url).pathname !== "/tpn_test" ||
  url === process.env.DATABASE_URL
) {
  throw new Error(
    "Tests require a separate TEST_DATABASE_URL ending in /tpn_test",
  );
}
// Runs before AppModule imports and ConfigModule.forRoot evaluation.
process.env.DATABASE_URL = url;
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
