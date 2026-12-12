-- BR-01: end-exclusive stays, including CHECKED_OUT history, occupy one room.
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE reservation_room
  ADD CONSTRAINT reservation_room_departure_after_arrival CHECK (departure_at > arrival_at),
  ADD CONSTRAINT reservation_room_no_overlap EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(arrival_at, departure_at, '[)') WITH &&
  ) WHERE (status NOT IN ('CANCELLED', 'NO_SHOW') AND room_id IS NOT NULL),
  ADD CONSTRAINT reservation_room_occupancy_nonnegative CHECK (adults >= 0 AND children >= 0 AND breakfast >= 0),
  ADD CONSTRAINT reservation_room_discount_valid CHECK (discount_percent BETWEEN 0 AND 100 AND discount_amount >= 0);

-- Date-window board queries also include unassigned rooms and inactive history.
CREATE INDEX reservation_room_board_range_idx ON reservation_room USING gist (tstzrange(arrival_at, departure_at, '[)'));
ALTER TABLE code_sequence ADD CONSTRAINT code_sequence_positive CHECK (next_value > 0);
ALTER TABLE room_class ADD CONSTRAINT room_class_rates_valid CHECK (rack_rate_vnd >= 0 AND rack_rate_usd >= 0 AND std_persons > 0);
ALTER TABLE discount_preset ADD CONSTRAINT discount_preset_range CHECK (percent BETWEEN 0 AND 100);
ALTER TABLE currency ADD CONSTRAINT currency_rate_positive CHECK (rate_to_vnd > 0);

-- BR-05: financial documents and their allocations cannot be hard-deleted.
-- Corrections use cancellation/soft deletion, with the responsible user retained.
CREATE FUNCTION prevent_financial_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Financial records must be cancelled or soft-deleted' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER deposit_no_delete BEFORE DELETE ON deposit FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();
CREATE TRIGGER invoice_no_delete BEFORE DELETE ON invoice FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();
CREATE TRIGGER invoice_line_no_delete BEFORE DELETE ON invoice_line FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();
CREATE TRIGGER invoice_payment_no_delete BEFORE DELETE ON invoice_payment FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();
CREATE TRIGGER invoice_deposit_no_delete BEFORE DELETE ON invoice_deposit FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();
CREATE TRIGGER payment_transfer_no_delete BEFORE DELETE ON payment_transfer FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();
CREATE TRIGGER payment_voucher_no_delete BEFORE DELETE ON payment_voucher FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();
