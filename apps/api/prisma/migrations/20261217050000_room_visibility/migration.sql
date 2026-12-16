ALTER TABLE "room" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;
UPDATE "room" SET "hidden" = true WHERE "number" IN ('801', '802', '9000', '9001');
ALTER TABLE "onehotel_booking_snapshot" ADD COLUMN "written_group_name" TEXT;
