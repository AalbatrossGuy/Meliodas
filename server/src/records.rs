use std::sync::Arc;

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};

use crate::AppState;
use crate::auth::Account;

const LARGE_COLLECTIONS: [&str; 4] = ["pages", "page-pictures", "parked-contents", "editor-drafts"];
const ALLOWED_COLLECTIONS: [&str; 11] = [
    "bookmarks",
    "history",
    "tabs",
    "prefs",
    "meta",
    "parked-tabs",
    LARGE_COLLECTIONS[0],
    LARGE_COLLECTIONS[1],
    LARGE_COLLECTIONS[2],
    LARGE_COLLECTIONS[3],
    "editor-library",
];
pub const MAX_RECORD_ID_LENGTH: usize = 128;
const MAX_PAYLOAD_LENGTH: usize = 256 * 1024;
const MAX_LARGE_PAYLOAD_LENGTH: usize = 1024 * 1024;
const DEFAULT_PAGE_SIZE: i64 = 1000;

#[derive(Deserialize)]
pub struct ChangesQuery {
    #[serde(default)]
    since: i64,
    limit: Option<i64>,
    #[serde(default)]
    exclude_device: String,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct StoredRecord {
    id: String,
    payload: String,
    deleted: bool,
    cursor: i64,
    stored_at: i64,
    #[serde(skip)]
    origin_device: String,
}

#[derive(Serialize)]
pub struct ChangesPage {
    records: Vec<StoredRecord>,
    cursor: i64,
    more: bool,
    store: String,
    time: i64,
}

pub fn is_plain_text(value: &str) -> bool {
    !value.chars().any(char::is_control)
}

pub fn checked_collection(collection: &str) -> Result<(), StatusCode> {
    if ALLOWED_COLLECTIONS.contains(&collection) {
        return Ok(());
    }
    Err(StatusCode::NOT_FOUND)
}

pub fn payload_limit(collection: &str) -> usize {
    if LARGE_COLLECTIONS.contains(&collection) {
        return MAX_LARGE_PAYLOAD_LENGTH;
    }
    MAX_PAYLOAD_LENGTH
}

pub async fn fetch_record(
    State(state): State<Arc<AppState>>,
    account: Account,
    Path((collection, record_id)): Path<(String, String)>,
) -> Result<Json<StoredRecord>, StatusCode> {
    checked_collection(&collection)?;
    if !is_plain_text(&record_id) {
        return Err(StatusCode::NOT_FOUND);
    }
    sqlx::query_as::<_, StoredRecord>(
        "SELECT record_id AS id, payload, is_deleted AS deleted, \
                change_cursor AS cursor, origin_device, \
                (EXTRACT(EPOCH FROM stored_at) * 1000)::BIGINT AS stored_at \
         FROM sync_records \
         WHERE account_subject = $1 AND collection = $2 AND record_id = $3",
    )
    .bind(&account.subject)
    .bind(&collection)
    .bind(&record_id)
    .fetch_optional(&state.database)
    .await
    .map_err(internal_error)?
    .map(Json)
    .ok_or(StatusCode::NOT_FOUND)
}

pub async fn list_changes(
    State(state): State<Arc<AppState>>,
    account: Account,
    Path(collection): Path<String>,
    Query(query): Query<ChangesQuery>,
) -> Result<Json<ChangesPage>, StatusCode> {
    checked_collection(&collection)?;
    let page_size = query
        .limit
        .unwrap_or(DEFAULT_PAGE_SIZE)
        .clamp(1, DEFAULT_PAGE_SIZE);
    let mut records = sqlx::query_as::<_, StoredRecord>(
        "SELECT record_id AS id, payload, is_deleted AS deleted, \
                change_cursor AS cursor, origin_device, \
                (EXTRACT(EPOCH FROM stored_at) * 1000)::BIGINT AS stored_at \
         FROM sync_records \
         WHERE account_subject = $1 AND collection = $2 AND change_cursor > $3 \
         ORDER BY change_cursor \
         LIMIT $4",
    )
    .bind(&account.subject)
    .bind(&collection)
    .bind(query.since)
    .bind(page_size + 1)
    .fetch_all(&state.database)
    .await
    .map_err(internal_error)?;
    let page_length = usize::try_from(page_size).unwrap_or(1);
    let more = records.len() > page_length;
    records.truncate(page_length);
    let cursor = match records.last() {
        Some(record) => record.cursor,
        None => query.since.min(newest_cursor(&state).await?),
    };
    if !query.exclude_device.is_empty() {
        records.retain(|record| record.origin_device != query.exclude_device);
    }
    Ok(Json(ChangesPage {
        records,
        cursor,
        more,
        store: state.store_id.clone(),
        time: server_time(&state).await?,
    }))
}

async fn server_time(state: &AppState) -> Result<i64, StatusCode> {
    sqlx::query_scalar::<_, i64>("SELECT (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT")
        .fetch_one(&state.database)
        .await
        .map_err(internal_error)
}

async fn newest_cursor(state: &AppState) -> Result<i64, StatusCode> {
    sqlx::query_scalar::<_, i64>(
        "SELECT CASE WHEN is_called THEN last_value ELSE 0 END \
         FROM record_change_sequence",
    )
    .fetch_one(&state.database)
    .await
    .map_err(internal_error)
}

pub fn internal_error(error: sqlx::Error) -> StatusCode {
    tracing::error!(%error, "database error");
    StatusCode::INTERNAL_SERVER_ERROR
}

#[cfg(test)]
mod tests {
    use super::is_plain_text;

    #[test]
    fn control_characters_are_not_plain_text() {
        assert!(is_plain_text("site-fix:3f2a"));
        assert!(!is_plain_text("a\u{0}b"));
        assert!(!is_plain_text("line\nbreak"));
    }
}
