import { z } from 'zod';
import { Uuid } from './common';

/** POST /auth/login — sets httpOnly session cookie `tpn_session`. 401 on bad credentials, 423 when locked. */
export const LoginRequest = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

export const CurrentUser = z.object({
  id: Uuid,
  username: z.string(),
  fullName: z.string(),
  mustChangePassword: z.boolean(),
});
export type CurrentUser = z.infer<typeof CurrentUser>;

/** Response of POST /auth/login and GET /auth/me */
export const SessionResponse = z.object({ user: CurrentUser });
export type SessionResponse = z.infer<typeof SessionResponse>;

/** POST /auth/change-password — 204 */
export const ChangePasswordRequest = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequest>;

/** POST /auth/logout — 204, clears cookie. */
