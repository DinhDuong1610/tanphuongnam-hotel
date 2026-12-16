-- Preserve raw portal timestamps while matching occupancy by Vietnam hotel nights.
-- Manual/manual constraints retain their original exact-timestamp semantics.
ALTER TABLE reservation_room DROP CONSTRAINT reservation_room_no_overlap;
ALTER TABLE reservation_room ADD CONSTRAINT reservation_room_no_overlap
  EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(arrival_at, departure_at, '[)') WITH &&
  ) WHERE (status NOT IN ('CANCELLED', 'NO_SHOW') AND room_id IS NOT NULL
    AND NOT COALESCE(legacy_code LIKE 'KBTT:%', false));

-- KBTT/KBTT: date ranges share a night, with at least one night for same-day stays.
ALTER TABLE reservation_room ADD CONSTRAINT reservation_room_portal_nights_no_overlap
  EXCLUDE USING gist (
    room_id WITH =,
    daterange(
      (arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
      GREATEST((departure_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
        (arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1), '[)'
    ) WITH &&
  ) WHERE (status NOT IN ('CANCELLED', 'NO_SHOW') AND room_id IS NOT NULL
    AND COALESCE(legacy_code LIKE 'KBTT:%', false));

-- Mixed manual/KBTT pairs also share the night rule. The <> discriminator
-- excludes same-source pairs, which are covered by the two constraints above.
ALTER TABLE reservation_room ADD CONSTRAINT reservation_room_portal_manual_nights_no_overlap
  EXCLUDE USING gist (
    room_id WITH =,
    daterange(
      (arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
      GREATEST((departure_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
        (arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1), '[)'
    ) WITH &&,
    (COALESCE(legacy_code LIKE 'KBTT:%', false)) WITH <>
  ) WHERE (status NOT IN ('CANCELLED', 'NO_SHOW') AND room_id IS NOT NULL);
