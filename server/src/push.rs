use std::sync::Arc;
use std::time::Duration;

use axum::extract::State;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::response::Response;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use tokio::sync::broadcast::error::RecvError;
use tokio::time::{interval, sleep, timeout};

use crate::AppState;

const AUTHENTICATION_TIMEOUT: Duration = Duration::from_secs(10);
pub const KEEPALIVE_INTERVAL: Duration = Duration::from_secs(30);
const DEFAULT_SESSION_MINUTES: u64 = 30;
const SESSION_MINUTE_CHOICES: [u64; 4] = [5, 15, DEFAULT_SESSION_MINUTES, 60];
pub const DEFAULT_SESSION_LIMIT: Duration = Duration::from_secs(DEFAULT_SESSION_MINUTES * 60);
const MAX_SOCKET_MESSAGE_BYTES: usize = 8192;

#[derive(Clone)]
pub struct ChangeNotice {
    pub account_subject: String,
    pub collection: String,
    pub cursor: i64,
    pub origin_device: String,
}

#[derive(Deserialize)]
struct AuthenticationMessage {
    token: String,
    #[serde(default)]
    minutes: u64,
}

struct PushSession {
    subject: String,
    limit: Duration,
}

fn session_limit(minutes: u64) -> Duration {
    if SESSION_MINUTE_CHOICES.contains(&minutes) {
        return Duration::from_secs(minutes * 60);
    }
    DEFAULT_SESSION_LIMIT
}

#[derive(Serialize)]
pub struct ChangeMessage<'notice> {
    collection: &'notice str,
    cursor: i64,
    device: &'notice str,
}

impl<'notice> From<&'notice ChangeNotice> for ChangeMessage<'notice> {
    fn from(notice: &'notice ChangeNotice) -> Self {
        Self {
            collection: &notice.collection,
            cursor: notice.cursor,
            device: &notice.origin_device,
        }
    }
}

pub async fn open_push_socket(
    State(state): State<Arc<AppState>>,
    upgrade: WebSocketUpgrade,
) -> Response {
    upgrade
        .max_message_size(MAX_SOCKET_MESSAGE_BYTES)
        .max_frame_size(MAX_SOCKET_MESSAGE_BYTES)
        .on_upgrade(move |socket| serve_push_socket(state, socket))
}

async fn authenticated_session(state: &AppState, socket: &mut WebSocket) -> Option<PushSession> {
    let first_message = timeout(AUTHENTICATION_TIMEOUT, socket.recv())
        .await
        .ok()??
        .ok()?;
    let Message::Text(text) = first_message else {
        return None;
    };
    let message: AuthenticationMessage = serde_json::from_str(&text).ok()?;
    let account = state.token_verifier.verify(&message.token).await.ok()?;
    Some(PushSession {
        subject: account.subject,
        limit: session_limit(message.minutes),
    })
}

async fn serve_push_socket(state: Arc<AppState>, mut socket: WebSocket) {
    let Some(PushSession { subject, limit }) = authenticated_session(&state, &mut socket).await
    else {
        let _ = socket.close().await;
        return;
    };
    let Some(_slot) = state.live_connections.claim(&subject) else {
        let _ = socket.close().await;
        return;
    };
    let mut notices = state.change_notices.subscribe();
    let (mut sender, mut receiver) = socket.split();
    let mut keepalive = interval(KEEPALIVE_INTERVAL);
    let session_end = sleep(limit);
    tokio::pin!(session_end);
    loop {
        tokio::select! {
            () = &mut session_end => break,
            notice = notices.recv() => {
                let notice = match notice {
                    Ok(notice) => notice,
                    Err(RecvError::Lagged(_)) => continue,
                    Err(RecvError::Closed) => break,
                };
                if notice.account_subject != subject {
                    continue;
                }
                let change = ChangeMessage::from(&notice);
                let text = serde_json::to_string(&change).unwrap_or_default();
                if sender.send(Message::Text(text.into())).await.is_err() {
                    break;
                }
            }
            _ = keepalive.tick() => {
                if sender.send(Message::Ping(Vec::new().into())).await.is_err() {
                    break;
                }
            }
            incoming = receiver.next() => {
                if !matches!(incoming, Some(Ok(_))) {
                    break;
                }
            }
        }
    }
    let _ = sender.close().await;
}

#[cfg(test)]
mod tests {
    use super::{DEFAULT_SESSION_LIMIT, session_limit};

    #[test]
    fn only_offered_session_times_are_accepted() {
        let minutes = |choice| session_limit(choice).as_secs() / 60;
        assert_eq!([5, 15, 30, 60].map(minutes), [5, 15, 30, 60]);
        for unknown in [0, 1, 45, 61, u64::MAX] {
            assert_eq!(session_limit(unknown), DEFAULT_SESSION_LIMIT);
        }
    }
}
