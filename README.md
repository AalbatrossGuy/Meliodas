# Meliodas

A browser for me. Meliodas is a Firefox (Gecko) based browser with uBlock Origin and Bitwarden built in, a self-hosted SearXNG instance as the default search engine, privacy-first defaults, a streamed remote browser on your own server, and a self-hosted, end-to-end encrypted Rust sync server.

## Layout

| Path | What it holds |
|---|---|
| `browser/` | The Gecko fork: pinned Firefox version, branding, policies, prefs, patches and build scripts |
| `benchmarks/` | Speed gate: Speedometer 3.1, JetStream 3.0, launch time and memory across browsers |
| `remote/` | Streamed remote browser image (Selkies with Meliodas defaults) |
| `server/` | Rust sync server, plus Meliodas Web in `server/web/` |
| `deploy/` | Server deployment: compose stack and the systemd units that start the remote browser on demand |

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

Linux builds run in a capped container on the server (10 CPUs, 14 GB memory, 10 compile jobs, fewer if memory runs out, dev profile only). The key file must exist on the build server too:

```sh
sh browser/builders/linux/build.sh dev
```

## Remote browser

```sh
rsync -a --relative browser/distribution/policies.json browser/prefs/autoconfig.js browser/prefs/meliodas.cfg remote/ server/ browser/overlay/browser/components/meliodassync/ deploy/compose.yaml deploy/systemd/ deploy/.env.example deploy/allowed-emails.example.txt server:meliodas/
ssh server 'cp -n ~/meliodas/deploy/.env.example ~/meliodas/deploy/.env && chmod 600 ~/meliodas/deploy/.env'
ssh server 'openssl rand -base64 32 | tr -- "+/" "-_" | tr -d "="'
ssh server 'cd ~/meliodas/deploy && docker compose --profile browser build && docker compose up -d'
```

The image needs the Linux build first: run `sh browser/builders/linux/build.sh dev` on the server so `browser/dist/meliodas-linux-x86_64-dev.tar.xz` exists.

Fill `.env` before the last command: Keycloak issuer, client secret, and the cookie secret printed by the third command. Also create `deploy/allowed-emails.txt` on the server (see `deploy/allowed-emails.example.txt`) with the email of every Keycloak account allowed in. The stack runs the Linux Meliodas build inside Selkies, streamed over WebSocket, with oauth2-proxy and Keycloak in front. Point a tunnel or reverse proxy at `127.0.0.1:${SELKIES_AUTH_PORT}`.

The remote browser runs only while someone is signed in to it. systemd starts its containers on the first connection and stops them 10 minutes after the last one closes. Open tabs are restored on the next start; downloads in progress are not. Install the units once:

```sh
ssh server 'mkdir -p ~/.config/systemd/user && cp ~/meliodas/deploy/systemd/* ~/.config/systemd/user/'
ssh server 'systemctl --user daemon-reload && systemctl --user enable --now meliodas-browser.socket'
ssh -t server 'sudo loginctl enable-linger "$USER"'
```

Without lingering, the socket disappears when you log out of the server.

## Meliodas Web

The sync server serves a small page at `/app/` with your synced tabs, bookmarks and history. The page decrypts everything on the device, and changes arrive over server-sent events from `/v1/events`. Add `https://<sync host>/app/` to the redirect URIs and `https://<sync host>` to the web origins of the sync client in Keycloak.

Whoever controls the server can change this page, so only enter the recovery key if you trust the server.

## Signed updates

Create the signing key on the server once, back it up, and put its public half in `UpdateChecker.sys.mjs` as `SIGNING_PUBLIC_KEY`:

```sh
ssh server 'umask 077; mkdir -p ~/.config/meliodas; openssl genpkey -algorithm ed25519 -out ~/.config/meliodas/update-signing.pem'
ssh server 'openssl pkey -in ~/.config/meliodas/update-signing.pem -pubout -outform DER | tail -c 32 | base64'
```

`publish_update.py` signs the manifest with that key, and Meliodas ignores a manifest without a valid signature.

## Speed gate

```sh
python3 -m venv benchmarks/.venv
benchmarks/.venv/bin/pip install -r benchmarks/requirements.txt
benchmarks/.venv/bin/python benchmarks/run_speed_gate.py --browsers firefox firefox-defaults meliodas chrome brave
```

Results are written to `benchmarks/results/`.

## Tests

### Checks without a browser build

Set them up once, then run everything with one command:

```sh
python3 -m venv tests/checks/.venv
tests/checks/.venv/bin/pip install -r tests/checks/requirements.txt
npm ci --prefix tests/checks
tests/checks/.venv/bin/python tests/checks/run_all.py
```

You also need Node 22.15 or newer and Rust. Add group names to run only some of them:

| Group | What it checks |
|---|---|
| `secrets` | No keys, tokens, private addresses or personal folder paths in the files |
| `files` | Code files stay within 500 lines and JSON is valid |
| `front-end` | JavaScript (ESLint), CSS, colours only in the colour files, Fluent texts, no "Firefox" in texts people read |
| `python` | ruff and mypy, with type hints required |
| `unit` | The Node tests in `tests/unit` |
| `tree` | All patches apply exactly to a fresh Firefox source, every new file is registered, every text id exists |
| `server` | `cargo fmt`, `clippy` and `cargo test` |

`tree` unpacks the source archive into a temporary folder (about 5 GB and two minutes) and leaves `browser/source` alone.

### Browser tests

These drive a built Meliodas. They use the Mac dev build in `browser/dist` unless `MELIODAS_APP` points to another one.

```sh
python3 -m venv tests/.venv
tests/.venv/bin/pip install -r tests/requirements.txt
tests/.venv/bin/python -m pytest tests/browser -n 4 --dist loadfile
```

### What GitHub runs

| Workflow | When | What |
|---|---|---|
| Checks | Every push and pull request | All groups above. `tree` runs only when `browser/` changed and `server` only when `server/` changed |
| Browser tests | Pushes to main that change `browser/` or `tests/browser/`, or by hand | A Linux build from Mozilla's own binaries plus our JavaScript, styles and texts, then the browser tests |
| Dependency audit | Mondays, or by hand | `cargo audit` on the server |

The GitHub browser build compiles nothing, so the parts written in C++ are missing from it. Tests that need them are skipped there and say why. Run the browser tests on a real build before a release.

## Licence

MIT for this repository's own files. Files patched from Firefox keep their MPL-2.0 licence.
