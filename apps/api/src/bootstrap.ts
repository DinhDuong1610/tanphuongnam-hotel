import { json } from "express";
import type { NestExpressApplication } from "@nestjs/platform-express";
import "reflect-metadata";
import { ForbiddenException, INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { Logger } from "nestjs-pino";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { z } from "zod";
import { API_PREFIX, ApiError } from "@tpn/contracts";
import type { NextFunction, Request, Response } from "express";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";

export function configureApp(app: INestApplication) {
  const config = app.get(ConfigService);
  const origin = new URL(config.getOrThrow<string>("WEB_ORIGIN")).origin;
  const hops = config.getOrThrow<number>("TRUST_PROXY_HOPS");
  if (hops > 0) app.getHttpAdapter().getInstance().set("trust proxy", hops);
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX.slice(1));
  const securityHeaders = helmet({
    // Print HTML is fetched into a same-site web iframe (DECISIONS #35).
    frameguard: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        scriptSrc: ["'none'"],
        styleSrc: ["'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        frameAncestors: ["'self'", origin],
        baseUri: ["'none'"],
        formAction: ["'none'"],
        upgradeInsecureRequests: null,
      },
    },
  });
  const docsHeaders = helmet({ contentSecurityPolicy: false });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const headers =
      config.get("NODE_ENV") !== "production" &&
      req.path.startsWith("/api/docs")
        ? docsHeaders
        : securityHeaders;
    headers(req, res, next);
  });
  // Portal batches contain up to 1,000 raw rows. Retain the smaller limit elsewhere.
  app.use("/api/v1/portal-sync/runs", json({ limit: "5mb" }));
  app.use("/api/v1/onehotel-sync/runs", json({ limit: "5mb" }));
  (app as NestExpressApplication).useBodyParser("json", { limit: "100kb" });
  (app as NestExpressApplication).useBodyParser("urlencoded", {
    limit: "100kb",
    extended: false,
  });
  app.use(cookieParser());
  app.enableCors({ origin, credentials: true });
  // Reject cross-origin state changes; JSON content type forces browser preflight.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    let source = req.headers.origin;
    if (!source && req.headers.referer) {
      try {
        source = new URL(req.headers.referer).origin;
      } catch {
        source = "invalid";
      }
    }
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      ((source && source !== origin) ||
        (!source && !!req.headers["sec-fetch-site"]) ||
        req.headers["sec-fetch-site"] === "cross-site")
    ) {
      // Middleware errors go through Nest's exception layer via next(error).
      return next(new ForbiddenException());
    }
    next();
  });
  if (config.get("NODE_ENV") !== "production") {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle("Tan Phuong Nam Front Office API")
        .setVersion("1.0")
        .addCookieAuth("tpn_session")
        .build(),
    );
    const errorSchema = z.toJSONSchema(ApiError, {
      target: "openapi-3.0",
    }) as SchemaObject;
    for (const path of Object.values(document.paths)) {
      for (const operation of Object.values(path)) {
        if (
          !operation ||
          typeof operation !== "object" ||
          !("responses" in operation)
        )
          continue;
        for (const status of [
          "400",
          "401",
          "403",
          "404",
          "409",
          "422",
          "423",
          "429",
          "500",
          "503",
        ]) {
          operation.responses[status] = {
            description: "ApiError (Vietnamese message)",
            content: { "application/json": { schema: errorSchema } },
          };
        }
      }
    }
    SwaggerModule.setup("api/docs", app, document);
  }
  app.enableShutdownHooks();
  return app;
}
