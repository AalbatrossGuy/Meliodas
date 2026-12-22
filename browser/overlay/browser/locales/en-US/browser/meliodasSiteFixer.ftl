site-fixer-menu-item = Site looks broken?

site-fixer-preparing = Checking what is being blocked on this page…
site-fixer-reloading = Check { $check }: reloading with some protections off…
site-fixer-question = Check { $check }: does the page work now?
site-fixer-not-the-cause = The page is still broken with these protections off, so they aren’t the cause. Everything is back on.
site-fixer-fingerprinting-untested = The page is still broken. Fingerprinting protection can’t be turned off for local addresses, so it could still be the cause. Everything is back on.
site-fixer-hawk-untested = The page is still broken, but this version of { $hawk } couldn’t be tested. You can turn { $hawk } off for this site.
site-fixer-logger-open = Close the { $hawk } logger window, then try again.
site-fixer-form-result = This page came from a form, so reloading could send the form again. Open the page from a link and try again.
site-fixer-found = Found the cause on { $site }: { $causes }. Keep the fix for this site?
site-fixer-found-private = Found the cause on { $site }: { $causes }. Keep the fix until you close all private windows?

site-fixer-button-works = Works
site-fixer-button-broken = Still broken
site-fixer-button-unsure = Can’t tell
site-fixer-button-stop = Stop
site-fixer-button-close = Close
site-fixer-button-keep = Keep fix
site-fixer-button-undo = Undo
site-fixer-button-hawk-off = Turn { $hawk } off here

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
