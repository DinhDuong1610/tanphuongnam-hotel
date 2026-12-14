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

## BE-05 reservation handoff

All reservation routes are under `/api/v1`, require the session cookie, and are
included in Swagger. Mutations returning a reservation use `Reservation`; room
PATCH/cancel/no-show/revert return `ReservationRoom`. POST state/assignment
operations return 200; creation returns 201.

- `POST /reservations/individual`, `POST /reservations/group`: W/B codes from
  `CodeSequenceService`; each group's quantity is expanded into exactly that
  many room slots. A group's slots start unassigned. Pricing is snapshotted with
  `PricingService.calculate`; rooms on the same group line share one quote.
  Immediate individual check-in requires a room and a representative guest.
- `GET/PATCH /reservations/:id`; `PATCH /reservation-rooms/:rid`: the latter
  supports distinct group-room dates, occupancy, pricing and guest links using
  the existing shared contract. PATCH only changes explicitly supplied keys:
  `ZodPatchValidationPipe` prevents Zod 4 partial-schema defaults from resetting
  omitted header flags, currency, discounts and fixed-price fields.
- `POST /reservations/:id/rooms/:rid/assign`, `.../auto-assign`: same-class,
  bookable inventory only; existing tentative/confirmed slots are assigned.
  Auto-assignment is atomic: insufficient inventory returns 422 without partial
  assignment. Assigned room changes record a keep-price `room_move`; in-house
  moves belong to the later stay API. Parent row locks serialize all edits to
  the same reservation, inventory locks serialize competing assignment, and
  PostgreSQL exclusion constraints remain the authority for 409 ROOM_OVERLAP.
- `POST /reservations/:id/confirm`: only tentative children become confirmed.
  A confirmed header cannot be unset with PATCH. Room no-show requires CONFIRMED;
  revert restores CONFIRMED and rechecks inventory plus the DB overlap guard.
- Room and whole-reservation cancellation accept `{ reason? }` and retain child
  rows, nights, cancellation actor and timestamp. In-house/checked-out rooms
  cannot be cancelled. Whole cancellation includes no-show children; repeat
  cancellation preserves the original cancellation metadata.
- `GET /reservations`: F5 filters, case-insensitive text matching, repeated
  `state` parameters (single `state=ASSIGNED` also works), stable newest-created
  ordering, pagination over room rows. A guest filter applies to the matching
  room. Date filter end dates are inclusive in the hotel's timezone.
- `GET /availability?from=YYYY-MM-DD&to=YYYY-MM-DD[&roomClassId=UUID]`:
  checks the complete hotel-calendar interval `[from 00:00, to 00:00)`; `to` must
  be later than `from`. A stay departing during the arrival day still blocks
  this complete-day interval until its actual departure; exact timestamp room
  assignment can allow the later, back-to-back stay. CLEAN/DIRTY/CLEANING rooms
  are bookable; OUT_OF_ORDER/REPAIR/LOCKED are excluded from free inventory.
  Total counts all rooms including blocked/virtual inventory (this is inventory,
  not the occupancy report). Rates are current rack VND values.

Editing metadata, occupancy, guests or discounts does not refresh room-night
prices. A date-only change preserves overlapping nights and extends with the
original first-night rate/source. Explicit class/price-type/fixed-price/rate
changes reprice with the calculator; financial invoices block date/rate/discount
edits. Unbilled nights outside an edited interval may be removed, while financial
records are never deleted. Existing guest IDs reuse the profile without changing
its global identity fields; adult/child belongs to the reservation guest link.

Room totals use persisted nights and bigint half-up discounts. Deposits shown
on a room are ACTIVE deposits explicitly allocated to that room, converted
using their stored exchange rate; reservation-wide deposits set search's
`hasDeposit` but are not duplicated into every room's balance. Paid amounts are
PAID invoice-line amounts for that room; the detailed settlement/transfer folio
belongs to the later finance API.

Regression commands (PowerShell, separate `tpn_test` database only):

```powershell
npm run build -w @tpn/contracts
$env:TZ='Pacific/Honolulu'
npm run lint -w @tpn/api
npm run typecheck -w @tpn/api
npm test -w @tpn/api -- --reporter=verbose
npm run e2e -w @tpn/api -- --reporter=verbose
```

The reservation HTTP suite seeds 1,000 reservations with 3,000 room nights and
measures pages of 1/50/500 rows, counting actual Prisma SQL query events to detect
N+1. It also measures authenticated HTTP plus response parsing for a 50-row page.
Fixtures and test-only sequence values are restored after the suite; production
code never rewinds sequences. Lead should sync BE-05 status into
`docs/ai/HANDOFF.md` and `TASKS.md` from the final outbox report because `docs/`
is explicitly outside this task's write scope.

## BE-06 handoff: stay operations

- `POST /reservation-rooms/:rid/check-in`: assigned CONFIRMED rooms only. Stores
  actual server time, validates a representative and F12 fields for every guest.
  Virtual rooms skip residence fields (BR-08), but still need a representative.
  Validation errors are 422 with `details.reservationRoomId` and `details.fields`
  containing paths and messages, never document values. `checkInNow` creation
  uses the same transaction and validation, implicitly confirming the new room.
- `POST .../check-out`: checks the same persisted room balance used by reads;
  positive debt is blocked by default. `ALLOW_CHECKOUT_WITH_DEBT=true` permits it;
  SRS F7's debt-payment-method/company-pays-room exceptions also permit it.
  Checkout records actual time and marks the vacated room DIRTY. Board late
  checkout remains derived against 12:00 on the scheduled hotel departure date.
- `POST .../restore-check-in` (alias `.../revert-check-out`) restores CHECKED_OUT
  to IN_HOUSE, clears checkedOutAt and retains checkedInAt. `.../revert-check-in`
  undoes IN_HOUSE to CONFIRMED, clears actual times and marks the used room DIRTY.
  Both undo operations are limited to the same Asia/Ho_Chi_Minh calendar day as
  the original operation. Reoccupied/blocked rooms cannot be restored.
- `POST /check-ins`, `/check-outs`, `/restore-check-ins`: body is either
  `{ reservationRoomIds: [UUID, ...] }` (up to 100 IDs) or `{ reservationId: UUID }`.
  Returns `{ items: ReservationRoom[] }`. All selected rooms must qualify;
  otherwise the entire transaction rolls back. Parents/inventory lock in stable
  order. Group selection includes every room, so a partial arriving/departing
  group should use an explicit ID list.
- `POST .../move`: `{ roomId, reason, allowDifferentClass?: false }`. Allows
  assigned tentative/confirmed/in-house stays, requires bookable vacant target,
  records actor/time/reason/from/to with keepPrice=true, updates room and class,
  and marks the old room DIRTY. Existing night IDs, prices and sources stay intact.
  Different-class moves need explicit opt-in and a nonblank reason. Change rates
  separately using the price-from-date operation.
- `PATCH /reservation-rooms/:rid` accepts `priceFromDate: YYYY-MM-DD` with existing
  pricing fields. That date must be a persisted stay night. Only nights on/after
  X are recalculated using current rack or fixed input; earlier snapshots are not
  written. Manual input uses `fixedPrice=true`; rack uses `fixedPrice=false`.
  In-house repricing requires X. Date/class/global-discount changes cannot be
  combined with X. Billed target nights or unallocated invoice lines prevent
  repricing; previously billed nights before X remain untouched.

The DB and shared contracts have no OCCUPIED housekeeping enum. Within this task's
scope, occupancy is IN_HOUSE and used-room housekeeping becomes DIRTY on check-in,
restore, checkout and move-away. Physical occupancy checks include overdue guests
even when planned dates do not overlap. Exclusion constraints still guard planned
time conflicts. Lead must resolve the task acceptance text mentioning OCCUPIED
against the established shared enum before requiring a literal OCCUPIED response.

Room credit now subtracts refunds and amounts already applied to PAID invoices
from ACTIVE allocated deposits, avoiding counting applied credit twice alongside
settled invoice lines. Reservation-wide deposits still need allocation to a room;
they are not duplicated across a group. Financial transfers/full folio allocation
remain part of the finance task.

The commands above now include `tests/stays.test.ts` in both test and e2e. The
suite uses real PostgreSQL fixtures, resets test-only financial tables with
TRUNCATE (the DELETE protection triggers stay enabled), then removes its own
reservation/inventory fixtures. Cleanup verifies both the URL and current database
are `tpn_test`; test files run serially as configured. No schema,
contracts, web or shared docs were changed. Lead should sync BE-06's status and
handoff into `docs/ai/TASKS.md` and `HANDOFF.md` from the final outbox report.

### Guest profile search (BE-05b)

`GET /api/v1/guests?q=nguyen%20van` requires the session cookie. The query is
trimmed and requires at least two characters (otherwise 400). Names use literal
substring matching, ignoring Vietnamese diacritics/case, including Đ and Unicode
decomposed accents. Phone numbers and ID numbers use exact/prefix matching (ID
case is ignored). Results parse `GuestSearchResponse`, contain at most 20 profiles
and sort by `updated_at DESC, id DESC`. Responses use `Cache-Control: no-store`.
Request logs already omit query strings; no search values are logged by this route.

Apply `npm run db:migrate -w @tpn/api` before starting the API. The migration adds
the standard PostgreSQL `unaccent` extension, immutable NFC/unaccent/lower folding
and a GIN array index of distinct name bigrams. Unlike trigrams, bigrams narrow
two-character substring queries. A literal LIKE recheck verifies the whole query
after the indexed bigram filter. Phone and lowercased ID prefix searches use
`text_pattern_ops` B-tree indexes. All index expressions update automatically when
profiles change; no application-maintained normalized column can become stale.
The unaccent dictionary must remain fixed; reindex the name index if its rules
are changed. Migration runners need permission to install this trusted extension.

`isAdult` belongs to the reservation-guest link rather than the profile in the
current schema. Search returns its value from the latest updated link, defaulting
to true for profiles with no stay. Date-only fields stay ISO dates in any timezone.

`B000002` after reset is intentional legacy initialization, not a skipped code:
seed explicitly sets B's next value to 2 (legacy reference:
`docs/legacy/modules/reservation.md`, reservation code row). The sequence service
returns that value before incrementing. Re-seeding does not consume or rewind it;
regression tests verify B000002 then B000003 across seed runs. No counter reset or
data migration is needed.

Run lint/typecheck/test/e2e with `TZ=Pacific/Honolulu` (PowerShell:
`$env:TZ='Pacific/Honolulu'`). On a clean checkout first run
`npm run build -w @tpn/contracts`. `tests/guests.test.ts` is included in e2e and
checks real authenticated requests, Swagger and `EXPLAIN ANALYZE` with 50,000
temporary guests, including a two-character search. The load fixture is rolled
back in the separate test database. Shared docs remain Lead-owned; sync BE-05b's
completed status, migration command and these assumptions into TASKS/HANDOFF
using the final outbox report.
