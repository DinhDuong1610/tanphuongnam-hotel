-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ReservationRoomStatus" AS ENUM ('TENTATIVE', 'CONFIRMED', 'IN_HOUSE', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "HousekeepingStatus" AS ENUM ('CLEAN', 'DIRTY', 'CLEANING', 'OUT_OF_ORDER', 'REPAIR', 'LOCKED');

-- CreateEnum
CREATE TYPE "ReservationKind" AS ENUM ('INDIVIDUAL', 'GROUP');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "IdDocType" AS ENUM ('CCCD', 'CMND', 'PASSPORT', 'OTHER');

-- CreateEnum
CREATE TYPE "RoomNightSource" AS ENUM ('RACK', 'MANUAL');

-- CreateEnum
CREATE TYPE "DeclarationStatus" AS ENUM ('PENDING', 'EXPORTED', 'DECLARED');

-- CreateEnum
CREATE TYPE "DepositStatus" AS ENUM ('ACTIVE', 'APPLIED', 'REFUNDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ReceiptType" AS ENUM ('NORMAL', 'VAT');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('ACTIVE', 'CANCELLED');

-- CreateTable
CREATE TABLE "room_class" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rack_rate_vnd" BIGINT NOT NULL,
    "rack_rate_usd" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "std_persons" INTEGER NOT NULL DEFAULT 2,
    "sort" INTEGER NOT NULL DEFAULT 0,
    "price_updated_at" TIMESTAMPTZ(6),
    "price_updated_by" UUID,
    "created_by" UUID,

    CONSTRAINT "room_class_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "number" TEXT NOT NULL,
    "floor" INTEGER NOT NULL,
    "area" TEXT,
    "is_virtual" BOOLEAN NOT NULL DEFAULT false,
    "hk_status" "HousekeepingStatus" NOT NULL DEFAULT 'CLEAN',
    "hk_note" TEXT,
    "room_class_id" UUID NOT NULL,
    "created_by" UUID,

    CONSTRAINT "room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tax_code" TEXT,
    "address" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "is_ota" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,

    CONSTRAINT "company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contact" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "company_id" UUID NOT NULL,
    "created_by" UUID,

    CONSTRAINT "contact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_type" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID,

    CONSTRAINT "customer_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID,

    CONSTRAINT "market_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "province" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID,

    CONSTRAINT "province_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_place" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID,

    CONSTRAINT "sale_place_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voucher_reason" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_by" UUID,

    CONSTRAINT "voucher_reason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_method" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_debt" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,

    CONSTRAINT "payment_method_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "currency" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "rate_to_vnd" BIGINT NOT NULL,
    "created_by" UUID,

    CONSTRAINT "currency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_type" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_foc" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID,

    CONSTRAINT "price_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "discount_preset" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "percent" INTEGER NOT NULL,
    "created_by" UUID,

    CONSTRAINT "discount_preset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "nation" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "iso3" TEXT NOT NULL,
    "name_vi" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "created_by" UUID,

    CONSTRAINT "nation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservation" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "kind" "ReservationKind" NOT NULL DEFAULT 'INDIVIDUAL',
    "group_code" TEXT,
    "group_name" TEXT,
    "booker_name" TEXT,
    "booker_phone" TEXT,
    "booker_email" TEXT,
    "fax" TEXT,
    "exchange_rate" BIGINT NOT NULL DEFAULT 1,
    "company_pays_room" BOOLEAN NOT NULL DEFAULT false,
    "company_pays_service" BOOLEAN NOT NULL DEFAULT false,
    "hide_price_on_invoice" BOOLEAN NOT NULL DEFAULT false,
    "show_guest_name" BOOLEAN NOT NULL DEFAULT true,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "ota_ref" TEXT,
    "company_id" UUID,
    "contact_id" UUID,
    "customer_type_id" UUID,
    "market_id" UUID,
    "province_id" UUID,
    "sale_place_id" UUID,
    "payment_method_id" UUID NOT NULL,
    "currency_code" TEXT NOT NULL,
    "created_by" UUID,

    CONSTRAINT "reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservation_room" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "arrival_at" TIMESTAMPTZ(6) NOT NULL,
    "departure_at" TIMESTAMPTZ(6) NOT NULL,
    "adults" INTEGER NOT NULL DEFAULT 2,
    "children" INTEGER NOT NULL DEFAULT 0,
    "breakfast" INTEGER NOT NULL DEFAULT 0,
    "fixed_price" BOOLEAN NOT NULL DEFAULT false,
    "discount_percent" INTEGER NOT NULL DEFAULT 0,
    "discount_amount" BIGINT NOT NULL DEFAULT 0,
    "status" "ReservationRoomStatus" NOT NULL DEFAULT 'TENTATIVE',
    "checked_in_at" TIMESTAMPTZ(6),
    "checked_out_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" TEXT,
    "reservation_id" UUID NOT NULL,
    "room_class_id" UUID NOT NULL,
    "room_id" UUID,
    "price_type_id" UUID NOT NULL,
    "cancelled_by" UUID,
    "created_by" UUID,

    CONSTRAINT "reservation_room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_night" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "stay_date" DATE NOT NULL,
    "price_vnd" BIGINT NOT NULL,
    "price_usd" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "source" "RoomNightSource" NOT NULL DEFAULT 'RACK',
    "reservation_room_id" UUID NOT NULL,
    "created_by" UUID,

    CONSTRAINT "room_night_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_move" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "moved_at" TIMESTAMPTZ(6) NOT NULL,
    "reason" TEXT,
    "keep_price" BOOLEAN NOT NULL DEFAULT true,
    "reservation_room_id" UUID NOT NULL,
    "from_room_id" UUID NOT NULL,
    "to_room_id" UUID NOT NULL,
    "created_by" UUID,

    CONSTRAINT "room_move_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guest" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "full_name" TEXT NOT NULL,
    "gender" "Gender",
    "dob" DATE,
    "id_type" "IdDocType",
    "id_number" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address_line" TEXT,
    "ward" TEXT,
    "province" TEXT,
    "visa_type" TEXT,
    "visa_number" TEXT,
    "entry_date" DATE,
    "entry_port" TEXT,
    "entry_purpose" TEXT,
    "note" TEXT,
    "nationality_iso3" TEXT,
    "created_by" UUID,

    CONSTRAINT "guest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservation_guest" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "is_representative" BOOLEAN NOT NULL DEFAULT false,
    "is_adult" BOOLEAN NOT NULL DEFAULT true,
    "reservation_room_id" UUID NOT NULL,
    "guest_id" UUID NOT NULL,
    "created_by" UUID,

    CONSTRAINT "reservation_guest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "residence_declaration" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "status" "DeclarationStatus" NOT NULL DEFAULT 'PENDING',
    "exported_at" TIMESTAMPTZ(6),
    "declared_at" TIMESTAMPTZ(6),
    "batch_id" UUID,
    "reservation_guest_id" UUID NOT NULL,
    "declared_by" UUID,
    "created_by" UUID,

    CONSTRAINT "residence_declaration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deposit" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "amount" BIGINT NOT NULL DEFAULT 0,
    "amount_usd" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "exchange_rate" BIGINT NOT NULL DEFAULT 1,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "status" "DepositStatus" NOT NULL DEFAULT 'ACTIVE',
    "refund_amount" BIGINT NOT NULL DEFAULT 0,
    "refund_amount_usd" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "refunded_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "reservation_id" UUID NOT NULL,
    "cashier_id" UUID NOT NULL,
    "cancelled_by" UUID,
    "reservation_room_id" UUID,
    "refunded_by" UUID,
    "currency_code" TEXT NOT NULL,
    "payment_method_id" UUID NOT NULL,
    "created_by" UUID,

    CONSTRAINT "deposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "receipt_type" "ReceiptType" NOT NULL DEFAULT 'NORMAL',
    "customer_name" TEXT,
    "tax_code" TEXT,
    "address" TEXT,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'PAID',
    "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "print_flags" JSONB NOT NULL DEFAULT '{}',
    "cancel_reason" TEXT,
    "cancelled_at" TIMESTAMPTZ(6),
    "reservation_id" UUID NOT NULL,
    "cashier_id" UUID NOT NULL,
    "cancelled_by" UUID,
    "company_id" UUID,
    "created_by" UUID,

    CONSTRAINT "invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_line" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "description" TEXT NOT NULL,
    "amount_vnd" BIGINT NOT NULL,
    "invoice_id" UUID NOT NULL,
    "reservation_room_id" UUID NOT NULL,
    "room_night_id" UUID,
    "created_by" UUID,

    CONSTRAINT "invoice_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_payment" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "amount" BIGINT NOT NULL DEFAULT 0,
    "amount_usd" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "exchange_rate" BIGINT NOT NULL DEFAULT 1,
    "amount_vnd" BIGINT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "payment_method_id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "created_by" UUID,

    CONSTRAINT "invoice_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_deposit" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "applied_vnd" BIGINT NOT NULL,
    "invoice_id" UUID NOT NULL,
    "deposit_id" UUID NOT NULL,
    "created_by" UUID,

    CONSTRAINT "invoice_deposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transfer" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "amount_vnd" BIGINT NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'ACTIVE',
    "cancelled_at" TIMESTAMPTZ(6),
    "from_reservation_room_id" UUID NOT NULL,
    "to_reservation_id" UUID NOT NULL,
    "cancelled_by" UUID,
    "created_by" UUID,

    CONSTRAINT "payment_transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_voucher" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "code" TEXT NOT NULL,
    "receiver" TEXT NOT NULL,
    "address" TEXT,
    "accounting_date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "note" TEXT,
    "deleted_at" TIMESTAMPTZ(6),
    "payment_method_id" UUID NOT NULL,
    "reason_id" UUID NOT NULL,
    "deleted_by" UUID,
    "created_by" UUID,

    CONSTRAINT "payment_voucher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "username" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "must_change_password" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "last_activity_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" UUID NOT NULL,

    CONSTRAINT "session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_sequence" (
    "id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "legacy_code" TEXT,
    "prefix" TEXT NOT NULL,
    "next_value" BIGINT NOT NULL,

    CONSTRAINT "code_sequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "room_class_legacy_code_key" ON "room_class"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "room_class_code_key" ON "room_class"("code");

-- CreateIndex
CREATE INDEX "room_class_price_updated_by_idx" ON "room_class"("price_updated_by");

-- CreateIndex
CREATE INDEX "room_class_created_by_idx" ON "room_class"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "room_legacy_code_key" ON "room"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "room_number_key" ON "room"("number");

-- CreateIndex
CREATE INDEX "room_room_class_id_idx" ON "room"("room_class_id");

-- CreateIndex
CREATE INDEX "room_created_by_idx" ON "room"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "company_legacy_code_key" ON "company"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "company_code_key" ON "company"("code");

-- CreateIndex
CREATE INDEX "company_created_by_idx" ON "company"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "contact_legacy_code_key" ON "contact"("legacy_code");

-- CreateIndex
CREATE INDEX "contact_company_id_idx" ON "contact"("company_id");

-- CreateIndex
CREATE INDEX "contact_created_by_idx" ON "contact"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "customer_type_legacy_code_key" ON "customer_type"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "customer_type_code_key" ON "customer_type"("code");

-- CreateIndex
CREATE INDEX "customer_type_created_by_idx" ON "customer_type"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "market_legacy_code_key" ON "market"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "market_code_key" ON "market"("code");

-- CreateIndex
CREATE INDEX "market_created_by_idx" ON "market"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "province_legacy_code_key" ON "province"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "province_code_key" ON "province"("code");

-- CreateIndex
CREATE INDEX "province_created_by_idx" ON "province"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "sale_place_legacy_code_key" ON "sale_place"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "sale_place_code_key" ON "sale_place"("code");

-- CreateIndex
CREATE INDEX "sale_place_created_by_idx" ON "sale_place"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "voucher_reason_legacy_code_key" ON "voucher_reason"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "voucher_reason_code_key" ON "voucher_reason"("code");

-- CreateIndex
CREATE INDEX "voucher_reason_created_by_idx" ON "voucher_reason"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "payment_method_legacy_code_key" ON "payment_method"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "payment_method_code_key" ON "payment_method"("code");

-- CreateIndex
CREATE INDEX "payment_method_created_by_idx" ON "payment_method"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "currency_legacy_code_key" ON "currency"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "currency_code_key" ON "currency"("code");

-- CreateIndex
CREATE INDEX "currency_created_by_idx" ON "currency"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "price_type_legacy_code_key" ON "price_type"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "price_type_code_key" ON "price_type"("code");

-- CreateIndex
CREATE INDEX "price_type_created_by_idx" ON "price_type"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "discount_preset_legacy_code_key" ON "discount_preset"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "discount_preset_percent_key" ON "discount_preset"("percent");

-- CreateIndex
CREATE INDEX "discount_preset_created_by_idx" ON "discount_preset"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "nation_legacy_code_key" ON "nation"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "nation_iso3_key" ON "nation"("iso3");

-- CreateIndex
CREATE INDEX "nation_created_by_idx" ON "nation"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "reservation_legacy_code_key" ON "reservation"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "reservation_code_key" ON "reservation"("code");

-- CreateIndex
CREATE INDEX "reservation_group_code_idx" ON "reservation"("group_code");

-- CreateIndex
CREATE INDEX "reservation_created_at_idx" ON "reservation"("created_at");

-- CreateIndex
CREATE INDEX "reservation_company_id_idx" ON "reservation"("company_id");

-- CreateIndex
CREATE INDEX "reservation_contact_id_idx" ON "reservation"("contact_id");

-- CreateIndex
CREATE INDEX "reservation_customer_type_id_idx" ON "reservation"("customer_type_id");

-- CreateIndex
CREATE INDEX "reservation_market_id_idx" ON "reservation"("market_id");

-- CreateIndex
CREATE INDEX "reservation_province_id_idx" ON "reservation"("province_id");

-- CreateIndex
CREATE INDEX "reservation_sale_place_id_idx" ON "reservation"("sale_place_id");

-- CreateIndex
CREATE INDEX "reservation_payment_method_id_idx" ON "reservation"("payment_method_id");

-- CreateIndex
CREATE INDEX "reservation_currency_code_idx" ON "reservation"("currency_code");

-- CreateIndex
CREATE INDEX "reservation_created_by_idx" ON "reservation"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "reservation_room_legacy_code_key" ON "reservation_room"("legacy_code");

-- CreateIndex
CREATE INDEX "reservation_room_arrival_at_departure_at_idx" ON "reservation_room"("arrival_at", "departure_at");

-- CreateIndex
CREATE INDEX "reservation_room_status_arrival_at_idx" ON "reservation_room"("status", "arrival_at");

-- CreateIndex
CREATE INDEX "reservation_room_departure_at_idx" ON "reservation_room"("departure_at");

-- CreateIndex
CREATE INDEX "reservation_room_reservation_id_idx" ON "reservation_room"("reservation_id");

-- CreateIndex
CREATE INDEX "reservation_room_room_class_id_idx" ON "reservation_room"("room_class_id");

-- CreateIndex
CREATE INDEX "reservation_room_room_id_idx" ON "reservation_room"("room_id");

-- CreateIndex
CREATE INDEX "reservation_room_price_type_id_idx" ON "reservation_room"("price_type_id");

-- CreateIndex
CREATE INDEX "reservation_room_cancelled_by_idx" ON "reservation_room"("cancelled_by");

-- CreateIndex
CREATE INDEX "reservation_room_created_by_idx" ON "reservation_room"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "room_night_legacy_code_key" ON "room_night"("legacy_code");

-- CreateIndex
CREATE INDEX "room_night_reservation_room_id_idx" ON "room_night"("reservation_room_id");

-- CreateIndex
CREATE INDEX "room_night_created_by_idx" ON "room_night"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "room_night_reservation_room_id_stay_date_key" ON "room_night"("reservation_room_id", "stay_date");

-- CreateIndex
CREATE UNIQUE INDEX "room_move_legacy_code_key" ON "room_move"("legacy_code");

-- CreateIndex
CREATE INDEX "room_move_reservation_room_id_idx" ON "room_move"("reservation_room_id");

-- CreateIndex
CREATE INDEX "room_move_from_room_id_idx" ON "room_move"("from_room_id");

-- CreateIndex
CREATE INDEX "room_move_to_room_id_idx" ON "room_move"("to_room_id");

-- CreateIndex
CREATE INDEX "room_move_created_by_idx" ON "room_move"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "guest_legacy_code_key" ON "guest"("legacy_code");

-- CreateIndex
CREATE INDEX "guest_full_name_idx" ON "guest"("full_name");

-- CreateIndex
CREATE INDEX "guest_id_number_idx" ON "guest"("id_number");

-- CreateIndex
CREATE INDEX "guest_phone_idx" ON "guest"("phone");

-- CreateIndex
CREATE INDEX "guest_nationality_iso3_idx" ON "guest"("nationality_iso3");

-- CreateIndex
CREATE INDEX "guest_created_by_idx" ON "guest"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "reservation_guest_legacy_code_key" ON "reservation_guest"("legacy_code");

-- CreateIndex
CREATE INDEX "reservation_guest_reservation_room_id_idx" ON "reservation_guest"("reservation_room_id");

-- CreateIndex
CREATE INDEX "reservation_guest_guest_id_idx" ON "reservation_guest"("guest_id");

-- CreateIndex
CREATE INDEX "reservation_guest_created_by_idx" ON "reservation_guest"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "reservation_guest_reservation_room_id_guest_id_key" ON "reservation_guest"("reservation_room_id", "guest_id");

-- CreateIndex
CREATE UNIQUE INDEX "residence_declaration_legacy_code_key" ON "residence_declaration"("legacy_code");

-- CreateIndex
CREATE INDEX "residence_declaration_status_created_at_idx" ON "residence_declaration"("status", "created_at");

-- CreateIndex
CREATE INDEX "residence_declaration_reservation_guest_id_idx" ON "residence_declaration"("reservation_guest_id");

-- CreateIndex
CREATE INDEX "residence_declaration_declared_by_idx" ON "residence_declaration"("declared_by");

-- CreateIndex
CREATE INDEX "residence_declaration_created_by_idx" ON "residence_declaration"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_legacy_code_key" ON "deposit"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_code_key" ON "deposit"("code");

-- CreateIndex
CREATE INDEX "deposit_received_at_idx" ON "deposit"("received_at");

-- CreateIndex
CREATE INDEX "deposit_reservation_id_idx" ON "deposit"("reservation_id");

-- CreateIndex
CREATE INDEX "deposit_cashier_id_idx" ON "deposit"("cashier_id");

-- CreateIndex
CREATE INDEX "deposit_cancelled_by_idx" ON "deposit"("cancelled_by");

-- CreateIndex
CREATE INDEX "deposit_reservation_room_id_idx" ON "deposit"("reservation_room_id");

-- CreateIndex
CREATE INDEX "deposit_refunded_by_idx" ON "deposit"("refunded_by");

-- CreateIndex
CREATE INDEX "deposit_currency_code_idx" ON "deposit"("currency_code");

-- CreateIndex
CREATE INDEX "deposit_payment_method_id_idx" ON "deposit"("payment_method_id");

-- CreateIndex
CREATE INDEX "deposit_created_by_idx" ON "deposit"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_legacy_code_key" ON "invoice"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_code_key" ON "invoice"("code");

-- CreateIndex
CREATE INDEX "invoice_paid_at_idx" ON "invoice"("paid_at");

-- CreateIndex
CREATE INDEX "invoice_reservation_id_idx" ON "invoice"("reservation_id");

-- CreateIndex
CREATE INDEX "invoice_cashier_id_idx" ON "invoice"("cashier_id");

-- CreateIndex
CREATE INDEX "invoice_cancelled_by_idx" ON "invoice"("cancelled_by");

-- CreateIndex
CREATE INDEX "invoice_company_id_idx" ON "invoice"("company_id");

-- CreateIndex
CREATE INDEX "invoice_created_by_idx" ON "invoice"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_line_legacy_code_key" ON "invoice_line"("legacy_code");

-- CreateIndex
CREATE INDEX "invoice_line_invoice_id_idx" ON "invoice_line"("invoice_id");

-- CreateIndex
CREATE INDEX "invoice_line_reservation_room_id_idx" ON "invoice_line"("reservation_room_id");

-- CreateIndex
CREATE INDEX "invoice_line_room_night_id_idx" ON "invoice_line"("room_night_id");

-- CreateIndex
CREATE INDEX "invoice_line_created_by_idx" ON "invoice_line"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_payment_legacy_code_key" ON "invoice_payment"("legacy_code");

-- CreateIndex
CREATE INDEX "invoice_payment_currency_code_idx" ON "invoice_payment"("currency_code");

-- CreateIndex
CREATE INDEX "invoice_payment_payment_method_id_idx" ON "invoice_payment"("payment_method_id");

-- CreateIndex
CREATE INDEX "invoice_payment_invoice_id_idx" ON "invoice_payment"("invoice_id");

-- CreateIndex
CREATE INDEX "invoice_payment_created_by_idx" ON "invoice_payment"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_deposit_legacy_code_key" ON "invoice_deposit"("legacy_code");

-- CreateIndex
CREATE INDEX "invoice_deposit_invoice_id_idx" ON "invoice_deposit"("invoice_id");

-- CreateIndex
CREATE INDEX "invoice_deposit_deposit_id_idx" ON "invoice_deposit"("deposit_id");

-- CreateIndex
CREATE INDEX "invoice_deposit_created_by_idx" ON "invoice_deposit"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_deposit_invoice_id_deposit_id_key" ON "invoice_deposit"("invoice_id", "deposit_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transfer_legacy_code_key" ON "payment_transfer"("legacy_code");

-- CreateIndex
CREATE INDEX "payment_transfer_from_reservation_room_id_idx" ON "payment_transfer"("from_reservation_room_id");

-- CreateIndex
CREATE INDEX "payment_transfer_to_reservation_id_idx" ON "payment_transfer"("to_reservation_id");

-- CreateIndex
CREATE INDEX "payment_transfer_cancelled_by_idx" ON "payment_transfer"("cancelled_by");

-- CreateIndex
CREATE INDEX "payment_transfer_created_by_idx" ON "payment_transfer"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "payment_voucher_legacy_code_key" ON "payment_voucher"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "payment_voucher_code_key" ON "payment_voucher"("code");

-- CreateIndex
CREATE INDEX "payment_voucher_accounting_date_idx" ON "payment_voucher"("accounting_date");

-- CreateIndex
CREATE INDEX "payment_voucher_payment_method_id_idx" ON "payment_voucher"("payment_method_id");

-- CreateIndex
CREATE INDEX "payment_voucher_reason_id_idx" ON "payment_voucher"("reason_id");

-- CreateIndex
CREATE INDEX "payment_voucher_deleted_by_idx" ON "payment_voucher"("deleted_by");

-- CreateIndex
CREATE INDEX "payment_voucher_created_by_idx" ON "payment_voucher"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "user_legacy_code_key" ON "user"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "user_username_key" ON "user"("username");

-- CreateIndex
CREATE UNIQUE INDEX "session_legacy_code_key" ON "session"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "session_token_hash_key" ON "session"("token_hash");

-- CreateIndex
CREATE INDEX "session_expires_at_idx" ON "session"("expires_at");

-- CreateIndex
CREATE INDEX "session_user_id_idx" ON "session"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "code_sequence_legacy_code_key" ON "code_sequence"("legacy_code");

-- CreateIndex
CREATE UNIQUE INDEX "code_sequence_prefix_key" ON "code_sequence"("prefix");

-- AddForeignKey
ALTER TABLE "room_class" ADD CONSTRAINT "room_class_price_updated_by_fkey" FOREIGN KEY ("price_updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_class" ADD CONSTRAINT "room_class_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room" ADD CONSTRAINT "room_room_class_id_fkey" FOREIGN KEY ("room_class_id") REFERENCES "room_class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room" ADD CONSTRAINT "room_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company" ADD CONSTRAINT "company_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact" ADD CONSTRAINT "contact_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact" ADD CONSTRAINT "contact_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_type" ADD CONSTRAINT "customer_type_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market" ADD CONSTRAINT "market_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "province" ADD CONSTRAINT "province_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_place" ADD CONSTRAINT "sale_place_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_reason" ADD CONSTRAINT "voucher_reason_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_method" ADD CONSTRAINT "payment_method_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "currency" ADD CONSTRAINT "currency_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_type" ADD CONSTRAINT "price_type_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "discount_preset" ADD CONSTRAINT "discount_preset_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "nation" ADD CONSTRAINT "nation_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "contact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_customer_type_id_fkey" FOREIGN KEY ("customer_type_id") REFERENCES "customer_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_market_id_fkey" FOREIGN KEY ("market_id") REFERENCES "market"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_province_id_fkey" FOREIGN KEY ("province_id") REFERENCES "province"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_sale_place_id_fkey" FOREIGN KEY ("sale_place_id") REFERENCES "sale_place"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "payment_method"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currency"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_room" ADD CONSTRAINT "reservation_room_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_room" ADD CONSTRAINT "reservation_room_room_class_id_fkey" FOREIGN KEY ("room_class_id") REFERENCES "room_class"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_room" ADD CONSTRAINT "reservation_room_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_room" ADD CONSTRAINT "reservation_room_price_type_id_fkey" FOREIGN KEY ("price_type_id") REFERENCES "price_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_room" ADD CONSTRAINT "reservation_room_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_room" ADD CONSTRAINT "reservation_room_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_night" ADD CONSTRAINT "room_night_reservation_room_id_fkey" FOREIGN KEY ("reservation_room_id") REFERENCES "reservation_room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_night" ADD CONSTRAINT "room_night_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_move" ADD CONSTRAINT "room_move_reservation_room_id_fkey" FOREIGN KEY ("reservation_room_id") REFERENCES "reservation_room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_move" ADD CONSTRAINT "room_move_from_room_id_fkey" FOREIGN KEY ("from_room_id") REFERENCES "room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_move" ADD CONSTRAINT "room_move_to_room_id_fkey" FOREIGN KEY ("to_room_id") REFERENCES "room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_move" ADD CONSTRAINT "room_move_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest" ADD CONSTRAINT "guest_nationality_iso3_fkey" FOREIGN KEY ("nationality_iso3") REFERENCES "nation"("iso3") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest" ADD CONSTRAINT "guest_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_guest" ADD CONSTRAINT "reservation_guest_reservation_room_id_fkey" FOREIGN KEY ("reservation_room_id") REFERENCES "reservation_room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_guest" ADD CONSTRAINT "reservation_guest_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "guest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_guest" ADD CONSTRAINT "reservation_guest_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residence_declaration" ADD CONSTRAINT "residence_declaration_reservation_guest_id_fkey" FOREIGN KEY ("reservation_guest_id") REFERENCES "reservation_guest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residence_declaration" ADD CONSTRAINT "residence_declaration_declared_by_fkey" FOREIGN KEY ("declared_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "residence_declaration" ADD CONSTRAINT "residence_declaration_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_cashier_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_reservation_room_id_fkey" FOREIGN KEY ("reservation_room_id") REFERENCES "reservation_room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_refunded_by_fkey" FOREIGN KEY ("refunded_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currency"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "payment_method"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit" ADD CONSTRAINT "deposit_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_cashier_id_fkey" FOREIGN KEY ("cashier_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_reservation_room_id_fkey" FOREIGN KEY ("reservation_room_id") REFERENCES "reservation_room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_room_night_id_fkey" FOREIGN KEY ("room_night_id") REFERENCES "room_night"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_payment" ADD CONSTRAINT "invoice_payment_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currency"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_payment" ADD CONSTRAINT "invoice_payment_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "payment_method"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_payment" ADD CONSTRAINT "invoice_payment_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_payment" ADD CONSTRAINT "invoice_payment_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_deposit" ADD CONSTRAINT "invoice_deposit_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_deposit" ADD CONSTRAINT "invoice_deposit_deposit_id_fkey" FOREIGN KEY ("deposit_id") REFERENCES "deposit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_deposit" ADD CONSTRAINT "invoice_deposit_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transfer" ADD CONSTRAINT "payment_transfer_from_reservation_room_id_fkey" FOREIGN KEY ("from_reservation_room_id") REFERENCES "reservation_room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transfer" ADD CONSTRAINT "payment_transfer_to_reservation_id_fkey" FOREIGN KEY ("to_reservation_id") REFERENCES "reservation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transfer" ADD CONSTRAINT "payment_transfer_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transfer" ADD CONSTRAINT "payment_transfer_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_voucher" ADD CONSTRAINT "payment_voucher_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "payment_method"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_voucher" ADD CONSTRAINT "payment_voucher_reason_id_fkey" FOREIGN KEY ("reason_id") REFERENCES "voucher_reason"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_voucher" ADD CONSTRAINT "payment_voucher_deleted_by_fkey" FOREIGN KEY ("deleted_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_voucher" ADD CONSTRAINT "payment_voucher_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
