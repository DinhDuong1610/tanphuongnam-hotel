import "dotenv/config";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { Pool } from "pg";
import type { TestProject } from "vitest/node";
import { createDatabase, databasePoolConfig } from "../src/database";
import { seed } from "../prisma/seed";

export default async function setup(project: TestProject) {
  const base = process.env.TEST_DATABASE_URL;
  if (!base || new URL(base).pathname !== "/tpn_test")
    throw new Error("TEST_DATABASE_URL must point to the tpn_test database");

  const target = new URL(base);
  const schema = `t_${process.pid}_${randomUUID().replaceAll("-", "")}`;
  target.searchParams.set("schema", schema);
  const url = target.toString();
  const adminUrl = new URL(base);
  adminUrl.searchParams.set("schema", "public");
  const admin = new Pool(databasePoolConfig(adminUrl.toString()));
  const cleanup = async () => {
    try {
      await admin.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      console.info(`Test schema dropped: ${schema}`);
    } finally {
      await admin.end();
    }
  };
  try {
    // Extensions are database-wide and must survive per-run schema teardown.
    const client = await admin.connect();
    try {
      await client.query("SELECT pg_advisory_lock(741110)");
      await client.query("CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public");
      await client.query("CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public");
    } finally {
      await client.query("SELECT pg_advisory_unlock(741110)");
      client.release();
    }
    await admin.query(`CREATE SCHEMA "${schema}"`);
    const cli = resolve(require.resolve("prisma/package.json"), "../build/index.js");
    execFileSync(process.execPath, [cli, "migrate", "deploy"], {
      env: { ...process.env, DATABASE_URL: url },
      stdio: "pipe",
    });
    const db = createDatabase(url);
    try {
      await seed(db);
      // HTTP suites act as already-onboarded staff; auth.test.ts manages "minh"
      // (forced password change) itself. See TEST_ONBOARDED_USERS.
      await db.user.updateMany({
        where: { username: { in: ["admin", "asc", "hoa"] } },
        data: { mustChangePassword: false },
      });
    } finally {
      await db.$disconnect();
    }
    project.provide("testDatabaseUrl", url);
    console.info(`Test schema ready: ${schema}`);
  } catch (error) {
    await cleanup();
    throw error;
  }
  return cleanup;
}
