ALTER TABLE room ADD COLUMN hk_updated_at timestamptz(6), ADD COLUMN hk_updated_by uuid REFERENCES "user"(id) ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX room_hk_updated_by_idx ON room(hk_updated_by);
