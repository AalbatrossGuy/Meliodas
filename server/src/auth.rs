use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

use axum::extract::FromRequestParts;
use axum::http::StatusCode;
use axum::http::request::Parts;
use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde::Deserialize;
use tokio::sync::{Mutex, RwLock};

use crate::AppState;

const KEY_REFRESH_INTERVAL: Duration = Duration::from_secs(60);
const FAILED_FETCH_RETRY_INTERVAL: Duration = Duration::from_secs(5);
const KEY_FETCH_TIMEOUT: Duration = Duration::from_secs(5);

#[derive(Deserialize)]
struct AccessClaims {
    sub: String,
    azp: Option<String>,
    typ: Option<String>,
    #[serde(default)]
    resource_access: HashMap<String, ClientAccess>,
}

#[derive(Default, Deserialize)]
struct ClientAccess {
    #[serde(default)]
    roles: Vec<String>,
}

impl AccessClaims {
    fn roles_on(&self, client_id: &str) -> &[String] {
        self.resource_access
            .get(client_id)
            .map_or(&[], |access| access.roles.as_slice())
    }
}

pub struct Account {
    pub subject: String,
}

struct CachedKeys {
    keys_by_id: HashMap<String, DecodingKey>,
    fetched_at: Option<Instant>,
    failed_at: Option<Instant>,
}

impl CachedKeys {
    fn refresh_verdict(&self) -> Option<Result<(), StatusCode>> {
        let failed_recently = self
            .failed_at
            .is_some_and(|failed| failed.elapsed() < FAILED_FETCH_RETRY_INTERVAL);
        if failed_recently {
            return Some(Err(StatusCode::SERVICE_UNAVAILABLE));
        }
        let fetched_recently = self
            .fetched_at
            .is_some_and(|fetched| fetched.elapsed() < KEY_REFRESH_INTERVAL);
        fetched_recently.then_some(Ok(()))
    }
}

pub struct TokenVerifier {
    issuer_url: String,
    client_id: String,
    sync_role: String,
    http_client: reqwest::Client,
    cache: RwLock<CachedKeys>,
    refresh_turn: Mutex<()>,
    role_was_used: AtomicBool,
}

impl TokenVerifier {
    pub fn new(issuer_url: String, client_id: String, sync_role: String) -> Self {
        Self {
            issuer_url,
            client_id,
            sync_role,
            http_client: reqwest::Client::builder()
                .timeout(KEY_FETCH_TIMEOUT)
                .build()
                .expect("http client"),
            cache: RwLock::new(CachedKeys {
                keys_by_id: HashMap::new(),
                fetched_at: None,
                failed_at: None,
            }),
            refresh_turn: Mutex::new(()),
            role_was_used: AtomicBool::new(false),
        }
    }

    async fn fetch_keys(&self) -> Result<HashMap<String, DecodingKey>, StatusCode> {
        let certs_url = format!("{}/protocol/openid-connect/certs", self.issuer_url);
        let key_set: JwkSet = self
            .http_client
            .get(certs_url)
            .send()
            .await
            .and_then(reqwest::Response::error_for_status)
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?
            .json()
            .await
            .map_err(|_| StatusCode::SERVICE_UNAVAILABLE)?;
        Ok(key_set
            .keys
            .iter()
            .filter_map(|jwk| {
                let key_id = jwk.common.key_id.clone()?;
                DecodingKey::from_jwk(jwk).ok().map(|key| (key_id, key))
            })
            .collect())
    }

    async fn refresh_keys(&self) -> Result<(), StatusCode> {
        let _turn = self.refresh_turn.lock().await;
        if let Some(verdict) = self.cache.read().await.refresh_verdict() {
            return verdict;
        }
        let fetched = self.fetch_keys().await;
        let mut cache = self.cache.write().await;
        match fetched {
            Ok(keys_by_id) => {
                cache.keys_by_id = keys_by_id;
                cache.fetched_at = Some(Instant::now());
                cache.failed_at = None;
                Ok(())
            }
            Err(status) => {
                cache.failed_at = Some(Instant::now());
                Err(status)
            }
        }
    }

    async fn decoding_key(&self, key_id: &str) -> Result<DecodingKey, StatusCode> {
        if let Some(key) = self.cache.read().await.keys_by_id.get(key_id) {
            return Ok(key.clone());
        }
        self.refresh_keys().await?;
        self.cache
            .read()
            .await
            .keys_by_id
            .get(key_id)
            .cloned()
            .ok_or(StatusCode::UNAUTHORIZED)
    }

    pub async fn verify(&self, token: &str) -> Result<Account, StatusCode> {
        let header = decode_header(token).map_err(|_| StatusCode::UNAUTHORIZED)?;
        let key_id = header.kid.ok_or(StatusCode::UNAUTHORIZED)?;
        let decoding_key = self.decoding_key(&key_id).await?;
        let mut validation = Validation::new(Algorithm::RS256);
        validation.set_issuer(&[&self.issuer_url]);
        validation.validate_aud = false;
        validation.set_required_spec_claims(&["exp", "iss", "sub"]);
        let claims = decode::<AccessClaims>(token, &decoding_key, &validation)
            .map_err(|_| StatusCode::UNAUTHORIZED)?
            .claims;
        let wrong_client = claims.azp.as_deref() != Some(self.client_id.as_str());
        let not_access_token = claims.typ.as_deref() != Some("Bearer");
        if wrong_client || not_access_token {
            return Err(StatusCode::UNAUTHORIZED);
        }
        self.check_role(&claims)?;
        Ok(Account {
            subject: claims.sub,
        })
    }

    fn note_first_role_use(&self) {
        if !self.role_was_used.swap(true, Ordering::Relaxed) {
            tracing::info!("the sync role from Keycloak works");
        }
    }

    fn check_role(&self, claims: &AccessClaims) -> Result<(), StatusCode> {
        let roles = claims.roles_on(&self.client_id);
        if roles.contains(&self.sync_role) {
            self.note_first_role_use();
            return Ok(());
        }
        tracing::warn!(
            roles_on_this_client = roles.len(),
            "refused an account without the sync role"
        );
        Err(StatusCode::FORBIDDEN)
    }
}

impl FromRequestParts<Arc<AppState>> for Account {
    type Rejection = StatusCode;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &Arc<AppState>,
    ) -> Result<Self, Self::Rejection> {
        let token = parts
            .headers
            .get(axum::http::header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok())
            .and_then(|value| value.strip_prefix("Bearer "))
            .ok_or(StatusCode::UNAUTHORIZED)?;
        state.token_verifier.verify(token).await
    }
}

#[cfg(test)]
mod tests {
    use axum::http::StatusCode;

    use super::{AccessClaims, TokenVerifier};

    fn verdict(token_body: &str) -> Result<(), StatusCode> {
        let claims: AccessClaims = serde_json::from_str(token_body).expect("claims");
        TokenVerifier::new(
            "https://sign-in.test".to_owned(),
            "meliodas".to_owned(),
            "may-sync".to_owned(),
        )
        .check_role(&claims)
    }

    fn verdict_for(resource_access: &str) -> Result<(), StatusCode> {
        verdict(&format!(
            r#"{{"sub": "1", "realm_access": {{"roles": ["may-sync"]}}, "resource_access": {resource_access}}}"#
        ))
    }

    #[test]
    fn the_role_on_the_sync_client_is_enough() {
        assert!(verdict_for(r#"{"meliodas": {"roles": ["other", "may-sync"]}}"#).is_ok());
    }

    #[test]
    fn the_same_role_elsewhere_does_not_count() {
        assert!(verdict_for(r#"{"account": {"roles": ["may-sync"]}}"#).is_err());
    }

    #[test]
    fn only_the_exact_role_counts() {
        assert!(verdict_for(r#"{"meliodas": {"roles": ["May-Sync", "may-sync-admin"]}}"#).is_err());
        assert!(verdict_for(r#"{"meliodas": {}}"#).is_err());
        assert!(verdict(r#"{"sub": "1"}"#).is_err());
    }
}
