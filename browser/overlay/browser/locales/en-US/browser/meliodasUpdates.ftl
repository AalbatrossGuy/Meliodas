updates-group =
    .label = Updates
    .description = Meliodas looks for a new version once a day and tells you when there is one.

update-status-idle = Version { $version }
update-status-idle-details =
    { $wasChecked ->
        [yes] Last checked { DATETIME($checked, dateStyle: "medium", timeStyle: "short") }
       *[no] Not checked on this device yet
    }
update-status-checking = Checking for updates…
update-status-checking-details = Version { $version }
update-status-latest = Latest Version Installed
update-status-latest-details = Version { $version } · Last checked { DATETIME($checked, dateStyle: "medium", timeStyle: "short") }
update-status-available = Version { $newVersion } is available
update-status-available-details = You have version { $version }
update-status-downloading = Downloading the update…
update-status-downloading-details = { $transfer }
update-status-installing = Installing the update…
update-status-installing-details = You can keep browsing
update-status-ready =
    { $hasName ->
        [yes] Meliodas { $newVersion } is ready
       *[no] The update is ready
    }
update-status-ready-details = When’s a good time to restart?
update-status-restarting = Restarting…
update-status-restarting-details = Version { $version }
update-status-failed = Couldn’t check for updates
update-status-failed-details = Check your connection, then try again
update-status-download-failed = The update didn’t download
update-status-download-failed-details = Check your connection, then try again
update-status-off = Updates are turned off
update-status-off-details = The person who manages this device turned them off
update-status-elsewhere = Another copy of Meliodas is updating
update-status-elsewhere-details = Come back when it has finished
update-status-old-system = This system is too old for the next version
update-status-old-system-details = You can keep using version { $version }
update-status-broken = Meliodas can’t update itself right now
update-status-broken-details = Restart Meliodas, then try again

update-status-check =
    .label = Check for updates
update-status-install =
    .label = Update
update-status-download =
    .label = Download
update-status-restart =
    .label = Restart now

update-ready = Meliodas { $version } is ready
update-ready-details = When’s a good time to restart?
update-security = A security fix is ready
update-security-details = It’s best not to leave this one too long.
update-available = Meliodas { $version } is out
update-available-details = Download it, then open the file to install it.
update-downloading = Getting Meliodas { $version }
update-downloading-details = Carry on browsing. This won’t take long.
update-downloaded = Meliodas { $version } is in your Downloads
update-downloaded-details = Open the file and your system does the rest.
update-planned-away = Updating while you’re away
update-planned-away-details = Meliodas waits until you’ve been gone for five minutes and nothing is unsaved.
update-planned-quit = Updating when you quit
update-planned-quit-details = You’ll have { $version } the next time you open Meliodas.
update-planned-download = Waiting for your download
update-planned-download-details = Meliodas restarts when it’s done.

update-time-now = Now
update-time-now-details = Meliodas closes and comes back with your tabs
update-time-away = While I’m away
update-time-away-details = Once you’ve been gone for five minutes and nothing is unsaved
update-time-quit = When I quit
update-time-quit-details = It’ll be there the next time you open Meliodas

update-chip-ready = Update
update-chip-security = Security fix
update-chip-available = Update
update-chip-downloading = Downloading
update-chip-downloaded = Ready to install
update-chip-planned-away = Planned
update-chip-planned-quit = Planned
update-chip-planned-download = Planned
update-chip-title-ready =
    .title = Meliodas { $version } is ready
    .aria-label = Meliodas { $version } is ready
update-chip-title-security =
    .title = A security fix is ready
    .aria-label = A security fix is ready
update-chip-title-available =
    .title = Meliodas { $version } is out
    .aria-label = Meliodas { $version } is out
update-chip-title-downloading =
    .title = Getting Meliodas { $version }
    .aria-label = Getting Meliodas { $version }
update-chip-title-downloaded =
    .title = Meliodas { $version } is in your Downloads
    .aria-label = Meliodas { $version } is in your Downloads
update-chip-title-planned-away =
    .title = Updating while you’re away
    .aria-label = Updating while you’re away
update-chip-title-planned-quit =
    .title = Updating when you quit
    .aria-label = Updating when you quit
update-chip-title-planned-download =
    .title = Waiting for your download
    .aria-label = Waiting for your download

update-not-now =
    .title = Not now
    .aria-label = Not now
update-button-restart =
    .label = Restart now
update-button-change =
    .label = Change
update-button-download =
    .label = Download
update-button-file =
    .label = Show file
update-other-times =
    .title = Other times
    .aria-label = Other times

update-security-ready = A security fix is ready
    .detail = It’s best not to leave this one too long.
update-word-restart = Restart now
update-word-other-times = Other times
update-word-download = Download
update-done = You’re on Meliodas { $version }

update-question-title = Before you restart
update-question-text = Keep what you typed?
update-question-short-text = You have text you haven’t sent
update-question-download =
    { $count ->
        [one] A download is still running
       *[other] { $count } downloads are still running
    }
update-question-private =
    { $count ->
        [one] You have a private window open
       *[other] You have { $count } private windows open
    }
update-loss-text = Text you haven’t sent
update-loss-text-details =
    { $count ->
        [one] Meliodas can hold on to what you wrote on “{ $title }” and offer it back. It never keeps passwords, card numbers, or email and postal addresses.
       *[other] Meliodas can hold on to what you wrote in { $count } tabs and offer it back. It never keeps passwords, card numbers, or email and postal addresses.
    }
update-loss-short-text = Text you haven’t sent
update-loss-short-text-details =
    { $count ->
        [one] What you wrote on “{ $title }” is too short for Meliodas to keep. Copy it if you need it.
       *[other] What you wrote in { $count } tabs is too short for Meliodas to keep. Copy it if you need it.
    }
update-loss-download =
    { $count ->
        [one]
            { $measured ->
                [yes] { $name }, { $percent }% done
               *[no] { $name }
            }
       *[other] { $count } downloads
    }
update-loss-download-details =
    { $count ->
        [one] It stops if you restart now.
       *[other] They stop if you restart now.
    }
update-loss-private =
    { $count ->
        [one] { $count } private window
       *[other] { $count } private windows
    }
update-loss-private-details =
    { $count ->
        [one] It closes for good, and its tabs won’t come back.
       *[other] They close for good, and their tabs won’t come back.
    }
update-choice-keep =
    .label = Keep it and restart
update-choice-discard =
    .label = Restart without keeping it
update-choice-wait =
    .label = Restart after the download
update-choice-restart =
    .label = Restart anyway
update-choice-cancel =
    .label = Not now
