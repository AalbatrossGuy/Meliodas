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
update-status-ready = The update is ready
update-status-ready-details = Restart Meliodas to finish. Your tabs open again.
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
