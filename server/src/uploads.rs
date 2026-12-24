use std::sync::Arc;

use axum::Json;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};
use sqlx::PgConnection;

use crate::AppState;
use crate::auth::Account;
use crate::push::ChangeNotice;
use crate::records::{
    MAX_RECORD_ID_LENGTH, checked_collection, internal_error, is_plain_text, payload_limit,
};

const MAX_BATCH_RECORDS: usize = 500;

#[derive(Deserialize)]
pub struct IncomingRecord {
    id: String,
    payload: String,
    #[serde(default)]
    deleted: bool,
}

#[derive(Deserialize)]
pub struct UploadBody {
    records: Vec<IncomingRecord>,
}

fn commit_by_default() -> bool {
    true
}

#[derive(Deserialize)]
pub struct UploadQuery {
    #[serde(default)]
    device: String,
    if_cursor: Option<i64>,
    #[serde(default)]
    batch: String,
    #[serde(default = "commit_by_default")]
    commit: bool,
    total: Option<i64>,
}

#[derive(Serialize)]
pub struct UploadResult {
    cursor: i64,
    time: i64,
}

struct UploadTarget<'upload> {
    subject: &'upload str,
    collection: &'upload str,
    batch: &'upload str,
}

#[derive(sqlx::FromRow)]
struct MovedRecords {
    cursor: i64,
    added_bytes: i64,
}

fn checked_batch(records: &[IncomingRecord], payload_limit: usize) -> Result<(), StatusCode> {
    let batch_too_large = records.is_empty() || records.len() > MAX_BATCH_RECORDS;
    let record_invalid = records.iter().any(|record| {
        record.id.is_empty()
            || record.id.len() > MAX_RECORD_ID_LENGTH
            || !is_plain_text(&record.id)
            || !is_plain_text(&record.payload)
            || record.payload.len() > payload_limit
    });
    if batch_too_large || record_invalid {
        return Err(StatusCode::UNPROCESSABLE_ENTITY);
    }
    Ok(())
}

fn checked_query(upload: &UploadQuery) -> Result<(), StatusCode> {
    let name_invalid = [&upload.device, &upload.batch]
        .into_iter()
        .any(|name| name.len() > MAX_RECORD_ID_LENGTH || !is_plain_text(name));
    let unnamed_part = !upload.commit && upload.batch.is_empty();
    if name_invalid || unnamed_part {
        return Err(StatusCode::UNPROCESSABLE_ENTITY);
    }
    Ok(())
}

async fn lock_uploads(connection: &mut PgConnection, subject: &str) -> Result<(), StatusCode> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(subject)
        .execute(connection)
        .await
        .map_err(internal_error)?;
    Ok(())
}

async fn drop_abandoned_parts(
    connection: &mut PgConnection,
    subject: &str,
) -> Result<(), StatusCode> {
    sqlx::query(
        "DELETE FROM staged_records \
         WHERE account_subject = $1 AND staged_at < now() - INTERVAL '1 hour'",
    )
    .bind(subject)
    .execute(connection)
    .await
    .map_err(internal_error)?;
    Ok(())
}

async fn stage_records(
    connection: &mut PgConnection,
    target: &UploadTarget<'_>,
    records: &[IncomingRecord],
) -> Result<(), StatusCode> {
    let ids: Vec<&str> = records.iter().map(|record| record.id.as_str()).collect();
    let payloads: Vec<&str> = records
        .iter()
        .map(|record| record.payload.as_str())
        .collect();
    let removals: Vec<bool> = records.iter().map(|record| record.deleted).collect();
    sqlx::query(
        "INSERT INTO staged_records \
             (account_subject, collection, batch_id, record_id, payload, is_deleted, \
              staged_bytes) \
         SELECT DISTINCT ON (incoming.record_id) \
                $1, $2, $3, incoming.record_id, incoming.payload, incoming.is_deleted, \
                octet_length(incoming.record_id) + octet_length(incoming.payload) \
         FROM UNNEST($4::TEXT[], $5::TEXT[], $6::BOOLEAN[]) WITH ORDINALITY \
              AS incoming (record_id, payload, is_deleted, position) \
         ORDER BY incoming.record_id, incoming.position DESC \
         ON CONFLICT (account_subject, collection, batch_id, record_id) DO UPDATE \
         SET payload = EXCLUDED.payload, \
             is_deleted = EXCLUDED.is_deleted, \
             staged_bytes = EXCLUDED.staged_bytes, \
             staged_at = EXCLUDED.staged_at",
    )
    .bind(target.subject)
    .bind(target.collection)
    .bind(target.batch)
    .bind(ids)
    .bind(payloads)
    .bind(removals)
    .execute(connection)
    .await
    .map_err(internal_error)?;
    Ok(())
}

async fn staged_count(
    connection: &mut PgConnection,
    target: &UploadTarget<'_>,
) -> Result<i64, StatusCode> {
    sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM staged_records \
         WHERE account_subject = $1 AND collection = $2 AND batch_id = $3",
    )
    .bind(target.subject)
    .bind(target.collection)
    .bind(target.batch)
    .fetch_one(connection)
    .await
    .map_err(internal_error)
}

async fn changed_since(
    connection: &mut PgConnection,
    target: &UploadTarget<'_>,
    seen_cursor: i64,
) -> Result<bool, StatusCode> {
    sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS ( \
             SELECT 1 \
             FROM staged_records AS staged \
             JOIN sync_records AS stored \
                 USING (account_subject, collection, record_id) \
             WHERE staged.account_subject = $1 \
               AND staged.collection = $2 \
               AND staged.batch_id = $3 \
               AND stored.change_cursor > $4)",
    )
    .bind(target.subject)
    .bind(target.collection)
    .bind(target.batch)
    .bind(seen_cursor)
    .fetch_one(connection)
    .await
    .map_err(internal_error)
}

async fn move_staged(
    connection: &mut PgConnection,
    target: &UploadTarget<'_>,
    device: &str,
) -> Result<MovedRecords, StatusCode> {
    sqlx::query_as::<_, MovedRecords>(
        "WITH staged AS ( \
             DELETE FROM staged_records \
             WHERE account_subject = $1 AND collection = $2 AND batch_id = $3 \
             RETURNING record_id, payload, is_deleted \
         ), moved AS ( \
             INSERT INTO sync_records \
                 (account_subject, collection, record_id, payload, is_deleted, \
                  origin_device) \
             SELECT $1, $2, staged.record_id, staged.payload, staged.is_deleted, $4 \
             FROM staged \
             ON CONFLICT (account_subject, collection, record_id) DO UPDATE \
             SET payload = EXCLUDED.payload, \
                 is_deleted = EXCLUDED.is_deleted, \
                 origin_device = EXCLUDED.origin_device, \
                 stored_at = EXCLUDED.stored_at, \
                 change_cursor = nextval('record_change_sequence') \
             RETURNING new.change_cursor AS change_cursor, \
                 octet_length(new.record_id) + octet_length(new.payload) \
                 - COALESCE(octet_length(old.record_id) + octet_length(old.payload), 0) \
                     AS added_bytes \
         ) \
         SELECT COALESCE(MAX(moved.change_cursor), 0) AS cursor, \
                COALESCE(SUM(moved.added_bytes), 0)::BIGINT AS added_bytes \
         FROM moved",
    )
    .bind(target.subject)
    .bind(target.collection)
    .bind(target.batch)
    .bind(device)
    .fetch_one(connection)
    .await
    .map_err(internal_error)
}

async fn count_stored_bytes(
    connection: &mut PgConnection,
    subject: &str,
    added_bytes: i64,
) -> Result<(), StatusCode> {
    sqlx::query(
        "INSERT INTO account_usage AS known (account_subject, stored_bytes) \
         VALUES ($1, $2) \
         ON CONFLICT (account_subject) DO UPDATE \
         SET stored_bytes = known.stored_bytes + EXCLUDED.stored_bytes",
    )
    .bind(subject)
    .bind(added_bytes)
    .execute(connection)
    .await
    .map_err(internal_error)?;
    Ok(())
}

async fn stored_bytes(connection: &mut PgConnection, subject: &str) -> Result<i64, StatusCode> {
    let stored = sqlx::query_scalar::<_, i64>(
        "SELECT stored_bytes FROM account_usage WHERE account_subject = $1",
    )
    .bind(subject)
    .fetch_optional(connection)
    .await
    .map_err(internal_error)?;
    Ok(stored.unwrap_or(0))
}

async fn staged_bytes(connection: &mut PgConnection, subject: &str) -> Result<i64, StatusCode> {
    sqlx::query_scalar::<_, i64>(
        "SELECT COALESCE(SUM(staged_bytes), 0)::BIGINT \
         FROM staged_records WHERE account_subject = $1",
    )
    .bind(subject)
    .fetch_one(connection)
    .await
    .map_err(internal_error)
}

async fn server_time(connection: &mut PgConnection) -> Result<i64, StatusCode> {
    sqlx::query_scalar::<_, i64>("SELECT (EXTRACT(EPOCH FROM now()) * 1000)::BIGINT")
        .fetch_one(connection)
        .await
        .map_err(internal_error)
}

async fn commit_batch(
    connection: &mut PgConnection,
    target: &UploadTarget<'_>,
    upload: &UploadQuery,
    account_limit: i64,
) -> Result<i64, StatusCode> {
    if let Some(total) = upload.total
        && staged_count(&mut *connection, target).await? != total
    {
        return Err(StatusCode::CONFLICT);
    }
    if let Some(seen_cursor) = upload.if_cursor
        && changed_since(&mut *connection, target, seen_cursor).await?
    {
        return Err(StatusCode::CONFLICT);
    }
    let moved = move_staged(&mut *connection, target, &upload.device).await?;
    count_stored_bytes(&mut *connection, target.subject, moved.added_bytes).await?;
    let is_growing = moved.added_bytes > 0;
    if is_growing && stored_bytes(connection, target.subject).await? > account_limit {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    }
    Ok(moved.cursor)
}

pub async fn upload_records(
    State(state): State<Arc<AppState>>,
    account: Account,
    Path(collection): Path<String>,
    Query(upload): Query<UploadQuery>,
    Json(body): Json<UploadBody>,
) -> Result<Json<UploadResult>, StatusCode> {
    checked_collection(&collection)?;
    checked_batch(&body.records, payload_limit(&collection))?;
    checked_query(&upload)?;
    let target = UploadTarget {
        subject: &account.subject,
        collection: &collection,
        batch: &upload.batch,
    };
    let mut transaction = state.database.begin().await.map_err(internal_error)?;
    lock_uploads(&mut transaction, target.subject).await?;
    drop_abandoned_parts(&mut transaction, target.subject).await?;
    stage_records(&mut transaction, &target, &body.records).await?;
    let cursor = if upload.commit {
        commit_batch(&mut transaction, &target, &upload, state.account_bytes).await?
    } else if staged_bytes(&mut transaction, target.subject).await? > state.account_bytes {
        return Err(StatusCode::PAYLOAD_TOO_LARGE);
    } else {
        0
    };
    let time = server_time(&mut transaction).await?;
    transaction.commit().await.map_err(internal_error)?;
    if upload.commit {
        let _ = state.change_notices.send(ChangeNotice {
            account_subject: account.subject,
            collection,
            cursor,
            origin_device: upload.device,
        });
    }
    Ok(Json(UploadResult { cursor, time }))
}

#[cfg(test)]
mod tests {
    use super::{IncomingRecord, checked_batch};

    fn record(id: &str) -> IncomingRecord {
        IncomingRecord {
            id: id.to_owned(),
            payload: "sealed".to_owned(),
            deleted: false,
        }
    }

    #[test]
    fn batches_with_control_characters_in_ids_are_refused() {
        assert!(checked_batch(&[record("plain")], 100).is_ok());
        assert!(checked_batch(&[record("a\u{0}b")], 100).is_err());
        assert!(checked_batch(&[], 100).is_err());
    }
}
