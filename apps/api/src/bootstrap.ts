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
  const origin = config.getOrThrow<string>("WEB_ORIGIN");
  const hops = config.getOrThrow<number>("TRUST_PROXY_HOPS");
  if (hops > 0) app.getHttpAdapter().getInstance().set("trust proxy", hops);
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX.slice(1));
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({ origin, credentials: true });
  // Reject cross-origin state changes; JSON content type forces browser preflight.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    if (
      !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
      ((req.headers.origin && req.headers.origin !== origin) ||
        req.headers["sec-fetch-site"] === "cross-site")
    ) {
      // Middleware errors go through Nest's exception layer via next(error).
      return next(new ForbiddenException());
    }
    next();
  });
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
  app.enableShutdownHooks();
  return app;
}
