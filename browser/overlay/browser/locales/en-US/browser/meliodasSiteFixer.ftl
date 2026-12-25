site-fixer-menu-item = Site looks broken?

site-fixer-preparing = Checking what’s being blocked here…
site-fixer-reloading = Reloading with some protections off…
    .detail = Check { $check }
site-fixer-question = Does the page work now?
    .detail = Check { $check }
site-fixer-not-the-cause = These protections aren’t the cause
    .detail = The page is still broken without them. All are on again.
site-fixer-fingerprinting-untested = The page is still broken
    .detail = Fingerprinting protection can’t be turned off for local addresses, so it may be the cause.
site-fixer-hawk-untested = The page is still broken
    .detail = { $hawk } couldn’t be tested. You can turn it off for this site.
site-fixer-logger-open = Close the { $hawk } log first
    .detail = Then try again.
site-fixer-form-result = Open this page from a link instead
    .detail = Reloading could send the form a second time.
site-fixer-found = Keep the fix for { $site }?
    .detail = Found the cause: { $causes }.
site-fixer-found-private = Keep the fix until you close all private windows?
    .detail = Found the cause: { $causes }.

site-fixer-button-works = Works
site-fixer-button-broken = Still broken
site-fixer-button-unsure = Can’t tell
site-fixer-button-stop = Stop
site-fixer-button-stop-checking = Stop checking
site-fixer-button-keep = Keep fix
site-fixer-button-undo = Undo
site-fixer-button-hawk-off = Turn off here

site-fix-request =
    { $hasList ->
        [true] blocking { $request } ({ $list })
       *[false] blocking { $request }
    }
site-fix-all-requests = blocking of ads and trackers
site-fix-script = { $hawk } page script “{ $script }”
site-fix-all-scripts = { $hawk } page scripts
site-fix-hiding =
    { $variant ->
        [generic] general ad hiding
        [specific] ad hiding made for this site
       *[all] ad hiding
    }
site-fix-fingerprinting =
    { $variant ->
        [canvas] canvas fingerprinting protection
        [fonts] font fingerprinting protection
        [math] math fingerprinting protection
        [screen] screen size fingerprinting protection
        [processor] processor count fingerprinting protection
        [touch] touch fingerprinting protection
        [keyboard] keyboard fingerprinting protection
       *[all] fingerprinting protection
    }
site-fix-cookies = cookie isolation
site-fix-hawk = { $hawk }

site-fixes-group =
    .label = Site fixes
    .description = Protections you turned off to repair a site. Removing one turns it back on.
site-fixes-remove-button =
    .title = Remove this fix
