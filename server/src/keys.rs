use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};

use crate::AppState;
use crate::auth::Account;
use crate::records::{internal_error, is_plain_text};

const MAX_KEY_FIELD_LENGTH: usize = 4096;

#[derive(Serialize, sqlx::FromRow)]
pub struct KeyBundle {
    wrapped_key: String,
    key_salt: String,
    format_version: i32,
}

#[derive(Deserialize)]
pub struct KeyBundleUpload {
    wrapped_key: String,
    key_salt: String,
    format_version: i32,
    #[serde(default)]
    replace: bool,
}

pub async fn fetch_key_bundle(
    State(state): State<Arc<AppState>>,
    account: Account,
) -> Result<Json<KeyBundle>, StatusCode> {
    sqlx::query_as::<_, KeyBundle>(
        "SELECT wrapped_key, key_salt, format_version \
         FROM key_bundles WHERE account_subject = $1",
    )
    .bind(&account.subject)
    .fetch_optional(&state.database)
    .await
    .map_err(internal_error)?
    .map(Json)
    .ok_or(StatusCode::NOT_FOUND)
}

pub async fn store_key_bundle(
    State(state): State<Arc<AppState>>,
    account: Account,
    Json(upload): Json<KeyBundleUpload>,
) -> Result<StatusCode, StatusCode> {
    let invalid = [&upload.wrapped_key, &upload.key_salt]
        .into_iter()
        .any(|value| {
            value.is_empty() || value.len() > MAX_KEY_FIELD_LENGTH || !is_plain_text(value)
        });
    if invalid {
        return Err(StatusCode::UNPROCESSABLE_ENTITY);
    }
    let stored_rows = sqlx::query(
        "INSERT INTO key_bundles \
             (account_subject, wrapped_key, key_salt, format_version) \
         VALUES ($1, $2, $3, $4) \
         ON CONFLICT (account_subject) DO UPDATE \
         SET wrapped_key = EXCLUDED.wrapped_key, \
             key_salt = EXCLUDED.key_salt, \
             format_version = EXCLUDED.format_version, \
             updated_at = now() \
         WHERE $5",
    )
    .bind(&account.subject)
    .bind(&upload.wrapped_key)
    .bind(&upload.key_salt)
    .bind(upload.format_version)
    .bind(upload.replace)
    .execute(&state.database)
    .await
    .map_err(internal_error)?
    .rows_affected();
    if stored_rows == 0 {
        return Err(StatusCode::CONFLICT);
    }
    Ok(StatusCode::NO_CONTENT)
}
