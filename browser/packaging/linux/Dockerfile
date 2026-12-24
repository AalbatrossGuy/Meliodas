FROM debian:13-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        appstream appstream-compose ca-certificates desktop-file-utils \
        flatpak squashfs-tools \
    && rm -rf /var/lib/apt/lists/*
