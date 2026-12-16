-- CreateEnum
CREATE TYPE "PortalKind" AS ENUM ('VN', 'FOREIGN');

-- CreateEnum
CREATE TYPE "PortalSyncTrigger" AS ENUM ('AUTO', 'MANUAL');

-- CreateEnum
CREATE TYPE "PortalSyncRunStatus" AS ENUM ('RUNNING', 'SUCCESS', 'FAILED');

-- CreateTable
CREATE TABLE "portal_declaration" (
    "id" UUID NOT NULL,
    "kind" "PortalKind" NOT NULL,
    "portal_id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "dob" DATE,
    "gender" "Gender",
    "nationality_iso3" TEXT,
    "document_type" "IdDocType",
    "document_number" TEXT,
    "phone" TEXT,
    "address_line" TEXT,
    "room_number" TEXT,
    "arrival_at" TIMESTAMPTZ(6),
    "expected_departure_at" TIMESTAMPTZ(6),
    "departed_at" TIMESTAMPTZ(6),
    "registered_at" TIMESTAMPTZ(6),
    "entered_by" TEXT,
    "portal_status" TEXT,
    "portal_last_update" TIMESTAMPTZ(6),
    "synced_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "raw" JSONB NOT NULL,
    "guest_id" UUID,
    "reservation_guest_id" UUID,

    CONSTRAINT "portal_declaration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "portal_sync_run" (
    "id" UUID NOT NULL,
    "trigger" "PortalSyncTrigger" NOT NULL,
    "status" "PortalSyncRunStatus" NOT NULL DEFAULT 'RUNNING',
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),
    "started_by" UUID NOT NULL,
    "received" INTEGER NOT NULL DEFAULT 0,
    "created" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "stays_created" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,

    CONSTRAINT "portal_sync_run_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "portal_declaration_room_number_arrival_at_idx" ON "portal_declaration"("room_number", "arrival_at");

-- CreateIndex
CREATE INDEX "portal_declaration_arrival_at_idx" ON "portal_declaration"("arrival_at");

-- CreateIndex
CREATE INDEX "portal_declaration_guest_id_idx" ON "portal_declaration"("guest_id");

-- CreateIndex
CREATE INDEX "portal_declaration_reservation_guest_id_idx" ON "portal_declaration"("reservation_guest_id");

-- CreateIndex
CREATE UNIQUE INDEX "portal_declaration_kind_portal_id_key" ON "portal_declaration"("kind", "portal_id");

-- CreateIndex
CREATE INDEX "portal_sync_run_status_started_at_idx" ON "portal_sync_run"("status", "started_at");

-- AddForeignKey
ALTER TABLE "portal_declaration" ADD CONSTRAINT "portal_declaration_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "guest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_declaration" ADD CONSTRAINT "portal_declaration_reservation_guest_id_fkey" FOREIGN KEY ("reservation_guest_id") REFERENCES "reservation_guest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "portal_sync_run" ADD CONSTRAINT "portal_sync_run_started_by_fkey" FOREIGN KEY ("started_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Same-instant portal departures still bill one night. Keep strict intervals for manual stays.
ALTER TABLE reservation_room DROP CONSTRAINT reservation_room_departure_after_arrival;
ALTER TABLE reservation_room ADD CONSTRAINT reservation_room_departure_after_arrival
  CHECK (departure_at > arrival_at OR (COALESCE(legacy_code LIKE 'KBTT:%', false) AND departure_at = arrival_at));

ALTER TABLE invoice_payment ADD COLUMN note TEXT;
