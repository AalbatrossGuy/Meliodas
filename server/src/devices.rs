use std::sync::Arc;

use axum::Json;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use serde::{Deserialize, Serialize};

use crate::AppState;
use crate::auth::Account;
use crate::records::{internal_error, is_plain_text};

const MAX_DEVICE_ID_LENGTH: usize = 128;
const MAX_DEVICE_FIELD_LENGTH: usize = 2048;

#[derive(Deserialize)]
pub struct DeviceDetails {
    name: String,
    #[serde(default)]
    platform: String,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct DeviceEntry {
    id: String,
    name: String,
    platform: String,
    last_seen: String,
}

fn text_invalid(value: &str, max_length: usize) -> bool {
    value.len() > max_length || !is_plain_text(value)
}

fn device_invalid(device_id: &str, details: &DeviceDetails) -> bool {
    device_id.is_empty()
        || details.name.is_empty()
        || text_invalid(device_id, MAX_DEVICE_ID_LENGTH)
        || text_invalid(&details.name, MAX_DEVICE_FIELD_LENGTH)
        || text_invalid(&details.platform, MAX_DEVICE_FIELD_LENGTH)
}

pub async fn register_device(
    State(state): State<Arc<AppState>>,
    account: Account,
    Path(device_id): Path<String>,
    Json(details): Json<DeviceDetails>,
) -> Result<StatusCode, StatusCode> {
    if device_invalid(&device_id, &details) {
        return Err(StatusCode::UNPROCESSABLE_ENTITY);
    }
    sqlx::query(
        "INSERT INTO sync_devices (account_subject, device_id, device_name, platform) \
         VALUES ($1, $2, $3, $4) \
         ON CONFLICT (account_subject, device_id) DO UPDATE \
         SET device_name = EXCLUDED.device_name, \
             platform = EXCLUDED.platform, \
             last_seen = now()",
    )
    .bind(&account.subject)
    .bind(&device_id)
    .bind(&details.name)
    .bind(&details.platform)
    .execute(&state.database)
    .await
    .map_err(internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_devices(
    State(state): State<Arc<AppState>>,
    account: Account,
) -> Result<Json<Vec<DeviceEntry>>, StatusCode> {
    let devices = sqlx::query_as::<_, DeviceEntry>(
        "SELECT device_id AS id, device_name AS name, platform, \
                to_char(last_seen AT TIME ZONE 'UTC', \
                        'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') AS last_seen \
         FROM sync_devices \
         WHERE account_subject = $1 \
         ORDER BY last_seen DESC",
    )
    .bind(&account.subject)
    .fetch_all(&state.database)
    .await
    .map_err(internal_error)?;
    Ok(Json(devices))
}

pub async fn remove_device(
    State(state): State<Arc<AppState>>,
    account: Account,
    Path(device_id): Path<String>,
) -> Result<StatusCode, StatusCode> {
    if !is_plain_text(&device_id) {
        return Ok(StatusCode::NO_CONTENT);
    }
    sqlx::query("DELETE FROM sync_devices WHERE account_subject = $1 AND device_id = $2")
        .bind(&account.subject)
        .bind(&device_id)
        .execute(&state.database)
        .await
        .map_err(internal_error)?;
    Ok(StatusCode::NO_CONTENT)
}
