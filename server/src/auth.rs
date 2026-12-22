use std::collections::HashMap;
use std::sync::Arc;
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
    http_client: reqwest::Client,
    cache: RwLock<CachedKeys>,
    refresh_turn: Mutex<()>,
}

impl TokenVerifier {
    pub fn new(issuer_url: String, client_id: String) -> Self {
        Self {
            issuer_url,
            client_id,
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
        Ok(Account {
            subject: claims.sub,
        })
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
