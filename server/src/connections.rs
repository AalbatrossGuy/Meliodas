use std::collections::HashMap;
use std::sync::{Arc, Mutex, PoisonError};

const MAX_CONNECTIONS_PER_ACCOUNT: usize = 8;

type OpenConnections = Arc<Mutex<HashMap<String, usize>>>;

#[derive(Clone, Default)]
pub struct LiveConnections {
    open: OpenConnections,
}

pub struct ConnectionSlot {
    open: OpenConnections,
    subject: String,
}

impl LiveConnections {
    pub fn claim(&self, subject: &str) -> Option<ConnectionSlot> {
        let mut open = self.open.lock().unwrap_or_else(PoisonError::into_inner);
        let count = open.entry(subject.to_owned()).or_default();
        if *count >= MAX_CONNECTIONS_PER_ACCOUNT {
            return None;
        }
        *count += 1;
        Some(ConnectionSlot {
            open: Arc::clone(&self.open),
            subject: subject.to_owned(),
        })
    }
}

impl Drop for ConnectionSlot {
    fn drop(&mut self) {
        let mut open = self.open.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some(count) = open.get_mut(&self.subject) {
            *count -= 1;
            if *count == 0 {
                open.remove(&self.subject);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{LiveConnections, MAX_CONNECTIONS_PER_ACCOUNT};

    #[test]
    fn each_account_has_its_own_limit_and_closing_frees_a_slot() {
        let connections = LiveConnections::default();
        let mut slots: Vec<_> = (0..MAX_CONNECTIONS_PER_ACCOUNT)
            .map(|_| connections.claim("first").expect("free slot"))
            .collect();
        assert!(connections.claim("first").is_none());
        assert!(connections.claim("second").is_some());
        slots.pop();
        assert!(connections.claim("first").is_some());
    }
}
