CREATE TABLE sync_store (
    is_only_row BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (is_only_row),
    store_id TEXT NOT NULL DEFAULT gen_random_uuid()::text
);

INSERT INTO sync_store DEFAULT VALUES;
