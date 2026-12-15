import "reflect-metadata";
import "dotenv/config";
import { NestFactory } from "@nestjs/core";
import { performance } from "node:perf_hooks";
import { writeFileSync } from "node:fs";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";
import { AuthService } from "../src/auth/auth.service";
import { PrismaService } from "../src/prisma.module";
import { seedPassword } from "../prisma/seed";

async function main() {
  if (
    process.env.NODE_ENV === "production" ||
    new URL(process.env.DATABASE_URL ?? "").pathname !== "/tpn_perf"
  )
    throw new Error("Only tpn_perf is allowed");
  const app = configureApp(
    await NestFactory.create(AppModule, { logger: false }),
  );
  try {
    await app.listen(0, "127.0.0.1");
    const db = app.get(PrismaService);
    const booking = await db.reservation.findFirstOrThrow({
      where: { code: { startsWith: "PERF-W" } },
      orderBy: { code: "asc" },
    });
    const session = await app
      .get(AuthService)
      .login({ username: "admin", password: seedPassword() });
    const base = await app.getUrl();
    const cases: [string, string, number][] = [
      ["board-31d", "/frontdesk/board?from=2025-06-01&days=31", 500],
      ["availability", "/availability?from=2025-06-01&to=2025-06-30", 500],
      ["guest-search", "/guests?q=Volume", 500],
      ["folio", `/reservations/${booking.id}/folio`, 500],
      ["stay-list", "/stays?mode=arrivals&date=2026-12-31", 500],
      [
        "stay-list-report",
        "/reports/stay-list?from=2025-06-01&to=2025-06-30",
        2000,
      ],
      ["cashier-report", "/reports/cashier?date=2025-06-01", 2000],
      [
        "residence",
        "/residence-declarations?date=2025-06-01&direction=ARRIVAL",
        500,
      ],
    ];
    const results = [];
    for (const [name, path, budget] of cases) {
      const samples: number[] = [];
      for (let i = 0; i < 22; i++) {
        const start = performance.now();
        const response = await fetch(`${base}/api/v1${path}`, {
          headers: { Cookie: `tpn_session=${session.token}` },
        });
        const body = await response.text();
        if (!response.ok)
          throw new Error(`${name}: HTTP ${response.status} ${body}`);
        if (i >= 2) samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      const p95 = samples[Math.ceil(samples.length * 0.95) - 1]!;
      results.push({
        name,
        p95Ms: Number(p95.toFixed(2)),
        budgetMs: budget,
        pass: p95 < budget,
      });
      console.info(results[results.length - 1]);
    }
    const output = process.env.PERF_OUTPUT ?? "perf-results.json";
    writeFileSync(
      output,
      JSON.stringify({ samples: 20, warmups: 2, results }, null, 2),
    );
    if (results.some((r) => !r.pass)) process.exitCode = 1;
  } finally {
    await app.close();
  }
}
main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Performance measurement failed",
  );
  process.exitCode = 1;
});
