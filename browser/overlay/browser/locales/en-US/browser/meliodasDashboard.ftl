dashboard-page-title = Protection dashboard

dashboard-blocked-on-page = { $count ->
    [1] request blocked by { $tool } on this page
   *[other] requests blocked by { $tool } on this page
}
dashboard-the-page = The page you came from
dashboard-site = { $site }
dashboard-site-domains = { $site }, { $blocked } of { $all } domains blocked

dashboard-connection-secure = Secure
dashboard-connection-secure-detail = HTTPS on this page
dashboard-connection-partly = Partly secure
dashboard-connection-partly-detail = Some parts of this page are not encrypted
dashboard-connection-insecure = Not secure
dashboard-connection-insecure-detail = No HTTPS on this page
dashboard-connection-untrusted = Not secure
dashboard-connection-untrusted-detail = This page’s identity is not verified

dashboard-dns-secure = Secure DNS
dashboard-dns-first = { $provider }, or your network if it fails
dashboard-dns-only = { $provider } only
dashboard-dns-off = Secure DNS is off
dashboard-dns-off-detail = Your network looks up addresses

dashboard-sync-done = Synced
dashboard-sync-done-detail = { $minutes ->
    [0] Less than a minute ago
    [1] 1 minute ago
   *[other] { $minutes } minutes ago
}
dashboard-sync-waiting = Sync is waiting
dashboard-sync-waiting-detail = Not synced since Meliodas started
dashboard-sync-syncing = Syncing
dashboard-sync-syncing-detail = This can take a moment
dashboard-sync-off = Sync is off
dashboard-sync-off-detail = Everything stays on this device
dashboard-sync-signed-out = Signed out of sync
dashboard-sync-signed-out-detail = Nothing is being synced
dashboard-sync-needs-key = Sync needs your key
dashboard-sync-needs-key-detail = Nothing syncs until you add it
dashboard-sync-error = Sync failed
dashboard-sync-error-detail = The last try did not finish
dashboard-sync-problems = Synced with problems
dashboard-sync-problems-detail = Some items did not sync

dashboard-headline = { $count ->
    [1] 1 tracker stopped since { $since }
   *[other] { $count } trackers stopped since { $since }
}
dashboard-nothing-yet = Nothing stopped yet
dashboard-counting-starts = Counting starts as you browse

dashboard-range-single = { $from }
dashboard-range-under = Under { $to }
dashboard-range-between = { $from } to { $to }
dashboard-range-over = { $from } or more

dashboard-calendar =
    .aria-label = Trackers stopped each day, last 13 weeks
dashboard-day-label = { $count ->
    [1] { $day }, 1 tracker stopped
   *[other] { $day }, { $count } trackers stopped
}
dashboard-show-table = Show as table
dashboard-table-day = Day
dashboard-table-count = Trackers stopped

dashboard-day-total = { $count ->
    [1] 1 tracker stopped
   *[other] { $count } trackers stopped
}
dashboard-type-trackers = Trackers
dashboard-type-cookies = Tracking cookies
dashboard-type-fingerprinters = Fingerprinters
dashboard-type-other = Other trackers

dashboard-companies = Companies that day
dashboard-requests-blocked = Requests blocked
dashboard-no-companies = No company data for this day
dashboard-other-companies = Other companies

dashboard-hawk-total = Requests blocked by { $tool }
dashboard-all-time = All time, including private windows

dashboard-footer = Everything here stays on this device. Private windows are never counted, except in { $tool }’s all-time total.
