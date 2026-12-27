audit-page-title = What Meliodas does on its own
audit-menu-item =
    .label = Connection log
    .aria-label = Connection log
audit-menu-item-attention =
    .label = Connection log
    .aria-label = Connection log, something needs a look

audit-summary =
    { $count ->
        [one] { $count } host contacted in the last 30 days.
       *[other] { $count } hosts contacted in the last 30 days.
    }
audit-attention =
    { $count ->
        [0] All of them are expected.
        [one] { $count } needs a look.
       *[other] { $count } need a look.
    }
audit-log-failed = Some connections couldn’t be recorded, so this list is incomplete.
audit-device-only = This log stays on this device.
audit-heading = What Meliodas does on its own
audit-about = Meliodas and its built-in tools sometimes go online by themselves, for example to check for updates or download new filter lists. This page shows which hosts they contacted, how often and how much they sent. Anything Meliodas doesn’t recognise is marked so you can check it.
audit-clear = Clear log
audit-empty = Nothing recorded yet.
audit-owner-browser = Meliodas
audit-certificate-check = Site certificate checks
audit-open-site = A site you had open
audit-saved-file = Files you downloaded
audit-site-icon = Icons for your favourites
audit-requests =
    { $count ->
        [one] { $count } request
       *[other] { $count } requests
    }
audit-sent = { $size } sent
audit-received = { $size } received
audit-expected = This is expected
audit-purpose =
    { $purpose ->
        [settings] Browser settings and security lists
        [addons] Add-on updates
        [safe-browsing] Dangerous site lists
        [tracker-lists] Tracker lists
        [video-codecs] Video playback parts
        [push] Notifications from sites
        [network-check] Checking the internet connection
        [region] Finding your region
        [filter-lists] Filter lists
        [vault] Password vault
        [sync] Your sync and update server
        [sync-storage] Where your synced data lives
        [sync-sign-in] Signing in to sync
        [secure-dns] Secure DNS
        [search] Your search engine
        [paperless] Your Paperless
        [home-shelf] Your home services
        [gitea] Your Gitea
        [download-checks] Checking your downloads
        [registration-dates] Checking if a site changed hands
        [firefox-releases] Mozilla’s list of versions and security fixes
        [expected] Expected
        [unwanted] Usage reports or ads. This should be off.
       *[unknown] Not on the expected list
    }

audit-secure-dns = Site address lookups go to { $host }. They can’t be counted here.

audit-open-heading = Open right now
audit-open-summary =
    { $unexplained ->
        [0] { $total } open connections, all accounted for.
       *[other] { $total } open connections. The log can’t explain { $unexplained }. A page may have opened them early to load faster.
    }

audit-app-heading = Is this the real Meliodas?
audit-app-checking = Checking this app…
audit-app-result =
    { $result ->
        [match] App matches its release.
        [mismatch] App doesn’t match its release.
        [changed] App has been changed.
        [unpublished] Not a published build.
        [unsupported] App check needs a Mac.
       *[failed] App check didn’t finish.
    }
audit-app-details =
    { $result ->
        [match] The fingerprint of this app is the same as the signed one for this build.
        [mismatch] The fingerprint of this app is different from the signed one for this build. Download Meliodas again.
        [changed] Files inside the app are damaged or were changed after it was built. Download Meliodas again.
        [unpublished] There is no signed fingerprint for this build, so it can’t be compared. That is normal for development builds.
        [unsupported] This check only works on a Mac for now.
       *[failed] The signed fingerprint couldn’t be read or its signature is wrong. Try again later.
    }
audit-app-outside = A changed app could lie about itself. To check from outside, run this in Terminal and compare the result with the one from your release.
audit-copy-command = Copy command

audit-server-heading = What your sync server can see
audit-server-text = Downloads what the server holds for you and counts it.
audit-check-server = Look now
audit-server-loading = Reading the server…
audit-server-signed-out = Sign in to sync first.
audit-server-failed = Couldn’t read the server. Try again later.
audit-server-readable = Your server can read this
audit-server-also-readable = It can also read your account ID, the ID and rounded size of each record, which device sent it, whether it was deleted, and when it changed. Device names are encrypted.
audit-server-encrypted = Your server can’t read this
audit-records =
    { $count ->
        [one] { $count } record
       *[other] { $count } records
    }
audit-collection =
    { $collection ->
        [bookmarks] Bookmarks
        [history] History
        [tabs] Open tabs
        [prefs] Settings, site fixes, Login Journal, search and site trust choices
        [pages] Saved pages, not counting their pictures
        [parked-tabs] Tab House, not counting the contents of the tabs
        [editor-drafts] Editor drafts
        [editor-library] Editor snippets and code kept for sites
        [meta] Sync markers
       *[other] { $collection }
    }

audit-footer = The log shows what the browser’s own network code sent. Separate programs, such as the crash reporter, and direct video-call connections don’t appear. Private windows are never recorded.

audit-update-mismatch = Don’t open the update you downloaded
    .detail = It doesn’t match the signed notice for this version.
audit-update-delete = Delete file
audit-update-keep = Keep file
