import { Controller, Get, Header, Inject, Param, Query } from "@nestjs/common";
import {
  ApiCookieAuth,
  ApiOkResponse,
  ApiParam,
  ApiProduces,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { InvoicePrintQuery, Uuid } from "@tpn/contracts";
import { z } from "zod";
import { ZodValidationPipe } from "../common/validation";
import { PrintService } from "./print.service";

@ApiTags("print")
@ApiCookieAuth()
@ApiProduces("text/html")
@ApiResponse({
  status: 400,
  description: "Invalid identifier or print options",
})
@ApiResponse({ status: 404, description: "Document not found" })
@ApiResponse({
  status: 422,
  description: "Combined printing requires a group reservation",
})
@Controller()
export class PrintController {
  constructor(@Inject(PrintService) private readonly service: PrintService) {}
  @Get("invoices/:id/print")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "no-store")
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiQuery({
    name: "hidePrice",
    required: false,
    type: String,
    enum: ["", "true", "false", "1", "0"],
  })
  @ApiQuery({
    name: "groupByPrice",
    required: false,
    type: String,
    enum: ["", "true", "false", "1", "0"],
  })
  @ApiQuery({
    name: "combined",
    required: false,
    type: String,
    enum: ["", "true", "false", "1", "0"],
  })
  @ApiQuery({ name: "currency", required: false, enum: ["VND", "USD", "BOTH"] })
  @ApiOkResponse({ content: { "text/html": { schema: { type: "string" } } } })
  invoice(
    @Param("id", new ZodValidationPipe(Uuid)) id: string,
    @Query(new ZodValidationPipe(InvoicePrintQuery))
    q: z.infer<typeof InvoicePrintQuery>,
  ) {
    return this.service.invoice(id, q);
  }

  @Get("deposits/:id/print")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "no-store")
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ content: { "text/html": { schema: { type: "string" } } } })
  deposit(@Param("id", new ZodValidationPipe(Uuid)) id: string) {
    return this.service.deposit(id);
  }

  @Get("payment-vouchers/:id/print")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "no-store")
  @ApiParam({ name: "id", type: String, format: "uuid" })
  @ApiOkResponse({ content: { "text/html": { schema: { type: "string" } } } })
  voucher(@Param("id", new ZodValidationPipe(Uuid)) id: string) {
    return this.service.voucher(id);
  }

  @Get("reservation-rooms/:rid/registration-card")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "no-store")
  @ApiParam({ name: "rid", type: String, format: "uuid" })
  @ApiOkResponse({ content: { "text/html": { schema: { type: "string" } } } })
  registration(@Param("rid", new ZodValidationPipe(Uuid)) id: string) {
    return this.service.registration(id);
  }
}
