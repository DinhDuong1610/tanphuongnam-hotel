-- BE-13 EXPLAIN showed a full guest scan + top-N sort for common name matches.
-- Preserve the existing selective GIN/prefix paths; let broad matches stop after
-- the twenty most recent profiles without evaluating every historical guest.
CREATE INDEX perf_guest_recent_idx ON guest (updated_at DESC, id DESC)
INCLUDE (full_name, phone, id_number);
