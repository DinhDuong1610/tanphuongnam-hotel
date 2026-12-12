import { z } from "zod";
import {
  ChangePasswordRequest,
  LoginRequest,
  SessionResponse,
} from "@tpn/contracts";
import type { SchemaObject } from "@nestjs/swagger/dist/interfaces/open-api-spec.interface";

// Zod 4 exports OpenAPI 3-compatible JSON Schema directly, avoiding duplicate DTOs.
const schema = (value: z.ZodType): SchemaObject =>
  z.toJSONSchema(value, { target: "openapi-3.0" }) as SchemaObject;
export const loginSchema = schema(LoginRequest);
export const passwordSchema = schema(ChangePasswordRequest);
export const sessionSchema = schema(SessionResponse);
