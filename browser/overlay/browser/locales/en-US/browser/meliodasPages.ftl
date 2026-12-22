pages-save = Save this page
pages-save-menu-item =
    .label = Save this page
pages-menu-item =
    .label = Saved pages

pages-saved = Saved. You can open this copy even if the page disappears.
pages-open-copy = Open your copy
pages-not-a-page = This page can’t be saved.
pages-save-failed = The page couldn’t be saved. Try again after it has finished loading.
pages-gone-copy = This page is gone. You saved a copy on { $date }.
pages-gone = This page can’t be found. The Internet Archive may have a copy.
pages-check-archive = Look there

pages-page-title = Saved pages
pages-heading = Saved pages
pages-total =
    { $count ->
        [one] { $count } page
       *[other] { $count } pages
    }
pages-search =
    .placeholder = Search your saved pages
    .aria-label = Search your saved pages
pages-none = Nothing saved yet. Right-click a page and choose “Save this page”.
pages-no-matches = No saved page matches your search.
pages-row = { $site } · saved { $date }
pages-day-today = Today
pages-day-yesterday = Yesterday
pages-day-earlier = Earlier
pages-footer = Copies stay until you delete them. They’re encrypted before they go to your server.

pages-copy-details = { $site } · saved { $date }
pages-views =
    .aria-label = Ways to see this copy
pages-show-text = Text
pages-show-picture = Picture
pages-show-changes = Compare with the live page
pages-open-live = Open the live page
pages-delete = Delete
pages-delete-title = Delete this copy?
pages-delete-text = It’s deleted from all your devices and can’t be brought back.
pages-no-picture = There’s no picture of this page on this device, and it couldn’t be fetched from your server.
pages-comparing = Comparing with the live page…
pages-comparison =
    { $result ->
        [same] The text hasn’t changed since you saved it.
        [changed] The text has changed. New parts are green, and removed parts are crossed out. Unchanged parts are left out.
        [gone] The live page is gone, so there’s nothing to compare with.
        [unreadable] The live page has no article text to compare with.
       *[unreachable] The live page couldn’t be opened. It may need you to sign in.
    }
