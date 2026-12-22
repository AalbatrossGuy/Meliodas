FROM rust:1.95-slim-trixie AS build
WORKDIR /build
ENV CARGO_BUILD_JOBS=4
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY migrations ./migrations
RUN cargo build --release --locked

FROM debian:trixie-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 meliodas
COPY --from=build /build/target/release/meliodas-sync-server /usr/local/bin/meliodas-sync-server
COPY web /srv/web
COPY --from=sync-client SyncCrypto.sys.mjs /srv/web/SyncCrypto.mjs
RUN chmod -R a+rX /srv/web
USER meliodas
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/meliodas-sync-server"]
