import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiBody,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import { z } from "zod";
import {
  ApiError,
  Uuid,
  CreateDeposit,
  RefundDeposit,
  Deposit,
  DepositSearchQuery,
  DepositSearchResponse,
  Folio,
  FolioQuery,
  CreateInvoice,
  Invoice,
  InvoiceSearchQuery,
  InvoiceSearchResponse,
  CreatePaymentTransfer,
  PaymentTransfer,
  CreatePaymentVoucher,
  UpdatePaymentVoucher,
  PaymentVoucher,
  PaymentVoucherSearchQuery,
  PaymentVoucherSearchResponse,
  FinanceCancel,
  DebtQuery,
  DebtResponse,
  type CurrentUser as User,
} from "@tpn/contracts";
import { CurrentUser } from "../auth/auth.guard";
import { ZodValidationPipe } from "../common/validation";
import { FinanceService } from "./finance.service";
const schema = (s: z.ZodType) =>
  z.toJSONSchema(s, { target: "openapi-3.0", io: "input" }) as SchemaObject;
const pipe = (s: z.ZodType) => new ZodValidationPipe(s);
function queryDocs(s: z.ZodType) {
  const json = schema(s);
  return (target: object, key: string, descriptor: PropertyDescriptor) => {
    for (const [name, property] of Object.entries(json.properties ?? {}))
      ApiQuery({
        name,
        required: json.required?.includes(name) ?? false,
        schema: property,
      })(target, key, descriptor);
  };
}
const idDocs = () => ApiParam({ name: "id", schema: schema(Uuid) });
@ApiTags("finance")
@ApiCookieAuth()
@ApiResponse({
  status: 400,
  schema: schema(ApiError),
  description: "Invalid input",
})
@ApiResponse({
  status: 404,
  schema: schema(ApiError),
  description: "Not found",
})
@ApiResponse({
  status: 409,
  schema: schema(ApiError),
  description: "Already invoiced or cancelled",
})
@ApiResponse({
  status: 422,
  schema: schema(ApiError),
  description: "Financial business rule violation",
})
@Controller()
export class FinanceController {
  constructor(
    @Inject(FinanceService) private readonly service: FinanceService,
  ) {}
  @Get("deposits")
  @queryDocs(DepositSearchQuery)
  @ApiOkResponse({ schema: schema(DepositSearchResponse) })
  deposits(
    @Query(pipe(DepositSearchQuery)) q: z.infer<typeof DepositSearchQuery>,
  ) {
    return this.service.deposits(q);
  }
  @Post("deposits")
  @ApiBody({ schema: schema(CreateDeposit) })
  @ApiCreatedResponse({ schema: schema(Deposit) })
  deposit(
    @Body(pipe(CreateDeposit)) body: CreateDeposit,
    @CurrentUser() user: User,
  ) {
    return this.service.createDeposit(body, user.id);
  }
  @Post("deposits/:id/refund")
  @HttpCode(200)
  @idDocs()
  @ApiBody({ schema: schema(RefundDeposit) })
  @ApiOkResponse({ schema: schema(Deposit) })
  refund(
    @Param("id", pipe(Uuid)) id: string,
    @Body(pipe(RefundDeposit)) body: RefundDeposit,
    @CurrentUser() user: User,
  ) {
    return this.service.refund(id, body, user.id);
  }
  @Post("deposits/:id/cancel")
  @HttpCode(200)
  @idDocs()
  @ApiBody({ schema: schema(FinanceCancel) })
  @ApiOkResponse({ schema: schema(Deposit) })
  cancelDeposit(
    @Param("id", pipe(Uuid)) id: string,
    @Body(pipe(FinanceCancel)) body: z.infer<typeof FinanceCancel>,
    @CurrentUser() user: User,
  ) {
    return this.service.cancelDeposit(id, body.reason, user.id);
  }
  @Get("reservations/:id/folio")
  @idDocs()
  @queryDocs(FolioQuery)
  @ApiOkResponse({ schema: schema(Folio) })
  folio(
    @Param("id", pipe(Uuid)) id: string,
    @Query(pipe(FolioQuery)) q: z.infer<typeof FolioQuery>,
  ) {
    return this.service.folio(id, q.reservationRoomId);
  }
  @Post("invoices")
  @ApiBody({ schema: schema(CreateInvoice) })
  @ApiCreatedResponse({ schema: schema(Invoice) })
  @ApiOperation({
    description:
      "totalVnd = sum(lines) − applied deposits exactly. Payments plus available reservation credit must cover total; excess payments become guest credit for subsequent invoices. Cancellation restores consumed credit. Print returns server-rendered A4 HTML.",
  })
  invoice(
    @Body(pipe(CreateInvoice)) body: CreateInvoice,
    @CurrentUser() user: User,
  ) {
    return this.service.invoice(body, user.id);
  }
  @Post("invoices/:id/cancel")
  @HttpCode(200)
  @idDocs()
  @ApiBody({ schema: schema(FinanceCancel) })
  @ApiOkResponse({ schema: schema(Invoice) })
  cancelInvoice(
    @Param("id", pipe(Uuid)) id: string,
    @Body(pipe(FinanceCancel)) body: z.infer<typeof FinanceCancel>,
    @CurrentUser() user: User,
  ) {
    return this.service.cancelInvoice(id, body.reason, user.id);
  }
  @Get("invoices")
  @queryDocs(InvoiceSearchQuery)
  @ApiOkResponse({ schema: schema(InvoiceSearchResponse) })
  invoices(
    @Query(pipe(InvoiceSearchQuery)) q: z.infer<typeof InvoiceSearchQuery>,
  ) {
    return this.service.invoices(q);
  }
  @Get("invoices/:id")
  @idDocs()
  @ApiOperation({
    summary:
      "Read one invoice as JSON, including financial details and actor names",
  })
  @ApiOkResponse({ schema: schema(Invoice) })
  invoiceById(@Param("id", pipe(Uuid)) id: string) {
    return this.service.invoiceById(id);
  }
  @Post("payment-transfers")
  @ApiBody({ schema: schema(CreatePaymentTransfer) })
  @ApiCreatedResponse({ schema: schema(PaymentTransfer) })
  transfer(
    @Body(pipe(CreatePaymentTransfer)) body: CreatePaymentTransfer,
    @CurrentUser() user: User,
  ) {
    return this.service.transfer(body, user.id);
  }
  @Post("payment-transfers/:id/cancel")
  @HttpCode(200)
  @idDocs()
  @ApiBody({ schema: schema(FinanceCancel) })
  @ApiOkResponse({ schema: schema(PaymentTransfer) })
  cancelTransfer(
    @Param("id", pipe(Uuid)) id: string,
    @Body(pipe(FinanceCancel)) body: z.infer<typeof FinanceCancel>,
    @CurrentUser() user: User,
  ) {
    return this.service.cancelTransfer(id, body.reason, user.id);
  }
  @Get("payment-vouchers")
  @queryDocs(PaymentVoucherSearchQuery)
  @ApiOkResponse({ schema: schema(PaymentVoucherSearchResponse) })
  vouchers(
    @Query(pipe(PaymentVoucherSearchQuery))
    q: z.infer<typeof PaymentVoucherSearchQuery>,
  ) {
    return this.service.vouchers(q);
  }
  @Post("payment-vouchers")
  @ApiBody({ schema: schema(CreatePaymentVoucher) })
  @ApiCreatedResponse({ schema: schema(PaymentVoucher) })
  createVoucher(
    @Body(pipe(CreatePaymentVoucher)) body: CreatePaymentVoucher,
    @CurrentUser() user: User,
  ) {
    return this.service.createVoucher(body, user.id);
  }
  @Get("payment-vouchers/:id")
  @idDocs()
  @ApiOkResponse({ schema: schema(PaymentVoucher) })
  voucher(@Param("id", pipe(Uuid)) id: string) {
    return this.service.voucher(id);
  }
  @Patch("payment-vouchers/:id")
  @idDocs()
  @ApiBody({ schema: schema(UpdatePaymentVoucher) })
  @ApiOkResponse({ schema: schema(PaymentVoucher) })
  updateVoucher(
    @Param("id", pipe(Uuid)) id: string,
    @Body(pipe(UpdatePaymentVoucher)) body: UpdatePaymentVoucher,
  ) {
    return this.service.updateVoucher(id, body);
  }
  @Delete("payment-vouchers/:id")
  @idDocs()
  @ApiBody({ schema: schema(FinanceCancel) })
  @ApiOkResponse({ schema: schema(PaymentVoucher) })
  removeVoucher(
    @Param("id", pipe(Uuid)) id: string,
    @Body(pipe(FinanceCancel)) body: z.infer<typeof FinanceCancel>,
    @CurrentUser() user: User,
  ) {
    return this.service.removeVoucher(id, body.reason, user.id);
  }
  @Post("payment-vouchers/:id/cancel")
  @HttpCode(200)
  @idDocs()
  @ApiBody({ schema: schema(FinanceCancel) })
  @ApiOkResponse({ schema: schema(PaymentVoucher) })
  cancelVoucher(
    @Param("id", pipe(Uuid)) id: string,
    @Body(pipe(FinanceCancel)) body: z.infer<typeof FinanceCancel>,
    @CurrentUser() user: User,
  ) {
    return this.service.removeVoucher(id, body.reason, user.id, true);
  }
  @Get("debts")
  @queryDocs(DebtQuery)
  @ApiOperation({
    description:
      "Công nợ theo công ty [cần xác nhận]: số dư công ty trả/Nợ thanh toán cộng các khoản thanh toán ghi nợ của hóa đơn PAID.",
  })
  @ApiOkResponse({ schema: schema(DebtResponse) })
  debts(@Query(pipe(DebtQuery)) q: z.infer<typeof DebtQuery>) {
    return this.service.debts(q.companyId);
  }
}
