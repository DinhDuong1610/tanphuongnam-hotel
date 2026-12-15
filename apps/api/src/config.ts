import { z } from "zod";

export const environmentSchema = z.object({
  HOTEL_NAME: z.string().default("KHÁCH SẠN TÂN PHƯƠNG NAM"),
  HOTEL_ADDRESS: z.string().default(""),
  HOTEL_PHONE: z.string().default(""),
  HOTEL_TAX_CODE: z.string().default(""),
  RESIDENCE_REQUIRED_ON_CHECKIN: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  ALLOW_CHECKOUT_WITH_DEBT: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  DATABASE_URL: z.url().refine((value) => /^postgres(ql)?:/.test(value)),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  WEB_ORIGIN: z.url().default("http://localhost:3000"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});
