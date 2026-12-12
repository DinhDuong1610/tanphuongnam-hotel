import type { Options } from "pino-http";

export const httpLoggerOptions: Options = {
  level: process.env.LOG_LEVEL ?? "info",
  hooks: {
    logMethod(args, method) {
      const first = args[0];
      if (
        first instanceof Error ||
        (first && typeof first === "object" && "err" in first)
      ) {
        // Pino otherwise copies the original err.message into msg before serialization.
        const fields = first instanceof Error ? {} : first;
        method.call(
          this,
          { ...fields, err: { message: "Request failed" } },
          "Request failed",
        );
        return;
      }
      method.apply(this, args);
    },
  },
  // Do not serialize payloads or arbitrary error objects: they may contain PII.
  redact: {
    paths: [
      "req.headers.cookie",
      "req.headers.authorization",
      'res.headers["set-cookie"]',
      "password",
      "currentPassword",
      "newPassword",
      "idNumber",
      "*.password",
      "*.idNumber",
    ],
    censor: "[REDACTED]",
  },
  serializers: {
    req: (req) => ({
      id: req.id,
      method: req.method,
      url: String(req.url).split("?")[0],
    }),
    res: (res) => ({ statusCode: res.statusCode }),
    err: () => ({ message: "Request failed" }),
  },
};
