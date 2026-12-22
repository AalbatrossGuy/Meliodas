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
pub const SESSION_LIMIT: Duration = Duration::from_secs(60 * 60);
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

async fn authenticated_subject(state: &AppState, socket: &mut WebSocket) -> Option<String> {
    let first_message = timeout(AUTHENTICATION_TIMEOUT, socket.recv())
        .await
        .ok()??
        .ok()?;
    let Message::Text(text) = first_message else {
        return None;
    };
    let message: AuthenticationMessage = serde_json::from_str(&text).ok()?;
    let account = state.token_verifier.verify(&message.token).await.ok()?;
    Some(account.subject)
}

async fn serve_push_socket(state: Arc<AppState>, mut socket: WebSocket) {
    let Some(subject) = authenticated_subject(&state, &mut socket).await else {
        let _ = socket.close().await;
        return;
    };
    let mut notices = state.change_notices.subscribe();
    let (mut sender, mut receiver) = socket.split();
    let mut keepalive = interval(KEEPALIVE_INTERVAL);
    let session_end = sleep(SESSION_LIMIT);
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
