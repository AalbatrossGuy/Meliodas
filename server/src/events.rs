use std::convert::Infallible;
use std::sync::Arc;

use axum::extract::State;
use axum::http::StatusCode;
use axum::response::Sse;
use axum::response::sse::{Event, KeepAlive};
use futures_util::stream::unfold;
use futures_util::{Stream, StreamExt};
use tokio::sync::broadcast::Receiver;
use tokio::sync::broadcast::error::RecvError;
use tokio::time::sleep;

use crate::AppState;
use crate::auth::Account;
use crate::push::{ChangeMessage, ChangeNotice, DEFAULT_SESSION_LIMIT, KEEPALIVE_INTERVAL};

async fn next_notice(notices: &mut Receiver<ChangeNotice>, subject: &str) -> Option<ChangeNotice> {
    loop {
        match notices.recv().await {
            Ok(notice) if notice.account_subject == subject => return Some(notice),
            Ok(_) | Err(RecvError::Lagged(_)) => {}
            Err(RecvError::Closed) => return None,
        }
    }
}

pub async fn stream_changes(
    State(state): State<Arc<AppState>>,
    account: Account,
) -> Result<Sse<impl Stream<Item = Result<Event, Infallible>>>, StatusCode> {
    let slot = state
        .live_connections
        .claim(&account.subject)
        .ok_or(StatusCode::TOO_MANY_REQUESTS)?;
    let subscription = (state.change_notices.subscribe(), account.subject, slot);
    let changes = unfold(subscription, |(mut notices, subject, slot)| async move {
        let notice = next_notice(&mut notices, &subject).await?;
        let text = serde_json::to_string(&ChangeMessage::from(&notice)).unwrap_or_default();
        Some((Ok(Event::default().data(text)), (notices, subject, slot)))
    });
    let until_session_end = changes.take_until(sleep(DEFAULT_SESSION_LIMIT));
    let keep_alive = KeepAlive::new().interval(KEEPALIVE_INTERVAL);
    Ok(Sse::new(until_session_end).keep_alive(keep_alive))
}
