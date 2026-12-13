ALTER TABLE deposit ADD COLUMN cancel_reason text;
ALTER TABLE payment_transfer ADD COLUMN cancel_reason text;
ALTER TABLE payment_voucher ADD COLUMN cancel_reason text, ADD COLUMN cancelled_at timestamptz(6), ADD COLUMN cancelled_by uuid REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE invoice_line ADD COLUMN payment_transfer_id uuid REFERENCES payment_transfer(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX invoice_line_payment_transfer_id_idx ON invoice_line(payment_transfer_id);
