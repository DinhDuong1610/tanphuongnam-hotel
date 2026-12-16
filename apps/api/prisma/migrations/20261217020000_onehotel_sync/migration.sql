ALTER TABLE reservation_room ADD COLUMN onehotel_hash TEXT, ADD COLUMN onehotel_cell_id TEXT;
CREATE TABLE onehotel_sync_run (
  id UUID PRIMARY KEY,
  trigger "PortalSyncTrigger" NOT NULL,
  status "PortalSyncRunStatus" NOT NULL DEFAULT 'RUNNING',
  sync_from TEXT NOT NULL,
  started_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at TIMESTAMPTZ(6),
  started_by UUID NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  received INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  cancelled INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  seen_reservation_ids TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]
);
CREATE INDEX onehotel_sync_run_status_started_at_idx ON onehotel_sync_run(status, started_at);
CREATE TABLE onehotel_booking_snapshot (
  id UUID PRIMARY KEY,
  reservation_id TEXT NOT NULL UNIQUE,
  raw JSONB NOT NULL,
  last_seen_run_id UUID NOT NULL REFERENCES onehotel_sync_run(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  synced_at TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  local_reservation_id UUID REFERENCES reservation(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  written_hash TEXT
);
CREATE INDEX onehotel_booking_snapshot_last_seen_run_id_idx ON onehotel_booking_snapshot(last_seen_run_id);
CREATE INDEX onehotel_booking_snapshot_local_reservation_id_idx ON onehotel_booking_snapshot(local_reservation_id);

-- OH occupancy, like KBTT, is compared by hotel nights. Preserve exact-instant
-- exclusion for manual/manual stays while allowing a noon departure before an
-- OH arrival on the same business date.
ALTER TABLE reservation_room DROP CONSTRAINT reservation_room_no_overlap;
ALTER TABLE reservation_room ADD CONSTRAINT reservation_room_no_overlap
  EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(arrival_at, departure_at, '[)') WITH &&
  ) WHERE (status NOT IN ('CANCELLED', 'NO_SHOW') AND room_id IS NOT NULL
    AND NOT COALESCE(legacy_code LIKE 'KBTT:%', false)
    AND NOT COALESCE(legacy_code LIKE 'OH:%', false));

ALTER TABLE reservation_room ADD CONSTRAINT reservation_room_onehotel_nights_no_overlap
  EXCLUDE USING gist (
    room_id WITH =,
    daterange(
      (arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
      GREATEST((departure_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
        (arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1), '[)'
    ) WITH &&
  ) WHERE (status NOT IN ('CANCELLED', 'NO_SHOW') AND room_id IS NOT NULL
    AND COALESCE(legacy_code LIKE 'OH:%', false));

-- KBTT/OH pairs are already guarded by the existing portal/manual night rule.
ALTER TABLE reservation_room ADD CONSTRAINT reservation_room_onehotel_manual_nights_no_overlap
  EXCLUDE USING gist (
    room_id WITH =,
    daterange(
      (arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
      GREATEST((departure_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date,
        (arrival_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 1), '[)'
    ) WITH &&,
    (COALESCE(legacy_code LIKE 'OH:%', false)) WITH <>
  ) WHERE (status NOT IN ('CANCELLED', 'NO_SHOW') AND room_id IS NOT NULL
    AND NOT COALESCE(legacy_code LIKE 'KBTT:%', false));
