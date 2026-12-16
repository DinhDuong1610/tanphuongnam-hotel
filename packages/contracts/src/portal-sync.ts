import { z } from 'zod';
import { IsoDate, IsoDateTime, PageQuery, Uuid, page } from './common';

/**
 * KBTT portal sync (docs/design/05-sync-kbtt.md).
 * Flow: web page -> Chrome extension (fetches tbltkbtt portal with the user's own session)
 * -> web page -> these API endpoints. The portal token never reaches our server.
 */
export const PortalKind = z.enum(['VN', 'FOREIGN']);
export type PortalKind = z.infer<typeof PortalKind>;

// The portal returns some code fields as numbers (e.g. noiCuTru, lyDoCuTru): accept both, normalize to string.
const s = z.union([z.string(), z.number()]).transform(String).nullish();
const n = z.union([z.number(), z.string()]).nullish();

/** Raw row of `client-service/kbtt-vn/ls-khai-bao` / `get-all-by-cslt`. Unknown fields allowed. */
export const PortalVnRow = z
  .object({
    id: z.string().min(1),
    hoTen: z.string(),
    quocTich: s,
    gioiTinh: s, // 'M' | 'F'
    ngayThangNamSinh: s,
    loaiGiayTo: n, // 1 = CCCD
    soGiayTo: s,
    tenGiayToKhac: s,
    soDienThoai: s,
    diaChi: s,
    noiCuTru: s,
    maTT: s,
    maPX: s,
    lyDoCuTru: s,
    lyDoChiTiet: s,
    ghiChu: s,
    soPhong: s,
    ngayDenCslt: s,
    ngayDiDuKien: s,
    ngayDiCslt: s,
    regDate: s,
    lastUpdate: s,
    tenNguoiNhap: s,
  })
  .passthrough();
export type PortalVnRow = z.infer<typeof PortalVnRow>;

/** Raw row of `client-service/kbtt/ls-khai-bao` / `get-all-by-cslt`. Unknown fields allowed. */
export const PortalForeignRow = z
  .object({
    id: z.string().min(1),
    hoTen: z.string(),
    quocTich: s, // ISO3
    soHoChieu: s,
    gioiTinh: s,
    ngayThangNamSinh: s,
    loaiNgayThangNamSinh: s,
    soPhong: s,
    ngayDenCslt: s,
    ngayDiDuKien: s,
    ngayDiCslt: s,
    thoiHanTamTru: s,
    trangThai: s,
    regDate: s,
    lastUpdate: s,
    tenNguoiNhap: s,
    treEmCount: n,
  })
  .passthrough();
export type PortalForeignRow = z.infer<typeof PortalForeignRow>;

export const PortalSyncTrigger = z.enum(['AUTO', 'MANUAL']);
export const PortalSyncRunStatus = z.enum(['RUNNING', 'SUCCESS', 'FAILED']);

/** POST /portal-sync/runs */
export const PortalSyncRunStartRequest = z.object({ trigger: PortalSyncTrigger }).strict();
export type PortalSyncRunStartRequest = z.infer<typeof PortalSyncRunStartRequest>;

export const PortalSyncRun = z.object({
  id: Uuid,
  trigger: PortalSyncTrigger,
  status: PortalSyncRunStatus,
  startedAt: IsoDateTime,
  finishedAt: IsoDateTime.nullable(),
  startedByName: z.string().nullable(),
  received: z.number().int(),
  created: z.number().int(), // new declarations
  updated: z.number().int(),
  staysCreated: z.number().int(),
  skipped: z.number().int(),
  error: z.string().nullable(),
});
export type PortalSyncRun = z.infer<typeof PortalSyncRun>;

/** POST /portal-sync/runs/:id/batches — max 1000 rows per call. */
export const PortalSyncBatchRequest = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('VN'), rows: z.array(PortalVnRow).max(1000) }).strict(),
  z.object({ kind: z.literal('FOREIGN'), rows: z.array(PortalForeignRow).max(1000) }).strict(),
]);
export type PortalSyncBatchRequest = z.infer<typeof PortalSyncBatchRequest>;
export const PortalSyncBatchResponse = z.object({
  received: z.number().int(),
  created: z.number().int(),
  updated: z.number().int(),
  staysCreated: z.number().int(),
  skipped: z.array(z.object({ portalId: z.string(), reason: z.string() })),
});
export type PortalSyncBatchResponse = z.infer<typeof PortalSyncBatchResponse>;

/** POST /portal-sync/runs/:id/finish */
export const PortalSyncFinishRequest = z
  .object({ status: z.enum(['SUCCESS', 'FAILED']), error: z.string().max(500).optional() })
  .strict();
export type PortalSyncFinishRequest = z.infer<typeof PortalSyncFinishRequest>;

/** GET /portal-sync/status — page uses `fetchFrom` to choose the history window. */
export const PortalSyncStatus = z.object({
  lastRun: PortalSyncRun.nullable(),
  lastSuccessAt: IsoDateTime.nullable(),
  /** Never synced -> backfill start (2025-01-01); else lastSuccess date minus 3 days. */
  fetchFrom: IsoDate,
  intervalMinutes: z.number().int(), // 60
  counts: z.object({ VN: z.number().int(), FOREIGN: z.number().int() }),
});
export type PortalSyncStatus = z.infer<typeof PortalSyncStatus>;

/** GET /portal-sync/declarations */
export const PortalDeclarationQuery = PageQuery.extend({
  kind: PortalKind.optional(),
  from: IsoDate.optional(), // arrival date range (business TZ)
  to: IsoDate.optional(),
  room: z.string().max(10).optional(),
  q: z.string().max(100).optional(), // name or document number
  stayStatus: z.enum(['IN_HOUSE', 'CHECKED_OUT']).optional(),
}).strict();
export type PortalDeclarationQuery = z.infer<typeof PortalDeclarationQuery>;

export const PortalDeclarationRow = z.object({
  id: Uuid,
  kind: PortalKind,
  portalId: z.string(),
  fullName: z.string(),
  dob: IsoDate.nullable(),
  gender: z.enum(['MALE', 'FEMALE']).nullable(),
  nationalityIso3: z.string().nullable(),
  documentNumber: z.string().nullable(),
  roomNumber: z.string().nullable(),
  arrivalAt: IsoDateTime.nullable(),
  expectedDepartureAt: IsoDateTime.nullable(),
  departedAt: IsoDateTime.nullable(),
  registeredAt: IsoDateTime.nullable(),
  enteredBy: z.string().nullable(),
  portalStatus: z.string().nullable(), // foreign: trangThai
  reservationId: Uuid.nullable(),
  reservationCode: z.string().nullable(),
  syncedAt: IsoDateTime,
});
export type PortalDeclarationRow = z.infer<typeof PortalDeclarationRow>;
export const PortalDeclarationPage = page(PortalDeclarationRow);
export type PortalDeclarationPage = z.infer<typeof PortalDeclarationPage>;

/**
 * window.postMessage bridge between the web page and the extension's content script.
 * Page -> extension: { source: 'tpn-web', id, type, ...payload }
 * Extension -> page: { source: 'tpn-kbtt-ext', id, ok, ... }
 */
export const KbttExtRequest = z.discriminatedUnion('type', [
  z.object({ type: z.literal('PING') }),
  z.object({
    type: z.literal('FETCH'),
    kind: PortalKind,
    endpoint: z.enum(['history', 'current']),
    dateFrom: IsoDate.optional(), // history only
    dateTo: IsoDate.optional(),
    page: z.number().int().min(0),
    size: z.number().int().min(1).max(1000),
  }),
  z.object({ type: z.literal('OPEN_LOGIN') }),
]);
export type KbttExtRequest = z.infer<typeof KbttExtRequest>;
export const KbttExtError = z.enum(['NOT_LOGGED_IN', 'PORTAL_ERROR', 'TIMEOUT']);
export const KbttExtResponse = z.union([
  z.object({ ok: z.literal(true), version: z.string(), loggedIn: z.boolean() }), // PING
  z.object({ ok: z.literal(true), content: z.array(z.record(z.string(), z.unknown())), totalElements: z.number().int() }), // FETCH
  z.object({ ok: z.literal(true) }), // OPEN_LOGIN
  z.object({ ok: z.literal(false), error: KbttExtError, message: z.string().optional() }),
]);
export type KbttExtResponse = z.infer<typeof KbttExtResponse>;
