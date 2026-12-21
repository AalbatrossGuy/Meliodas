use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::extract::FromRequestParts;
use axum::http::StatusCode;
use axum::http::request::Parts;
use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header};
use serde::Deserialize;
use tokio::sync::RwLock;

use crate::AppState;

const KEY_REFRESH_INTERVAL: Duration = Duration::from_secs(60);

#[derive(Deserialize)]
struct AccessClaims {
    sub: String,
    azp: Option<String>,
}

pub struct Account {
    pub subject: String,
}

struct CachedKeys {
    keys_by_id: HashMap<String, DecodingKey>,
    fetched_at: Option<Instant>,
}

pub struct TokenVerifier {
    issuer_url: String,
    client_id: String,
    http_client: reqwest::Client,
    cache: RwLock<CachedKeys>,
}

impl TokenVerifier {
    pub fn new(issuer_url: String, client_id: String) -> Self {
        Self {
            issuer_url,
            client_id,
            http_client: reqwest::Client::new(),
            cache: RwLock::new(CachedKeys {
                keys_by_id: HashMap::new(),
                fetched_at: None,
            }),
        }
    }

    async fn refresh_keys(&self) -> Result<(), StatusCode> {
        let mut cache = self.cache.write().await;
        let recently_fetched = cache
            .fetched_at
            .is_some_and(|fetched| fetched.elapsed() < KEY_REFRESH_INTERVAL);
        if recently_fetched {
            return Ok(());
        }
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
        cache.keys_by_id = key_set
            .keys
            .iter()
            .filter_map(|jwk| {
                let key_id = jwk.common.key_id.clone()?;
                DecodingKey::from_jwk(jwk).ok().map(|key| (key_id, key))
            })
            .collect();
        cache.fetched_at = Some(Instant::now());
        Ok(())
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
        let claims = decode::<AccessClaims>(token, &decoding_key, &validation)
            .map_err(|_| StatusCode::UNAUTHORIZED)?
            .claims;
        if claims.azp.as_deref() != Some(self.client_id.as_str()) {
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
