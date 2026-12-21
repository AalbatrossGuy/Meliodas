FROM ubuntu:24.04

ARG RUST_VERSION=1.95.0

ENV DEBIAN_FRONTEND=noninteractive \
    MOZBUILD_STATE_PATH=/mozbuild \
    PATH=/root/.cargo/bin:$PATH

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        bash ca-certificates curl findutils git gzip make patch perl \
        python3 python3-venv tar unzip xz-utils \
    && curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs \
        | sh -s -- -y --profile minimal --default-toolchain "${RUST_VERSION}"

WORKDIR /meliodas
