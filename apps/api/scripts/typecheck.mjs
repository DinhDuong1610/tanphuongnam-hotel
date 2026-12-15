import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// A single tsc program containing every Prisma-heavy integration test exceeds
// the host's 512 MB heap. Each test is a module; compile roots in fresh processes
// with the identical strict tsconfig, retaining setup-env's Vitest augmentation.
const require = createRequire(import.meta.url);
const compiler = require.resolve("typescript/lib/tsc.js");
const root = fileURLToPath(new URL("../", import.meta.url));
mkdirSync(join(root, "dist"), { recursive: true });
const temporary = mkdtempSync(join(root, "dist", "typecheck-"));
const config = join(temporary, "tsconfig.json");
const roots = [
  [
    "src/**/*.ts",
    "prisma/**/*.ts",
    "scripts/**/*.ts",
    "prisma.config.ts",
    "vitest.config.ts",
  ],
  ...readdirSync(join(root, "tests"), { recursive: true })
    .filter((file) => file.endsWith(".ts"))
    .map((file) => [join("tests", file), "tests/setup-env.ts"]),
];
try {
  for (const files of roots) {
    console.info(`Typecheck: ${files[0]}`);
    writeFileSync(
      config,
      JSON.stringify({
        extends: join(root, "tsconfig.json"),
        compilerOptions: { noEmit: true },
        include: files.map((file) => resolve(root, file)),
      }),
    );
    execFileSync(process.execPath, [compiler, "--project", config], {
      stdio: "inherit",
    });
  }
  console.info(
    `Typecheck passed: application + ${roots.length - 1} test/support modules`,
  );
} catch {
  process.exitCode = 1;
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
