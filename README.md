<p align="center">
  <img src="browser/icons/logo/16-mist-dragon-1024.png" alt="Meliodas logo" width="200">
</p>

<h1 align="center"><b>Meliodas</b></h1>

<h3 align="center"><i>A custom fork of firefox tuned according to my liking</i></h3>

<p align="center">
<img src="https://img.shields.io/badge/Version-1.0.2-33587d" alt="Version">
<img src="https://img.shields.io/badge/Firefox-162.0.2-33587d?logo=firefoxbrowser&logoColor=white" alt="Firefox 162.0.2">
<img src="https://img.shields.io/badge/macOS-Apple%20silicon-33587d?logo=apple&logoColor=white" alt="macOS, Apple silicon">
<img src="https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-33587d" alt="Windows 10 and 11, 64-bit">
<img src="https://img.shields.io/badge/Linux-x86__64-33587d?logo=linux&logoColor=white" alt="Linux x86_64">
<img src="https://img.shields.io/badge/Sync-encrypted-33587d" alt="Sync is end-to-end encrypted">
<img src="https://img.shields.io/badge/License-MIT-33587d" alt="MIT licence">
</p>

## Preface

Well, I wanted to make a custom fork of a browser that would be private enough and consist of some features that would help me integrate my self hosted services on [Vargo](https://vargoseus.com) to make my day-to-day life easier in terms of browsing and working on the internet. Especially, cross-device syncing. I never found a browser that would let me sync **open tabs**, history, etc. via a self hosted sync engine hence I built Meliodas Sync.  I did not want to invest time in building an engine from scratch hence chose an engine that's already available. I chose gecko (by mozilla) over chromium because it's comparatively more private & secure. I believe in user freedom hence nearly everything is customizable and I also have a thing for minimalistic designs hence this simplistic UI. Try it out if you want to but remember that it mainly addresses my pain points I have with existing browsers, so it might not be to your liking.

## Browser Screenshots

<details>
<summary>Light and dark mode</summary>

| Light | Dark |
|---|---|
| ![Tab row in light mode](docs/screenshots/browser-tab-row-light.webp) | ![Tab row in dark mode](docs/screenshots/browser-tab-row-dark.webp) |
| ![Tab list in light mode](docs/screenshots/browser-tab-list-light.webp) | ![Tab list in dark mode](docs/screenshots/browser-tab-list-dark.webp) |
| ![Vertical tabs in light mode](docs/screenshots/browser-vertical-tabs-light.webp) | ![Vertical tabs in dark mode](docs/screenshots/browser-vertical-tabs-dark.webp) |
| ![New tab in light mode](docs/screenshots/browser-new-tab-light.webp) | ![New tab in dark mode](docs/screenshots/browser-new-tab-dark.webp) |
| ![Address bar in light mode](docs/screenshots/browser-address-light.webp) | ![Address bar in dark mode](docs/screenshots/browser-address-dark.webp) |
| ![Settings in light mode](docs/screenshots/browser-settings-light.webp) | ![Settings in dark mode](docs/screenshots/browser-settings-dark.webp) |

</details>

## Features

### Leak Guard

While filling forms or signing up, websites might send your data (email, phone number, password, card details, etc.) to third party data brokers or other companies. Leak Guard prevents that from occuring till the form is submitted. It runs completely on device and stores no record of it.

<details>
<summary>Screenshots</summary>

![Leak Guard stops an email address from reaching another company](docs/screenshots/leak-guard-dark.webp)

</details>

### Site Ownership Change Detector

Meliodas can look up websites where you have an account and inform you when/if site's ownership changes. It will temporarily block previously given permissions till you confirm that it's trustable. 

<details>
<summary>Screenshots</summary>

![A warning that a site may have a new owner](docs/screenshots/site-ownership-change-detector-dark.webp)

</details>

### Photo Location Remover

Meliodas automatically strips JPEG location metadata when you upload it to a website. 

<details>
<summary>Screenshots</summary>

![A note that the location was removed from a photo](docs/screenshots/photo-location-remover-dark.webp)

</details>

### Protection Dashboard

A simple dashboard view of what ads, trackers, robots, etc. were blocked each day & the companies behind it. 

<details>
<summary>Screenshots</summary>

![A calendar of blocked trackers and the companies behind them](docs/screenshots/protection-dashboard-dark.webp)

</details>

### Recover Forms

If a website suddenly crashes or you quit it mistakenly while filling a form, Meliodas remembers what you filled and offers to refill those upon reopening the site. Everything is stored on device.

<details>
<summary>Screenshots</summary>

![An offer to put back typed text](docs/screenshots/recover-forms-dark.webp)

</details>

### Page Snapshot

Save a page with its data along with a screenshot of it in Meliodas. You can search the copies, compare them with the live page (if site happens to change) & look it up when the site goes down. Everything stays on device & encrypted. A mini internet archive in your browser if I'd say so myself.

<details>
<summary>Screenshots</summary>

![The list of saved pages](docs/screenshots/page-snapshot-list-dark.webp)

![The screenshot of a saved page](docs/screenshots/page-snapshot-copy-dark.webp)

![A saved page compared with the live page](docs/screenshots/page-snapshot-compare-dark.webp)

![An offer to open the saved copy of a page that is gone](docs/screenshots/page-snapshot-gone-dark.webp)

</details>

### Tab House

"Put away" a tab with a note & a reminder which then gets encrypted & closes for storage. It stores unfilled forms too so if Meliodas Sync is turned on, you can resume your work from any device that's synced. 

<details>
<summary>Screenshots</summary>

![Putting a tab away with a note and a reminder](docs/screenshots/tab-house-put-away-dark.webp)

![The tabs in Tab House](docs/screenshots/tab-house-list-dark.webp)

</details>

### Login Journal

A private, on device list of sites where you've signed into or signed up for with links to deletion guides powered by JustDeleteMe. It does not store passwords.

<details>
<summary>Screenshots</summary>

![The list of accounts](docs/screenshots/login-journal-dark.webp)

</details>

### External Connections

Link Immich, Paperless NGX & Seafile to access files present there when uploading something to a website. Ease of use type shi.

<details>
<summary>Screenshots</summary>

![Choosing a photo from Immich for an upload](docs/screenshots/external-connections-dark.webp)

</details>

### Auto Save Receipts

Meliodas detects receipts & invoices and prompts you to archive them in Paperless with metadata prefilled. Everything is editable and saving requires your permission.

<details>
<summary>Screenshots</summary>

![An offer to save a receipt to Paperless](docs/screenshots/auto-save-receipts-prompt-dark.webp)

![The receipt details filled in](docs/screenshots/auto-save-receipts-details-dark.webp)

</details>

### Meliodas Editor

A code editor inside the browser cause I find that handy. It opens files & folders, runs & previews code, works with Gitea and can keep code for a site that runs on every visit.

<details>
<summary>Screenshots</summary>

![The editor next to a web page, with a preview](docs/screenshots/meliodas-editor-dark.webp)

</details>

### Meliodas Sync

Encrypted sync that keeps Meliodas running in browser & devices in sync. It syncs open tabs, passwords, history, etc. through a self hosted server, iCloud/Syncthing folders, WebDAV, Google Drive or a GitHub private repository, whichever is to your liking. Sync also allows features like remote browser usage that allows Meliodas to run on your sync server and stream it to other devices for a unified workspace experience. It stops upon 10 minutes of inactivity to save resources.

<details>
<summary>Screenshots</summary>

![The places that can hold synced data](docs/screenshots/meliodas-sync-places-dark.webp)

![Three synced devices](docs/screenshots/meliodas-sync-devices-dark.webp)

</details>

## Nix (Linux x86_64)

Run the published AppImage with `nix run github:AalbatrossGuy/Meliodas`.
To install it on NixOS, add this input to your flake:

```nix
inputs.meliodas = {
  url = "github:AalbatrossGuy/Meliodas";
  inputs.nixpkgs.follows = "nixpkgs";
};
```

Add `inputs.meliodas.packages.x86_64-linux.default` to `environment.systemPackages`
in a module that has access to `inputs`. This uses the release pinned in
Meliodas's `flake.lock`. Maintainers can refresh it with `nix flake update release`.

To track stable releases independently of the repository's lock file, add
these inputs alongside the above definition in your own flake:

```nix
inputs.meliodas-release = {
  url = "file+https://github.com/AalbatrossGuy/Meliodas/releases/latest/download/SHA256SUMS.txt";
  flake = false;
};
inputs.meliodas.inputs.release.follows = "meliodas-release";
```

Now `nix flake update` refreshes the release manifest alongside your other
inputs. Rebuild to install the AppImage verified against its SHA-256 checksum.

## How To Build

You'll need about 40 GB of free disk space, Git and Python 3.12 or newer.

1. Get the code:

   ```sh
   git clone https://github.com/AalbatrossGuy/Meliodas.git ~/meliodas
   cd ~/meliodas
   ```

2. Create a [Google Safe Browsing API key](https://developers.google.com/safe-browsing/v4/get-started) and save it as `browser/keys/safebrowsing.key`. The build stops without this file.

   To build without a key, delete the `--with-google-safebrowsing-api-keyfile` line in `browser/mozconfigs/common.mozconfig`. Google's warnings about dangerous sites won't work then.

3. Your build checks my update server once a day and can replace itself with my build. To keep your own, add `"DisableAppUpdate": true` to the policies in `browser/distribution/policies.json`.

4. Follow the steps for your system.

<details>
<summary>macOS (Apple silicon)</summary>

1. Install Xcode from the App Store and [rustup](https://rustup.rs).
2. Run:

   ```sh
   rustup toolchain install 1.95.0 --profile minimal
   python3 browser/scripts/fetch_source.py
   python3 browser/scripts/apply_patches.py
   python3 browser/scripts/build.py --profile dev
   ```

3. Open `browser/dist/Meliodas-1.0.2-macos-dev.dmg` and drag Meliodas to Applications.

For a faster browser, use `--profile release` in the last command. That build takes much longer. Keep the Meliodas windows it opens visible, or put `MOZ_WINDOW_OCCLUSION=0` in front of the command.

</details>

<details>
<summary>Linux (x86_64)</summary>

The build runs in Docker and uses 10 CPU cores and 14 GB of memory [Had to set this resource limit cause it was nearly going to crash my server]. With fewer cores, lower `--cpus` and `--cpuset-cpus` in `browser/builders/linux/build.sh`.

1. Install [Docker](https://docs.docker.com/engine/install/).
2. Start the build and follow it:

   ```sh
   sh browser/builders/linux/build.sh release linux
   docker logs -f meliodas-linux-build
   ```

3. Unpack `browser/dist/meliodas-linux-x86_64-release.tar.xz` and run `meliodas/meliodas`.

To make deb, rpm, Arch, AppImage and Flatpak packages from it:

```sh
sudo chown -R "$USER" browser/dist browser/source/downloads
python3 browser/scripts/package_linux.py
```

Add `--formats deb` to make only one of them.

</details>

<details>
<summary>Windows (x64)</summary>

Windows builds are made on Linux, with the same Docker setup as above. The build downloads Microsoft's compiler and SDK, so you accept Microsoft's licence for them.

1. On the Linux machine, run:

   ```sh
   sh browser/builders/linux/build.sh release windows
   docker logs -f meliodas-windows-build
   ```

2. Copy one of these files from `browser/dist/` to your Windows PC:
   - `Meliodas-1.0.2-windows-release-setup.exe` installs Meliodas.
   - `Meliodas-1.0.2-windows-release-portable.zip` runs without installing.

3. If SmartScreen says "unknown publisher", choose More info, then Run anyway.

</details>

## Set up Meliodas Sync

Sync is off until you choose a place for your data. Your device encrypts everything before it leaves.

1. Open Settings, Accounts and sync, then Open Meliodas Sync.
2. Choose a place and connect it. The steps for each place are below.
3. On your first device, choose Create recovery key and keep the key somewhere safe. Meliodas shows it once.
4. On every other device, choose the same place and enter that key.

The sync server passes changes on within seconds. The other places get checked every few minutes.

<details>
<summary>Your own server</summary>

You need a Linux server with Docker, a [Keycloak](https://www.keycloak.org) server and a domain with HTTPS. Replace the `example.com` addresses with yours.

In Keycloak:

1. Create an OpenID Connect client called `meliodas-sync` with client authentication off and standard flow on.
2. Add these valid redirect URIs:
   - `http://127.0.0.1/meliodas-sync/callback`
   - `https://sync.example.com/app/`
3. Add `https://sync.example.com` to the web origins.
4. Under the client's Roles, create `meliodas-sync`. Assign it to every user who may sync, under Users, Role mapping.

On the server:

1. Get the code and create the settings file:

   ```sh
   git clone https://github.com/AalbatrossGuy/Meliodas.git ~/meliodas
   cd ~/meliodas/deploy
   cp .env.example .env && chmod 600 .env
   openssl rand -hex 32
   ```

2. In `.env`, set `KEYCLOAK_ISSUER_URL` to your realm, such as `https://auth.example.com/realms/home`. Set `SYNC_DATABASE_PASSWORD` to the text the last command printed.
3. Start the server:

   ```sh
   docker compose up -d --build sync-database sync-server
   ```

4. Send `https://sync.example.com` to `127.0.0.1:27421`. In nginx:

   ```nginx
   location / {
       proxy_pass http://127.0.0.1:27421;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_buffering off;
       client_max_body_size 16m;
   }
   ```

5. Open `https://sync.example.com/healthz`. It should say `ok`.

In Meliodas, on every device:

1. Open `about:config` and set:

   | Name | Value |
   |---|---|
   | `meliodas.sync.serverURL` | `https://sync.example.com` |
   | `meliodas.sync.issuerURL` | the same address as `KEYCLOAK_ISSUER_URL` |
   | `meliodas.sync.clientId` | `meliodas-sync` |

2. On the Meliodas Sync page, choose Self-Hosted Server and sign in.

Your tabs, bookmarks and history are also at `https://sync.example.com/app/`. Only enter your recovery key there if you trust the server.

Each account can store 2 GiB. To change that, set `SYNC_ACCOUNT_BYTES` in `.env` to a number of bytes.

</details>

<details>
<summary>iCloud Drive</summary>

1. Turn on iCloud Drive on every device.
2. On the Meliodas Sync page, choose A folder on this computer, then Choose folder.
3. Pick a folder in iCloud Drive. Meliodas creates `meliodas-sync` inside it.
4. On your other devices, wait until that folder has arrived, then pick the same one.

</details>

<details>
<summary>Syncthing</summary>

1. Share one folder between your devices in [Syncthing](https://syncthing.net).
2. On the Meliodas Sync page, choose A folder on this computer, then Choose folder.
3. Pick the shared folder. Meliodas creates `meliodas-sync` inside it.
4. On your other devices, wait until Syncthing is up to date, then pick the same folder.

Sync pauses while Syncthing is paused.

</details>

<details>
<summary>WebDAV (Nextcloud, Koofr and others)</summary>

1. Create an app password in your storage account. In Nextcloud it is under Settings, Security.
2. On the Meliodas Sync page, choose WebDAV.
3. Enter the address, your user name and the app password. A Nextcloud address looks like `https://cloud.example.com/remote.php/dav/files/you`.
4. Choose Connect.

The address must start with `https://`.

</details>

<details>
<summary>Google Drive</summary>

1. On the Meliodas Sync page, choose Google Drive, then Sign in with Google.
2. Allow access. Meliodas can only open its own hidden folder in your Drive.

If you built Meliodas yourself, Google Drive is missing from the list until you add your own Google registration:

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and turn on the Google Drive API.
2. Set up the consent screen with the scope `https://www.googleapis.com/auth/drive.appdata` and publish it. In testing mode Google signs you out after 7 days.
3. Create an OAuth client of the type Desktop app.
4. In `about:config`, add `meliodas.google.clientId` and `meliodas.google.clientSecret` as strings with the values from Google.

</details>

<details>
<summary>GitHub</summary>

1. Create a private repository just for sync.
2. Create a [fine-grained token](https://github.com/settings/personal-access-tokens/new) that can only reach that repository, with Contents set to Read and write.
3. On the Meliodas Sync page, choose GitHub.
4. Enter the repository as `you/private-repository` and the token, then choose Connect.

When the token expires, create a new one and choose Renew access on the same page. The repository grows over time because Git keeps deleted files.

</details>

<details>
<summary>Remote browser on your server</summary>

This runs Meliodas on your server and streams it to any browser. It starts when you connect and stops 10 minutes after you leave. Set up your own server first, with the code in `~/meliodas`.

1. In Keycloak, create a second client called `meliodas-remote` with client authentication on and the redirect URI `https://browser.example.com/oauth2/callback`. The [oauth2-proxy guide](https://oauth2-proxy.github.io/oauth2-proxy/configuration/providers/keycloak_oidc) shows the other settings it needs.
2. Build Meliodas for the server. This needs the key file from [Build it yourself](#build-it-yourself). Wait until the log says it is done:

   ```sh
   cd ~/meliodas
   sh browser/builders/linux/build.sh dev linux
   docker logs -f meliodas-linux-build
   ```

3. Print a cookie secret:

   ```sh
   openssl rand -base64 32 | tr -- "+/" "-_" | tr -d "="
   ```

4. In `deploy/.env`, set `REMOTE_HOSTNAME` to `browser.example.com`, `SELKIES_CLIENT_SECRET` to the client secret from Keycloak and `SELKIES_COOKIE_SECRET` to the text from step 3.
5. Create `deploy/allowed-emails.txt` with one email address per line. Only these people can sign in, and Keycloak must have verified their addresses.
6. Build the images and start the sign-in page:

   ```sh
   cd ~/meliodas/deploy
   docker compose --profile browser build
   docker compose up -d selkies-auth
   ```

7. Let the server start the browser when someone connects:

   ```sh
   mkdir -p ~/.config/systemd/user
   cp systemd/* ~/.config/systemd/user/
   systemctl --user daemon-reload
   systemctl --user enable --now meliodas-browser.socket
   sudo loginctl enable-linger "$USER"
   ```

8. Send `https://browser.example.com` to `127.0.0.1:27420`, with WebSockets on as in the nginx example above.

</details>
