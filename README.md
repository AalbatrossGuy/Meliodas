# Meliodas

A browser for me. Meliodas is a Firefox (Gecko) based browser with uBlock Origin and Bitwarden built in, a self-hosted SearXNG instance as the default search engine, privacy-first defaults, a streamed remote browser on your own server, and (in a later phase) a self-hosted Rust sync server.

## Layout

| Path | What it holds |
|---|---|
| `browser/` | The Gecko fork: pinned Firefox version, branding, policies, prefs, patches and build scripts |
| `benchmarks/` | Speed gate: Speedometer 3.1, JetStream 3.0, launch time and memory across browsers |
| `remote/` | Streamed remote browser image (Selkies with Meliodas defaults) |
| `deploy/` | Server deployment: compose stack with oauth2-proxy in front of the remote browser |

## Try the defaults on stock Firefox

```sh
python3 browser/scripts/apply_defaults_to_firefox.py
open browser/stock-test/Firefox.app
```

This copies `/Applications/Firefox.app` into `browser/stock-test/`, adds `policies.json` and the AutoConfig prefs, and ad-hoc signs the copy. The original app is left untouched.

On first run, open Bitwarden, choose "Self-hosted" and enter your Vaultwarden URL. Then, in Bitwarden settings, set autofill to fill on click and turn the inline menu off.

## Build Meliodas (macOS)

```sh
rustup toolchain install 1.95.0 --profile minimal
python3 browser/scripts/fetch_source.py
python3 browser/scripts/apply_patches.py
python3 browser/scripts/build.py --profile dev
```

`fetch_source.py` downloads the Firefox release named in `browser/firefox-version.txt` and checks its SHA-256. `apply_patches.py` adds the Meliodas branding, overlay files and patches. `build.py` bootstraps the toolchain, builds, packages, injects the defaults, signs ad hoc with `mach macos-sign` and writes `browser/dist/Meliodas-<version>-macos-<profile>.dmg`. Rust 1.95.0 matches the LLVM of Mozilla's clang, which the release profile's cross-language LTO needs.

| Profile | Use | Build |
|---|---|---|
| `dev` (default) | Everyday work and testing | Plain optimised build, about 7 minutes clean on an M5 Pro, seconds for small changes |
| `release` | Stable releases only | LTO plus 3-stage PGO, 1.5 to 2 hours |

A first build needs about 40 GB of disk. Put a Google Safe Browsing API key in `browser/keys/safebrowsing.key` (gitignored, mode 600) before building; configure stops if it is missing.

Linux builds run in a capped container on the server (10 CPUs, 14 GB memory, 2 compile jobs, dev profile only). The key file must exist on the build server too:

```sh
sh browser/builders/linux/build.sh dev
```

## Remote browser

```sh
rsync -a --relative browser/distribution/policies.json browser/prefs/autoconfig.js browser/prefs/meliodas.cfg remote/ deploy/compose.yaml deploy/.env.example deploy/allowed-emails.example.txt server:meliodas/
ssh server 'cp -n ~/meliodas/deploy/.env.example ~/meliodas/deploy/.env && chmod 600 ~/meliodas/deploy/.env'
ssh server 'openssl rand -base64 32 | tr -- "+/" "-_" | tr -d "="'
ssh server 'cd ~/meliodas/deploy && docker compose up -d --build'
```

The image needs the Linux build first: run `sh browser/builders/linux/build.sh dev` on the server so `browser/dist/meliodas-linux-x86_64-dev.tar.xz` exists.

Fill `.env` before the last command: Keycloak issuer, client secret, and the cookie secret printed by the third command. Also create `deploy/allowed-emails.txt` on the server (see `deploy/allowed-emails.example.txt`) with the email of every Keycloak account allowed in. The stack runs the Linux Meliodas build inside Selkies, streamed over WebSocket, with oauth2-proxy and Keycloak in front. Point a tunnel or reverse proxy at `127.0.0.1:${SELKIES_AUTH_PORT}`.

## Speed gate

```sh
python3 -m venv benchmarks/.venv
benchmarks/.venv/bin/pip install -r benchmarks/requirements.txt
benchmarks/.venv/bin/python benchmarks/run_speed_gate.py --browsers firefox firefox-defaults meliodas chrome brave
```

Results are written to `benchmarks/results/`.

## Licence

MIT for this repository's own files. Files patched from Firefox keep their MPL-2.0 licence.
