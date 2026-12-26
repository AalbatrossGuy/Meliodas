transparency-answer =
    { $state ->
        [old] Security fixes last checked on { $checked }
        [unchecked] Security fixes not checked yet
        [checking] Checking for security fixes…
        [waiting]
            { $count ->
                [one] { $count } security fix is on the way
               *[other] { $count } security fixes are on the way
            }
        [ready]
            { $count ->
                [one] { $count } security fix is ready
               *[other] { $count } security fixes are ready
            }
        [refused] An update was blocked
        [stale] Can’t check for security fixes right now
        [unknown] Can’t check for security fixes right now
       *[newest] You have the latest security fixes
    }
transparency-answer-unchecked = Check now asks Mozilla for its list of fixes.
transparency-answer-checking = Asking Mozilla for its list of fixes.
transparency-answer-newest = Firefox { $newest } is the newest version.
transparency-answer-newer = Firefox { $newest } is newer, but lists no security fixes.
transparency-answer-waiting =
    { $count ->
        [one] Firefox fixed it on { $since }. This copy doesn’t have it yet.
       *[other] The first came out in Firefox on { $since }. This copy doesn’t have them yet.
    }
transparency-answer-ready =
    { $count ->
        [one] Restart to get it with Meliodas { $version }.
       *[other] Restart to get them with Meliodas { $version }.
    }
transparency-answer-refused = Its signature was wrong. You still have the version you had before.
transparency-answer-unknown = Mozilla’s list couldn’t be read. Try again when you’re online.
transparency-answer-stale =
    { $count ->
        [0]
            { $hasNewer ->
                [yes] On { $checked } you had them all. Firefox { $newest } was newer, but listed none.
               *[no] On { $checked } you had them all.
            }
        [one] On { $checked } one was missing.
       *[other] On { $checked } { $count } were missing.
    }
transparency-answer-old =
    { $count ->
        [0]
            { $hasNewer ->
                [yes] You had them all then. Firefox { $newest } was newer, but listed none.
               *[no] You had them all then.
            }
        [one] One was missing then.
       *[other] { $count } were missing then.
    }

transparency-check =
    .label = Check now
transparency-see-update =
    .label = See updates
transparency-checking = Checking…
transparency-checked = Checked { $date }

transparency-reports = Usage reports
transparency-reports-value =
    { $result ->
        [never] Never sent
       *[possible] Needs a look
    }
transparency-reports-usage = Usage and health reports
transparency-reports-crashes = Crash reports
transparency-reports-studies = Mozilla’s studies and experiments
transparency-reports-sponsors = Sponsored tiles and ads
transparency-reports-servers = Report or ad servers in the Connection log
transparency-reports-result =
    { $result ->
        [never] Never sent
        [blocked] Blocked
        [off] Off and locked
       *[possible] Not blocked in this copy
    }
transparency-reports-servers-result =
    { $result ->
        [none] None since { $since }
        [found]
            { $count ->
                [one] { $count } found
               *[other] { $count } found
            }
        [incomplete] The log is incomplete
       *[empty] Nothing recorded yet
    }
transparency-reports-memory = Firefox’s code keeps some counters in memory while it runs. They never leave this device.

transparency-updates = Updates
transparency-updates-value =
    { $way ->
        [package] Checked
       *[itself] Signed
    }
transparency-updates-text =
    { $way ->
        [package] Each release has a signed notice that names the right file. Meliodas compares your download with it and warns you if they differ.
       *[itself] Each update carries a signature that only the maker’s key can create. Meliodas checks it before installing and refuses the update if it’s wrong.
    }
transparency-key =
    { $way ->
        [package] Public key that signs the notices
       *[itself] SHA-256 fingerprint of the update certificate
    }
transparency-key-copy =
    .label = Copy
transparency-key-copied =
    .label = Copied

transparency-check-app =
    .label = Check this app

transparency-engine = Firefox version
transparency-firefox = Firefox { $version }
transparency-released = Released by Mozilla
transparency-since = In Meliodas since
transparency-since-release = { $date }, version { $version }
transparency-not-here = Not in this copy
transparency-fixed = What it fixed
transparency-fixes =
    { $count ->
        [0] No security fixes listed
        [one]
            { $level ->
                [critical] { $count } security fix, rated critical
                [high] { $count } security fix, rated high
                [moderate] { $count } security fix, rated moderate
                [low] { $count } security fix, rated low
               *[none] { $count } security fix
            }
       *[other]
            { $level ->
                [critical] { $count } security fixes, highest rated critical
                [high] { $count } security fixes, highest rated high
                [moderate] { $count } security fixes, highest rated moderate
                [low] { $count } security fixes, highest rated low
               *[none] { $count } security fixes
            }
    }

transparency-compare = Compared with Firefox
transparency-compare-value = 12 differences
transparency-compare-choices =
    .aria-label = Kind of difference
transparency-compare-same = The same in both: browser engine, dangerous site warnings and extensions. The table shows how each browser is set up at first. Your own settings may differ.
transparency-group-off = Off or removed
transparency-group-changed = Changed
transparency-group-added = Added
transparency-column-feature = Feature
transparency-column-firefox = Firefox
transparency-column-meliodas = Meliodas

transparency-compare-usage = Usage reports
transparency-compare-usage-firefox = On, unless you turn them off
transparency-compare-usage-meliodas = Can’t be sent
transparency-compare-crashes = Crash reports
transparency-compare-crashes-firefox = Can be sent
transparency-compare-crashes-meliodas = Can’t be sent
transparency-compare-sponsors = Sponsored tiles
transparency-compare-sponsors-firefox = Shown in some countries
transparency-compare-sponsors-meliodas = Off
transparency-compare-ai = AI features
transparency-compare-ai-firefox = Available
transparency-compare-ai-meliodas = Off
transparency-compare-tracking = Tracking protection
transparency-compare-tracking-firefox = Standard
transparency-compare-tracking-meliodas = Strict
transparency-compare-privacy-signal = “Do not sell my data” signal
transparency-compare-privacy-signal-firefox = Private windows only
transparency-compare-privacy-signal-meliodas = All windows
transparency-compare-pdf-scripts = Scripts in PDF files
transparency-compare-pdf-scripts-firefox = Allowed
transparency-compare-pdf-scripts-meliodas = Blocked
transparency-compare-sync = Sync
transparency-compare-sync-firefox = Mozilla account
transparency-compare-sync-meliodas = Meliodas Sync
transparency-compare-blocker = Ad and tracker blocker
transparency-compare-blocker-firefox = Not built in
transparency-compare-blocker-meliodas = MelGuard (uBlock Origin)
transparency-compare-passwords = Password manager
transparency-compare-passwords-firefox = Firefox’s own
transparency-compare-passwords-meliodas = MelPass (Bitwarden)
transparency-compare-forms = Form protection
transparency-compare-forms-firefox = Not built in
transparency-compare-forms-meliodas = Leak Guard
transparency-compare-connections = Connection log
transparency-compare-connections-firefox = Not built in
transparency-compare-connections-meliodas = Built in

transparency-log-group =
    .label = Log
transparency-this-device = This device
transparency-log-release =
    { $kind ->
        [built] Meliodas { $version } built
       *[published] Meliodas { $version } published
    }
transparency-log-release-details =
    { $build ->
        [0] With Firefox { $engine }
        [1] First build, with Firefox { $engine } from { $date }
        [2] Second build, with Firefox { $engine } from { $date }
        [3] Third build, with Firefox { $engine } from { $date }
       *[other] With Firefox { $engine } from { $date }
    }
transparency-log-device =
    { $kind ->
        [start] This log started with version { $version }
        [update] Updated to { $version }
        [refused] Update to { $version } blocked
       *[change] Changed to { $version }
    }
transparency-log-device-details =
    { $kind ->
        [start] Anything before this wasn’t recorded.
        [refused] Its signature was wrong, so it wasn’t installed.
        [update]
            { $signed ->
                [yes] Meliodas checked the signature and installed it.
               *[no] This version was installed without Meliodas’s own updater.
            }
       *[change] Someone replaced Meliodas with an older version.
    }
transparency-build-number = Build number
transparency-time = Time
transparency-log-all =
    .label = Show all { $count } entries

transparency-link-source = Source code
transparency-link-connections = Connection log
transparency-link-privacy = Privacy policy
transparency-link-key = Same key in the source code
transparency-link-notice = Mozilla’s notice { $notice }
transparency-link-notes = Mozilla’s release notes
