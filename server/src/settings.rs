use std::env;
use std::net::SocketAddr;

pub struct Settings {
    pub database_url: String,
    pub issuer_url: String,
    pub client_id: String,
    pub bind_address: SocketAddr,
    pub updates_dir: String,
    pub web_dir: String,
}

fn required_variable(name: &str) -> String {
    env::var(name).unwrap_or_else(|_| panic!("{name} must be set"))
}

impl Settings {
    pub fn from_environment() -> Self {
        let bind_address = env::var("SYNC_BIND_ADDRESS")
            .unwrap_or_else(|_| "0.0.0.0:8080".to_owned())
            .parse()
            .expect("SYNC_BIND_ADDRESS must be host:port");
        Self {
            database_url: required_variable("DATABASE_URL"),
            issuer_url: required_variable("KEYCLOAK_ISSUER_URL")
                .trim_end_matches('/')
                .to_owned(),
            client_id: required_variable("SYNC_CLIENT_ID"),
            bind_address,
            updates_dir: env::var("SYNC_UPDATES_DIR").unwrap_or_else(|_| "/srv/updates".to_owned()),
            web_dir: env::var("SYNC_WEB_DIR").unwrap_or_else(|_| "/srv/web".to_owned()),
        }
    }
}
