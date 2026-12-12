# Backend database workspace

PostgreSQL schema, Prisma 7.10.1 client/pg adapter, migrations and bootstrap seed.
The HTTP layer is assigned to BE-02.

## Local setup

From the repository root (Node 22.12+):

```powershell
npm install
Copy-Item .env.example apps/api/.env
npm run db:reset -w @tpn/api
npm run db:seed -w @tpn/api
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

Set `SEED_DEFAULT_PASSWORD` before provisioning users. Outside production the
bootstrap fallback is `ChangeMe@123`; production requires an explicit value.
All seeded accounts must change their password. Rerunning seed creates missing
records without overwriting credentials, edited catalog values, or counters.
USD's initial VND exchange rate of 25000 is a placeholder.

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

## BE-01 handoff

Schema, migrations, catalog/bootstrap seed and PostgreSQL integrity tests are
implemented. Next: BE-02 auth/HTTP integration using `createDatabase()` from
`src/database.ts`. No contracts were changed and no HTTP endpoints were added.
Use the main repository `.agents/outbox/BE-01.md` for final verification results
and the commit identifier. Shared `docs/ai` files are outside BE-01's write scope.

In the restricted Windows runner, Prisma cache commands may need
`$env:APPDATA="$env:TEMP/tpn-be01-appdata"`; npm may need
`$env:npm_config_cache="$env:TEMP/tpn-be01-npm"`. These are runner-specific
workarounds and are not required on an ordinary developer machine.
