hawk-state-on = { $tool } is on
hawk-state-off = { $tool } is off
hawk-state-unsupported = { $tool } doesn’t run on this page
hawk-blocked-here = Blocked on this page
hawk-blocked-all-time = All time, including private windows
hawk-domains-blocked = { $blocked } of { $total } domains blocked
hawk-domains-all-allowed =
    { $total ->
        [one] The only domain is allowed
       *[other] All { $total } domains allowed
    }
hawk-domains-none = No requests yet
hawk-domains-title = Domains
hawk-domains-count = { $blocked } of { $total } blocked
hawk-domains-more = { $count } more
hawk-domains-more-allowed = { $count } more, allowed
hawk-domains-only-allowed =
    { $count ->
        [one] { $count } domain, allowed
       *[other] { $count } domains, allowed
    }
hawk-domains-fewer = Show fewer
hawk-domain-row =
    { $blocked ->
        [0] { $domain }, allowed
        [one] { $domain }, { $blocked } request blocked
       *[other] { $domain }, { $blocked } requests blocked
    }
hawk-hide-once = Hide once
hawk-hide-once-detail = Until you reload
hawk-hide-always = Hide for good
hawk-hide-always-detail = On every visit
hawk-block-title = Block on this site
hawk-popups = Pop-ups
hawk-block-popups = Block pop-ups
hawk-media = Media
hawk-block-media = Block large media
hawk-leftovers = Leftovers
hawk-block-leftovers = Block leftovers
hawk-leftovers-tip = Empty boxes and ad frames left on the page
hawk-fonts = Fonts
hawk-block-fonts = Block remote fonts
hawk-scripts = Scripts
hawk-block-scripts = Block scripts
hawk-log = Log
hawk-report = Report
hawk-settings = Settings
hawk-reload-note = Reload to apply
hawk-reload-note-off = Reload to see the change
hawk-reload = Reload
hawk-keep-rules = Keep these changes
hawk-undo-rules = Undo
hawk-more-controls = More controls
hawk-show-less = Show less
hawk-credit = Powered by { $tool }
hawk-page-settings = { $tool } settings
hawk-page-log = { $tool } log
hawk-page-report = Report a problem with { $tool }
hawk-page-blocked = { $tool } blocked this page
hawk-page-list = { $tool } filter list
hawk-page-code = { $tool } code viewer
hawk-page-advanced = { $tool } advanced settings
