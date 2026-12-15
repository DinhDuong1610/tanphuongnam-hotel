ALTER TABLE "invoice" ADD COLUMN "credit_applied_vnd" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_credit_nonnegative" CHECK ("credit_applied_vnd" >= 0);
