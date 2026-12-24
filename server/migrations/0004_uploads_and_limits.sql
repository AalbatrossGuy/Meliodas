ALTER TABLE sync_records ADD COLUMN stored_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE TABLE account_usage (
    account_subject TEXT PRIMARY KEY,
    stored_bytes BIGINT NOT NULL
);

INSERT INTO account_usage (account_subject, stored_bytes)
SELECT account_subject, SUM(octet_length(record_id) + octet_length(payload))
FROM sync_records
GROUP BY account_subject;

CREATE UNLOGGED TABLE staged_records (
    account_subject TEXT NOT NULL,
    collection TEXT NOT NULL,
    batch_id TEXT NOT NULL,
    record_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    is_deleted BOOLEAN NOT NULL,
    staged_bytes BIGINT NOT NULL,
    staged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_subject, collection, batch_id, record_id)
);

CREATE INDEX staged_records_by_age ON staged_records (staged_at);
