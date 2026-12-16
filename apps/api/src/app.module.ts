import { OneHotelSyncController } from "./onehotel-sync/onehotel-sync.controller";
import { OneHotelSyncService } from "./onehotel-sync/onehotel-sync.service";
import { PortalSyncController } from "./portal-sync/portal-sync.controller";
import { PortalSyncService } from "./portal-sync/portal-sync.service";
import { ReportsController } from "./reports/reports.controller";
import { ResidenceController } from "./residence/residence.controller";
import { ResidenceService } from "./residence/residence.service";
import { ReportsService } from "./reports/reports.service";
import { HousekeepingController } from "./housekeeping/housekeeping.controller";
import { HousekeepingService } from "./housekeeping/housekeeping.service";
import { PrintController } from "./print/print.controller";
import { PrintService } from "./print/print.service";
import { FinanceController } from "./finance/finance.controller";
import { FinanceService } from "./finance/finance.service";
import { ReservationController } from "./reservations/reservation.controller";
import { ReservationService } from "./reservations/reservation.service";
import { Inject } from "@nestjs/common";
import {
  Controller,
  Get,
  Module,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { AuthController } from "./auth/auth.controller";
import { AuthGuard, Public } from "./auth/auth.guard";
import { AuthService } from "./auth/auth.service";
import { CodeSequenceService } from "./code-sequence.service";
import { ApiExceptionFilter } from "./common/errors";
import { PrismaModule, PrismaService } from "./prisma.module";
import { ApiOkResponse } from "@nestjs/swagger";
import { environmentSchema } from "./config";
import { httpLoggerOptions } from "./logging";
import { CatalogController } from "./catalog/catalog.controller";
import { CatalogService } from "./catalog/catalog.service";
import { PricingController } from "./pricing/pricing.controller";
import { PricingService } from "./pricing/pricing.service";
import { BoardController } from "./board/board.controller";
import { BoardService } from "./board/board.service";
import { GuestController } from "./guests/guest.controller";
import { GuestService } from "./guests/guest.service";

@Controller("health")
export class HealthController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}
  @Public()
  @Get()
  @ApiOkResponse({
    schema: {
      type: "object",
      required: ["status", "db", "version", "commit"],
      properties: {
        version: { type: "string" },
        commit: { type: "string" },
        status: { type: "string", enum: ["ok"] },
        db: { type: "string", enum: ["ok"] },
      },
    },
  })
  async health() {
    try {
      await this.db.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException();
    }
    return {
      status: "ok",
      db: "ok",
      version: "0.1.0",
      commit: process.env.APP_COMMIT ?? "unknown",
    };
  }
}

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (env) => ({ ...env, ...environmentSchema.parse(env) }),
    }),
    LoggerModule.forRoot({ pinoHttp: httpLoggerOptions }),
    PrismaModule,
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }]),
  ],
  controllers: [
    OneHotelSyncController,
    PortalSyncController,
    ResidenceController,
    ReportsController,
    AuthController,
    HealthController,
    CatalogController,
    PricingController,
    BoardController,
    ReservationController,
    FinanceController,
    GuestController,
    HousekeepingController,
    PrintController,
  ],
  providers: [
    OneHotelSyncService,
    PortalSyncService,
    ResidenceService,
    ReportsService,
    AuthService,
    CodeSequenceService,
    CatalogService,
    PricingService,
    BoardService,
    ReservationService,
    FinanceService,
    GuestService,
    HousekeepingService,
    PrintService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
  exports: [CodeSequenceService, PricingService],
})
export class AppModule {}
