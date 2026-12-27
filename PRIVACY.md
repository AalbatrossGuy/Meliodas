# Meliodas privacy policy

Version 1.2
In effect from 27 December 2026

Meliodas is a free web browser made by AG. This policy explains what stays on your device, what leaves it and what AG can see. It covers the browser and the servers AG runs for it. Websites you visit have their own policies.

## The short version

- Meliodas has no telemetry, no ads and needs no account. It does not build a profile of you.
- Your history, bookmarks and settings stay on your device unless you turn on sync.
- Passwords are kept by MelPass, which is Bitwarden. Its encrypted vault is stored by Bitwarden or on your own Bitwarden server. The browser's own password manager keeps them on your device only.
- The default search engine runs on AG's server. Your searches go there unless you choose another engine.
- The browser asks AG's server once a day whether an update exists.
- Some safety features ask other companies for lists or answers. Each one is named below with a way to turn it off where there is one.
- AG does not sell or rent personal data.

The connection log in the main menu under More shows the servers the browser contacted on its own in the last 30 days. It says so when a day is incomplete. On Windows the system downloads updates and those downloads are not in the log.

## Who is responsible

AG is responsible for the data that reaches AG's servers. You can reach AG through [Gitea](https://git.vargoseus.com/aalbatrossguy/Meliodas) or the contact links on [socials.vargoseus.com](https://socials.vargoseus.com). Please don't put private details in a public message.

## What stays on your device

Meliodas saves the following in your profile folder:

- history, bookmarks, downloads, cookies and site permissions
- settings, site fixes and the search sites you raised or blocked
- the sites on your new tab page and their icons
- the connection log with server names, counts and sizes for 30 days (private windows are left out)
- your Login Journal, saved pages, parked tabs, editor drafts and keys for services you connected

The Login Journal, saved pages, parked tab details, drafts and service keys are encrypted on the device. Someone who can open your profile folder may still unlock them if you have not set a primary password. You can set one in Settings, Passwords.

What you type into forms is checked on your device by Leak Guard and never sent to AG.

## What AG's servers receive

Every internet connection reveals your IP address to the server that answers it. AG's servers sit behind Cloudflare, which carries the traffic. Cloudflare opens the encryption on the way, so it could read what you send to these servers, such as search words. Synced data has its own encryption that Cloudflare cannot open.

### Search

The default search engine is VargoXNG at search.vargoseus.com. It receives your search words. While you type in a normal window it also receives what you have typed so far so it can suggest searches. Private windows don't send suggestions. When you first start the browser it downloads the engine's icon from this server.

VargoXNG passes your words to other search engines and collects their answers. Those engines see the server and not your device. Suggestions come from Kagi. When an engine reports an error the server's log can contain the search words.

The list also offers DuckDuckGo, Google, Bing, Brave Search, Startpage, Ecosia, Qwant and Wikipedia. Meliodas contacts one of them only when you search with it. That company then receives your search words and your IP address, and in a normal window most of them also receive what you type for suggestions. Meliodas adds no partner codes to these searches. Their icons come with the browser.

Choose another engine or turn off suggestions in Settings, Search.

### Updates

About once a day the browser downloads a small file from melsync.vargoseus.com. The request shows which system you use. It carries no name and no device number. When there is a new version the browser downloads it from the same server.

### Sync

Sync is off until you choose where your synced data should live. If you choose AG's server it stores:

- your account number and the name and email address of your sign-in account
- a scrambled form of your password and records of your sign-ins
- encrypted copies of the kinds of data you chose to sync
- a number for each device and when it was last seen
- for each record its number, kind, rounded size and time, which device changed it and whether it was deleted

The contents and your device names are encrypted on your device with a key the browser never sends. AG can see that you synced and roughly how much. AG cannot read what you synced and cannot recover it if you lose your recovery key.

The server also offers a web page that shows your synced data. That page comes from the server, so typing your recovery key there means trusting AG. The browser never needs that page.

### Sync without AG's server

You can keep synced data in a folder on your computer or with a storage provider instead. AG then receives none of it. With Google Drive, Google shows AG how often the Meliodas registration is used in total, without names. The provider sees encrypted files, their sizes and times, a random number for each device and your account with them. A folder in iCloud Drive or Syncthing is copied by those apps under their own policies.

## What other companies receive

| Who | What they receive | Why | Your choice |
|---|---|---|---|
| Cloudflare | names of the websites you look up | private address lookup | Settings, Privacy and safety |
| Google Safe Browsing | parts of scrambled web addresses when a page looks risky | warnings about dangerous sites | Settings, Privacy and safety |
| Mozilla | requests for security lists, add-on updates, push messages and video parts | protection and add-ons | some can be turned off in Settings |
| Mozilla | requests for its public list of Firefox versions and security fixes | the Transparency page | only when you open that page in Settings or press Check now there |
| Google and Cisco | requests for video parts | playing some video formats | no setting yet |
| Filter list hosts such as GitHub and jsDelivr | requests for block lists | MelGuard, which is uBlock Origin | MelGuard's settings |
| Bitwarden | requests for settings before you sign in and your encrypted vault afterwards | MelPass, which is Bitwarden | use your own server or choose the browser's own password manager |
| Domain registries | the name of a site you have an account with | to notice when a site has a new owner | Settings, Privacy and safety |
| Homebrew, GitHub, Ubuntu, Debian and Mozilla | the name of a program you downloaded | to check that the file is genuine | Settings, Files and forms |
| The sites you add to your new tab page | a few requests without cookies, which show your IP address | to get the site's icon | remove the site from the page |
| Internet Archive | the address of a page | only when you ask for an old copy | don't press the button |

Safe Browsing warnings come from Google and can be wrong or incomplete.

## Services you connect yourself

Meliodas can work with Gitea, Paperless, Immich, Seafile and your own Bitwarden server. It contacts them only after you enter an address and a key. They receive the files and requests you send them. Their owners decide what happens next.

If AG gave you access to the remote browser, that browser runs on AG's server. Everything you do in it passes through that server.

## Why AG uses this data

AG uses it to answer your searches, deliver updates, run sync for people who asked for it and keep the servers working and safe. Where the law asks for a legal basis these are providing a service you requested and the legitimate interest of keeping it secure. There is no automated decision-making.

## How long it is kept

- Web server logs are deleted after 14 days.
- Logs of the search, sync and sign-in services have no fixed end date. They are removed when the service is replaced.
- Synced data stays until you delete it or ask AG to delete your account.
- Data on your device stays until you clear it or remove your profile.

## Where it is processed

AG's servers are in India. The companies listed above work in other countries and follow their own policies.

## Your rights

Depending on where you live you can ask for a copy of your data, a correction, deletion or a stop to its use. You can withdraw consent to sync at any time by signing out or disconnecting. Ask AG through the contacts above. AG may need to check that the account is yours.

AG cannot link searches or update checks to a person without more information from you, such as your IP address and the time.

You can also complain to your data protection authority. In India that is the Data Protection Board.

## Security

Connections to AG's servers are encrypted. Updates that install themselves are signed and refused when the signature is wrong. For Linux packages the browser checks the download and warns you when it is not the right file. No system is perfectly safe, so keep your device updated and protect it with a password. If a breach affects your data AG will tell the people concerned and the authorities where the law requires it.

## Children

Meliodas is not aimed at children. AG does not knowingly collect their data through sync. A parent who believes this happened can ask AG to delete it.

## Tracking signals

Meliodas sends the Global Privacy Control signal to websites. AG's servers do not track visitors across websites.

## Changes

The history of this file on Gitea shows every change. If a change affects what leaves your device the release notes will say so before it takes effect.
