# Backend API workspace

PostgreSQL schema, Prisma 7.10.1 client/pg adapter, migrations and bootstrap seed.
NestJS 11 HTTP API with session authentication, OpenAPI and structured logging.

## Local setup

From the repository root (Node 22.12+):

```powershell
npm install
Copy-Item .env.example apps/api/.env
npm run db:reset -w @tpn/api
npm run db:seed -w @tpn/api
npm run dev -w @tpn/api
npm run lint -- --filter=@tpn/api
npm run typecheck -- --filter=@tpn/api
npm test -- --filter=@tpn/api
```

`db:reset` deletes the configured database schema, deploys migrations, generates
the client and seeds. It rejects production and databases other than local
`tpn` / `tpn_test`. `db:migrate` deploys migrations without resetting data.
`db:migrate:dev -- --name <name>` creates subsequent development migrations.
`db:seed` builds the seed before running Prisma's configured seed command.

Set `DATABASE_URL` for development and a **separate** `TEST_DATABASE_URL` ending
in `/tpn_test` for integration tests. Tests refuse to use the development URL,
reset the test schema before the suite, and run against PostgreSQL (no mocks).
They leave test fixtures behind for inspection; each run resets them again.
The SQL migrations install `btree_gist`; the DB user needs extension privileges.
Vitest `globalSetup` resets/migrates/seeds the test database once per run.
`setup-env.ts` selects the test URL before importing the Nest configuration;
the HTTP suite additionally checks `current_database()` before every test.

Set `SEED_DEFAULT_PASSWORD` before provisioning users. Outside production the
bootstrap fallback is `ChangeMe@123`; production requires an explicit value.
All seeded accounts must change their password. Rerunning seed creates missing
records without overwriting credentials, edited catalog values, or counters.
USD's initial VND exchange rate of 25000 is a placeholder.

## Catalog and pricing (BE-03)

All endpoints below use `/api/v1` and require the `tpn_session` cookie:

- `GET /catalog`: dropdown lists, companies with contacts, active users only.
  Sends a content-derived `ETag` and `Cache-Control: private, max-age=60`;
  `If-None-Match` supports 304 revalidation. After editing rates or adding a
  company/contact, clients should invalidate their catalog cache immediately.
- `GET /room-classes` and `PATCH /room-classes/:id`: the patch accepts
  `{ rackRateVnd, rackRateUsd, stdPersons? }`. Prices must be nonnegative;
  VND is an integer and USD is a decimal string. Returns the latest editor's
  full name and timestamp with `+07:00`. Existing room nights are untouched.
- `GET /pricing/quote?roomClassId=UUID&from=2026-12-13&to=2026-12-16`:
  departure date is exclusive; day use counts as one night. Optional
  `priceTypeId` selects FOC, and `priceVnd` overrides the nightly VND amount
  (including zero). A VND-only override retains the room class's USD rack rate.
- `POST /companies` and `POST /companies/:id/contacts`: contract-validated
  quick-add operations returning the company with its contacts. Duplicate
  company codes return `409 CONFLICT`; unknown parent IDs return 404.

`src/pricing/pricing.service.ts` exports the pure `PricingService.calculate`
calculator, also registered/exported through Nest. BE-05 can pass a rack-rate
snapshot, offset-aware arrival/departure timestamps (or `Date` instants),
`priceType: { isFoc }`, `fixedPrice`, optional `priceVnd`/`priceUsd`,
`discountPercent` (integer 0–100) and `discountAmountVnd`.
It returns `{ nights, totalVnd }`; each night includes the hotel calendar
`stayDate`, bigint `priceVnd`, two-digit `priceUsd`, and `RACK`/`MANUAL` source.
Persist these nights when creating reservations; do not recalculate existing
nights from later rack rates. FOC has source `RACK` and overrides both currencies.
Fixed pricing requires a VND price; omitted manual USD retains the rack rate.
Discounts apply once after summing the nights, with half-up percentage rounding
using bigint arithmetic and a zero floor on the final total.

`src/common/serialize.ts` provides reusable safe bigint-to-number, exact
USD-to-string and hotel date/timestamp serializers. HTTP responses are parsed
with shared schemas, stripping database-only fields.

For a fresh worktree, build contracts first with `npm run build -w @tpn/contracts`.
Run `npm run lint -w @tpn/api`, `npm run typecheck -w @tpn/api`,
`npm test -w @tpn/api`, and `npm run e2e -w @tpn/api`. E2E runs both the
authentication and catalog/pricing HTTP suites against the separate test DB.

## Data conventions

- Prisma uses camelCase, PostgreSQL uses snake_case, and business references
  have foreign keys with restrictive deletion. Financial tables additionally
  reject hard deletes with a trigger; use cancellation/soft deletion instead.
- `createdBy`, cancellation/deletion/refund actors and price editors reference
  user UUIDs. Nullable creation actors support system bootstrap/import.
- `amount` and `refundAmount` hold integer VND; `amountUsd` and `refundAmountUsd`
  hold USD `numeric(12,2)`. `currencyCode` selects the applicable original amount;
  `exchangeRate` is integer VND per unit. `amountVnd` stores converted VND when
  the design calls for it. Do not convert monetary values through float math.
- All instants use `timestamptz`; birthdays/stay dates/accounting dates use SQL
  `date`. Interpret business dates using `Asia/Ho_Chi_Minh` in the HTTP layer.
- Room rates are snapshotted in `room_night`; changes to `room_class` must not
  retroactively update existing nights.
- The exclusion constraint occupies `[arrival_at, departure_at)` for all room
  statuses except `CANCELLED` and `NO_SHOW`. Assigning/reactivating a room also
  passes through this constraint. Future API code should translate SQLSTATE
  `23P01` into the contract's room-overlap response.
- BR-07 room availability and BR-08 virtual-room reporting/declaration rules
  remain service-layer work; the catalog provides `hkStatus` and `isVirtual`.
- No reliable legacy sale-place/contact values were supplied, so those tables
  start empty. Nation names come from `i18n-iso-countries` Vietnamese/English
  locale data; `VNM` is explicitly named `Việt Nam`.

## HTTP / BE-02 handoff

- `GET http://localhost:4000/api/v1/health` checks the database connection.
- OpenAPI UI: `http://localhost:4000/api/docs`; JSON: `/api/docs-json`.
- `POST /api/v1/auth/login` accepts `{ "username": "minh", "password": "<seed password>" }`.
  Outside production the seed password defaults to `ChangeMe@123`.
  Responses from login and `GET /api/v1/auth/me` match `SessionResponse`.
- Use the returned `tpn_session` cookie for `me`, `logout`, and `change-password`.
  Password change accepts `currentPassword` and `newPassword`; change and logout
  return 204. A password change revokes other sessions and keeps the current one.
- Cookies are httpOnly, SameSite=Lax, path `/`, Secure in production.
  Both cookie and database expiry slide 12 hours on authenticated requests.
  Only SHA-256 token hashes are stored. Expired rows are rejected; automatic
  cleanup of historical expired rows is left to a later operational job.
- Five consecutive wrong passwords lock an account for 15 minutes; successful
  login resets the counter. Row locks serialize concurrent attempts. Login is
  limited to ten requests/minute/IP using the default in-memory throttler store.
  Multiple API replicas need a shared throttler store before scaling out.
- `API_PORT` defaults to 4000, `WEB_ORIGIN` to `http://localhost:3000`.
  State changes reject untrusted Origin / cross-site Fetch Metadata headers;
  browser clients should send JSON bodies and credentialed requests.
- `TRUST_PROXY_HOPS=0` is safe for direct local access. Set `1` for one trusted
  Caddy proxy only when direct external API access is blocked; do not trust
  arbitrary forwarded IP headers. This ensures per-client-IP throttling.
- Pino omits request bodies, headers, query strings and raw error objects;
  it also redacts password, cookie and `idNumber` fields. `LOG_LEVEL` defaults
  to `info`; tests use `silent`. Never add personal data to log messages.
- `ZodValidationPipe` works with `@Body`, `@Query`, `@Param` and shared contracts.
  Auth responses are parsed at runtime and in tests. Swagger schemas are
  generated from shared Zod 4 schemas with `z.toJSONSchema` (OpenAPI 3 target),
  attached via explicit Swagger decorators; no duplicate DTO contract layer.
- `PrismaModule` is global; Nest shutdown hooks disconnect the pg adapter.
  `CodeSequenceService` is exported by AppModule for future feature modules.
  Codes consume the seeded next value atomically in a transaction. Six-digit
  exhaustion is rejected with BUSINESS_RULE instead of returning wider codes.
- `npm run build -w @tpn/api` then `npm run start -w @tpn/api` runs compiled JS.
  `npm run e2e -w @tpn/api` runs the HTTP suite; `npm test -w @tpn/api` also
  covers database integrity, code-sequence concurrency and foundation units.

BE-02 is complete; no schema or shared contract changes are required. Shared
`docs/ai/HANDOFF.md` and `TASKS.md` are outside this task's allowed write paths;
the Lead should sync their status from the final BE-02 outbox report.

## BE-04 board handoff

- `GET /api/v1/frontdesk/board?from=YYYY-MM-DD&days=14|21|31` requires
  the session cookie. Unknown query keys and impossible calendar dates return
  `400 VALIDATION_ERROR`. Swagger includes query, response and cookie security.
- Window and today's counters use `Asia/Ho_Chi_Minh`, independently of server TZ.
  Windows are start-inclusive/end-exclusive. Day-use bars keep their actual
  timestamps and occupy their arrival day; the client clips bars for display.
- Counters count assigned, non-cancelled bars overlapping today's calendar window,
  including departure-day bars until their departure instant. Unassigned bars do
  not count as occupied rooms. LOCK counts housekeeping blocks independently;
  EMPTY may therefore include a locked room. Counters remain for today even when
  the visible window excludes today.
- Only ACTIVE reservation-wide deposits (`reservationRoomId = null`) or deposits
  on the particular room affect its display status. A missing actual checkout
  timestamp falls back to CHECKED_OUT. Missing representative names use company,
  booker, then reservation code. Only full names are selected from guest records.
- Prisma batches room/stay relations; there are no queries inside the row loop.
  The response is parsed with `BoardResponse`, using shared timestamp serializers;
  this contract has no money fields requiring VND serialization.
- Build the shared dependency first in a fresh worktree:
  `npm run build -w @tpn/contracts`. Then run API lint/typecheck/test/e2e.
  PowerShell timezone regression: `$env:TZ='Pacific/Honolulu'; npm test -w @tpn/api`.
  Tests reset only `TEST_DATABASE_URL` (`tpn_test`) through the existing globalSetup.
- BE-04 is implemented; no remaining backend work or contract changes. Lead should
  update `docs/ai/HANDOFF.md` and `docs/ai/TASKS.md` from the main-repo BE-04 report:
  the task explicitly excludes writes to `docs/`.

## BE-01 handoff (historical)

Schema, migrations, catalog/bootstrap seed and PostgreSQL integrity tests are
implemented. Next: BE-02 auth/HTTP integration using `createDatabase()` from
`src/database.ts`. No contracts were changed and no HTTP endpoints were added.
Use the main repository `.agents/outbox/BE-01.md` for final verification results
and the commit identifier. Shared `docs/ai` files are outside BE-01's write scope.

In the restricted Windows runner, Prisma cache commands may need
`$env:APPDATA="$env:TEMP/tpn-be01-appdata"`; npm may need
`$env:npm_config_cache="$env:TEMP/tpn-be01-npm"`. These are runner-specific
workarounds and are not required on an ordinary developer machine.
