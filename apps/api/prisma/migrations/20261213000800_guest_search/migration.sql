CREATE EXTENSION IF NOT EXISTS unaccent;

-- The standard unaccent dictionary is fixed by this migration. Reindex these
-- expression indexes if its rules are ever changed. NFC also handles decomposed input.
CREATE FUNCTION guest_search_fold(value text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, normalize(value, NFC))) $$;

-- Trigram indexes cannot narrow arbitrary two-character substrings. Bigrams can;
-- LIKE below rechecks adjacency/order when multiple bigrams match independently.
CREATE FUNCTION guest_search_bigrams(value text) RETURNS text[]
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
  SELECT coalesce(array_agg(DISTINCT substr(value, position, 2)), ARRAY[]::text[])
  FROM generate_series(1, char_length(value) - 1) AS position
$$;

CREATE INDEX guest_name_search_idx ON guest
USING gin (guest_search_bigrams(guest_search_fold(full_name)));
CREATE INDEX guest_phone_prefix_idx ON guest (phone text_pattern_ops);
CREATE INDEX guest_id_prefix_idx ON guest (lower(id_number) text_pattern_ops);
