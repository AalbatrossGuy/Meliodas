use std::sync::Arc;

use axum::Json;
use axum::Router;
use axum::http::HeaderValue;
use axum::http::header::{
    CACHE_CONTROL, CONTENT_SECURITY_POLICY, HeaderName, REFERRER_POLICY, X_CONTENT_TYPE_OPTIONS,
};
use axum::response::Redirect;
use axum::routing::get;
use reqwest::Url;
use serde::Serialize;
use tower_http::services::ServeDir;
use tower_http::set_header::SetResponseHeaderLayer;

use crate::AppState;
use crate::settings::Settings;

#[derive(Clone, Serialize)]
struct SignInSettings {
    issuer_url: String,
    client_id: String,
}

fn content_security_policy(issuer_url: &str) -> String {
    let issuer_origin = Url::parse(issuer_url)
        .expect("KEYCLOAK_ISSUER_URL must be a URL")
        .origin()
        .ascii_serialization();
    format!(
        "default-src 'none'; script-src 'self'; style-src 'self'; \
         connect-src 'self' {issuer_origin}; base-uri 'none'; form-action 'none'; \
         frame-ancestors 'none'; require-trusted-types-for 'script'"
    )
}

fn fixed_header(name: HeaderName, value: &str) -> SetResponseHeaderLayer<HeaderValue> {
    let value = HeaderValue::from_str(value).expect("valid header value");
    SetResponseHeaderLayer::overriding(name, value)
}

pub fn router(settings: &Settings) -> Router<Arc<AppState>> {
    let sign_in_settings = SignInSettings {
        issuer_url: settings.issuer_url.clone(),
        client_id: settings.client_id.clone(),
    };
    let policy = content_security_policy(&settings.issuer_url);
    Router::new()
        .route("/", get(|| async { Redirect::temporary("/app/") }))
        .route(
            "/app/sign-in.json",
            get(|| async { Json(sign_in_settings) }),
        )
        .nest_service("/app", ServeDir::new(&settings.web_dir))
        .layer(fixed_header(CONTENT_SECURITY_POLICY, &policy))
        .layer(fixed_header(CACHE_CONTROL, "no-cache, no-transform"))
        .layer(fixed_header(REFERRER_POLICY, "no-referrer"))
        .layer(fixed_header(X_CONTENT_TYPE_OPTIONS, "nosniff"))
}
