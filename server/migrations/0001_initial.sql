CREATE SEQUENCE record_change_sequence;

CREATE TABLE sync_records (
    account_subject TEXT NOT NULL,
    collection TEXT NOT NULL,
    record_id TEXT NOT NULL,
    payload TEXT NOT NULL,
    is_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    change_cursor BIGINT NOT NULL DEFAULT nextval('record_change_sequence'),
    PRIMARY KEY (account_subject, collection, record_id)
);

CREATE INDEX sync_records_by_cursor
    ON sync_records (account_subject, collection, change_cursor);

CREATE TABLE sync_devices (
    account_subject TEXT NOT NULL,
    device_id TEXT NOT NULL,
    device_name TEXT NOT NULL,
    platform TEXT NOT NULL,
    last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (account_subject, device_id)
);

CREATE TABLE key_bundles (
    account_subject TEXT PRIMARY KEY,
    wrapped_key TEXT NOT NULL,
    key_salt TEXT NOT NULL,
    format_version INTEGER NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
