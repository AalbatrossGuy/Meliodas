mod auth;
mod connections;
mod devices;
mod events;
mod keys;
mod push;
mod records;
mod settings;
mod uploads;
mod web;

use std::sync::Arc;

use axum::Router;
use axum::extract::DefaultBodyLimit;
use axum::routing::{get, put};
use sqlx::PgPool;
use sqlx::postgres::PgPoolOptions;
use tokio::net::TcpListener;
use tokio::sync::broadcast;
use tower_http::limit::RequestBodyLimitLayer;
use tower_http::services::ServeDir;
use tower_http::trace::TraceLayer;

use crate::auth::TokenVerifier;
use crate::connections::LiveConnections;
use crate::push::ChangeNotice;
use crate::settings::Settings;

const MAX_REQUEST_BODY_BYTES: usize = 16 * 1024 * 1024;
const CHANGE_NOTICE_BUFFER: usize = 256;

pub struct AppState {
    pub database: PgPool,
    pub token_verifier: TokenVerifier,
    pub change_notices: broadcast::Sender<ChangeNotice>,
    pub store_id: String,
    pub account_bytes: i64,
    pub live_connections: LiveConnections,
}

fn build_router(state: Arc<AppState>, settings: &Settings) -> Router {
    Router::new()
        .nest_service("/updates", ServeDir::new(&settings.updates_dir))
        .merge(web::router(settings))
        .route("/healthz", get(|| async { "ok" }))
        .route(
            "/v1/collections/{collection}/records",
            get(records::list_changes).post(uploads::upload_records),
        )
        .route(
            "/v1/collections/{collection}/records/{record_id}",
            get(records::fetch_record),
        )
        .route("/v1/devices", get(devices::list_devices))
        .route(
            "/v1/devices/{device_id}",
            put(devices::register_device).delete(devices::remove_device),
        )
        .route(
            "/v1/keys",
            get(keys::fetch_key_bundle).put(keys::store_key_bundle),
        )
        .route("/v1/push", get(push::open_push_socket))
        .route("/v1/events", get(events::stream_changes))
        .layer(DefaultBodyLimit::max(MAX_REQUEST_BODY_BYTES))
        .layer(RequestBodyLimitLayer::new(MAX_REQUEST_BODY_BYTES))
        .layer(TraceLayer::new_for_http())
        .with_state(state)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(tracing_subscriber::EnvFilter::from_default_env())
        .init();
    let settings = Settings::from_environment();
    let database = PgPoolOptions::new()
        .max_connections(10)
        .connect(&settings.database_url)
        .await
        .expect("database connection failed");
    sqlx::migrate!()
        .run(&database)
        .await
        .expect("database migration failed");
    let store_id = sqlx::query_scalar::<_, String>("SELECT store_id FROM sync_store")
        .fetch_one(&database)
        .await
        .expect("store identity missing");
    sqlx::query("DELETE FROM staged_records WHERE staged_at < now() - INTERVAL '1 hour'")
        .execute(&database)
        .await
        .expect("cannot drop abandoned uploads");
    let (change_notices, _) = broadcast::channel(CHANGE_NOTICE_BUFFER);
    let state = Arc::new(AppState {
        database,
        token_verifier: TokenVerifier::new(
            settings.issuer_url.clone(),
            settings.client_id.clone(),
            settings.role.clone(),
        ),
        change_notices,
        store_id,
        account_bytes: settings.account_bytes,
        live_connections: LiveConnections::default(),
    });
    let listener = TcpListener::bind(settings.bind_address)
        .await
        .expect("cannot bind listen address");
    tracing::info!(address = %settings.bind_address, "sync server listening");
    axum::serve(listener, build_router(state, &settings))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .expect("server error");
}
