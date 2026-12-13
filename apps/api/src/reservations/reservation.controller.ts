import {
  Body,
  Controller,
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
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiResponse,
} from "@nestjs/swagger";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";
import {
  AssignRoomRequest,
  AvailabilityQuery,
  AvailabilityResponse,
  CancelRequest,
  CreateGroupReservationRequest,
  CreateIndividualReservationRequest,
  Reservation,
  ReservationRoom,
  ReservationSearchQuery,
  ReservationSearchResponse,
  UpdateReservationRequest,
  UpdateReservationRoomRequest,
  Uuid,
  ApiError,
  type CurrentUser as User,
} from "@tpn/contracts";
import { z } from "zod";
import { CurrentUser } from "../auth/auth.guard";
import {
  ZodValidationPipe,
  ZodPatchValidationPipe,
} from "../common/validation";
import { availabilityQuery, searchQuery } from "./reservation.helpers";
import { ReservationService } from "./reservation.service";

const schema = (value: z.ZodType) =>
  z.toJSONSchema(value, { target: "openapi-3.0" }) as SchemaObject;
const idPipe = new ZodValidationPipe(Uuid);
const reservationResponse = { schema: schema(Reservation) };
const roomResponse = { schema: schema(ReservationRoom) };
// Shared schemas document every query field, including repeated state parameters.
function queryDocs(value: z.ZodType) {
  const json = schema(value);
  return (target: object, key: string, descriptor: PropertyDescriptor) => {
    for (const [name, property] of Object.entries(json.properties ?? {})) {
      ApiQuery({
        name,
        required: json.required?.includes(name) ?? false,
        schema: property,
      })(target, key, descriptor);
    }
  };
}

@ApiTags("reservations")
@ApiCookieAuth()
@ApiResponse({
  status: 400,
  schema: schema(ApiError),
  description: "Invalid input",
})
@ApiResponse({
  status: 404,
  schema: schema(ApiError),
  description: "Unknown record",
})
@ApiResponse({
  status: 409,
  schema: schema(ApiError),
  description: "ROOM_OVERLAP",
})
@ApiResponse({
  status: 422,
  schema: schema(ApiError),
  description: "Business rule violation",
})
@Controller()
export class ReservationController {
  constructor(
    @Inject(ReservationService) private readonly service: ReservationService,
  ) {}

  @Get("reservations")
  @queryDocs(ReservationSearchQuery)
  @ApiOkResponse({ schema: schema(ReservationSearchResponse) })
  search(
    @Query(new ZodValidationPipe(searchQuery))
    query: z.infer<typeof ReservationSearchQuery>,
  ) {
    return this.service.search(query);
  }

  @Get("availability")
  @queryDocs(AvailabilityQuery)
  @ApiOkResponse({ schema: schema(AvailabilityResponse) })
  availability(
    @Query(new ZodValidationPipe(availabilityQuery))
    query: z.infer<typeof AvailabilityQuery>,
  ) {
    return this.service.availability(query);
  }

  @Post("reservations/individual")
  @ApiBody({ schema: schema(CreateIndividualReservationRequest) })
  @ApiCreatedResponse(reservationResponse)
  individual(
    @Body(new ZodValidationPipe(CreateIndividualReservationRequest.strict()))
    input: CreateIndividualReservationRequest,
    @CurrentUser() user: User,
  ) {
    return this.service.individual(input, user.id);
  }

  @Post("reservations/group")
  @ApiBody({ schema: schema(CreateGroupReservationRequest) })
  @ApiCreatedResponse(reservationResponse)
  group(
    @Body(new ZodValidationPipe(CreateGroupReservationRequest.strict()))
    input: CreateGroupReservationRequest,
    @CurrentUser() user: User,
  ) {
    return this.service.group(input, user.id);
  }

  @Get("reservations/:id")
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse(reservationResponse)
  get(@Param("id", idPipe) id: string) {
    return this.service.get(id);
  }

  @Patch("reservations/:id")
  @ApiParam({ name: "id", format: "uuid" })
  @ApiBody({ schema: schema(UpdateReservationRequest) })
  @ApiOkResponse(reservationResponse)
  update(
    @Param("id", idPipe) id: string,
    @Body(new ZodPatchValidationPipe(UpdateReservationRequest.strict()))
    input: z.infer<typeof UpdateReservationRequest>,
  ) {
    return this.service.update(id, input);
  }

  @Patch("reservation-rooms/:rid")
  @ApiParam({ name: "rid", format: "uuid" })
  @ApiBody({ schema: schema(UpdateReservationRoomRequest) })
  @ApiOkResponse(roomResponse)
  updateRoom(
    @Param("rid", idPipe) rid: string,
    @Body(new ZodPatchValidationPipe(UpdateReservationRoomRequest.strict()))
    input: z.infer<typeof UpdateReservationRoomRequest>,
    @CurrentUser() user: User,
  ) {
    return this.service.updateRoom(rid, input, user.id);
  }

  @Post("reservations/:id/rooms/:rid/assign")
  @HttpCode(200)
  @ApiParam({ name: "id", format: "uuid" })
  @ApiParam({ name: "rid", format: "uuid" })
  @ApiBody({ schema: schema(AssignRoomRequest) })
  @ApiOkResponse(reservationResponse)
  assign(
    @Param("id", idPipe) id: string,
    @Param("rid", idPipe) rid: string,
    @Body(new ZodValidationPipe(AssignRoomRequest.strict()))
    input: z.infer<typeof AssignRoomRequest>,
    @CurrentUser() user: User,
  ) {
    return this.service.assign(id, rid, input.roomId, user.id);
  }

  @Post("reservations/:id/auto-assign")
  @HttpCode(200)
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse(reservationResponse)
  autoAssign(@Param("id", idPipe) id: string) {
    return this.service.autoAssign(id);
  }

  @Post("reservations/:id/confirm")
  @HttpCode(200)
  @ApiParam({ name: "id", format: "uuid" })
  @ApiOkResponse(reservationResponse)
  confirm(@Param("id", idPipe) id: string) {
    return this.service.confirm(id);
  }

  @Post("reservations/:id/cancel")
  @HttpCode(200)
  @ApiParam({ name: "id", format: "uuid" })
  @ApiBody({ schema: schema(CancelRequest) })
  @ApiOkResponse(reservationResponse)
  cancel(
    @Param("id", idPipe) id: string,
    @Body(new ZodValidationPipe(CancelRequest.strict()))
    input: z.infer<typeof CancelRequest>,
    @CurrentUser() user: User,
  ) {
    return this.service.cancel(id, input.reason, user.id);
  }

  @Post("reservation-rooms/:rid/cancel")
  @HttpCode(200)
  @ApiParam({ name: "rid", format: "uuid" })
  @ApiBody({ schema: schema(CancelRequest) })
  @ApiOkResponse(roomResponse)
  cancelRoom(
    @Param("rid", idPipe) rid: string,
    @Body(new ZodValidationPipe(CancelRequest.strict()))
    input: z.infer<typeof CancelRequest>,
    @CurrentUser() user: User,
  ) {
    return this.service.roomAction(rid, "cancel", user.id, input.reason);
  }

  @Post("reservation-rooms/:rid/no-show")
  @HttpCode(200)
  @ApiParam({ name: "rid", format: "uuid" })
  @ApiOkResponse(roomResponse)
  noShow(@Param("rid", idPipe) rid: string, @CurrentUser() user: User) {
    return this.service.roomAction(rid, "no-show", user.id);
  }

  @Post("reservation-rooms/:rid/revert-no-show")
  @HttpCode(200)
  @ApiParam({ name: "rid", format: "uuid" })
  @ApiOkResponse(roomResponse)
  revertNoShow(@Param("rid", idPipe) rid: string, @CurrentUser() user: User) {
    return this.service.roomAction(rid, "revert-no-show", user.id);
  }
}
