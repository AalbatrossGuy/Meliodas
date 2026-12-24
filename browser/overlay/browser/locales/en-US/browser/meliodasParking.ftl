-tab-house-name = Tab House

parking-park = Add to { -tab-house-name }
parking-park-menu-item =
    .label = Add to { -tab-house-name }
parking-list-menu-item =
    .label = { -tab-house-name }

parking-parked = Added to { -tab-house-name }
    .detail = An encrypted copy is in your synced data, and the tab is closed.
parking-show-list = Open { -tab-house-name }
parking-not-a-page = Only web pages can go in { -tab-house-name }
parking-failed = This tab couldn’t be added to { -tab-house-name }
    .detail = Try again after it has finished loading.
parking-too-large = This page holds too much data for { -tab-house-name }
parking-needs-sync = Sign in to Sync first
    .detail = { -tab-house-name } uses Sync.
parking-open-sync = Open Sync
parking-still-parked = The page didn’t load properly
    .detail = It’s still in { -tab-house-name }.
parking-other-page = The site opened a different page, such as a sign-in page
    .detail = Your copy is still in { -tab-house-name }, so you can open it again.
parking-incomplete = Some of what you typed couldn’t be put back
    .detail = Your copy is still in { -tab-house-name }.
parking-sign-in-incomplete = Part of your saved sign-in couldn’t be used here
    .detail = You may need to sign in again.
parking-open-failed = This tab couldn’t be fetched from your synced data
    .detail = It’s still in { -tab-house-name }.

parking-dialog-title = Add this tab to { -tab-house-name }?
parking-dialog-text = The tab goes to sleep in your synced data, encrypted. The page stops running and loads again when you open it.
parking-losses = This won’t come back:
parking-loss =
    { $loss ->
        [call] The call on this page. It ends now.
        [upload] An upload that’s still going. It stops now.
        [live] The live connection, such as a chat or live updates. It stops until you open the tab again.
        [unsaved] Changes this page says aren’t saved yet.
        [files] Files you attached.
        [secrets] Passwords and card numbers you typed.
        [guarded] Text in fields this site asks browsers not to keep.
        [form-result] This page is the answer to a form you sent. It may open differently.
        [site-data] Some of the site’s temporary data. It’s too large to save.
       *[other] Something else on this page.
    }
parking-reminder-choice =
    .label = Remind me
parking-reminder-none =
    .label = No reminder
parking-reminder-tomorrow =
    .label = Tomorrow morning
parking-reminder-monday =
    .label = Next Monday morning
parking-reminder-chosen =
    .label = Pick a date and time
parking-reminder-date = Date and time
parking-reminder-problem = Pick a date and time that’s still to come.
parking-note =
    .label = Note
    .placeholder = For example, finish this form
parking-take-sign-in =
    .label = Take my { $site } sign-in along
    .description = Needed only on a computer where you’re not signed in. The copy expires after 24 hours. Some sites may still sign you out.
parking-sign-in-not-offered = Your { $site } sign-in isn’t saved, because this looks like a bank, email or sign-in site. You may need to sign in again.
parking-not-saved = The copy couldn’t be confirmed, so the tab stays open. Check your connection and try again.
parking-cancel =
    .label = Cancel
parking-confirm =
    .label = Add tab
parking-saving =
    .label = Adding…

parking-list-title = { -tab-house-name }
parking-about = Put a tab here when you want it out of the way but aren’t done with it. The tab closes and your synced data keeps an encrypted copy of the page address where you were on the page and what you typed. You can open it again on any of your synced devices and add a note or a reminder.
parking-total =
    { $count ->
        [one] { $count } tab
       *[other] { $count } tabs
    }
parking-search =
    .placeholder = Search { -tab-house-name }
    .aria-label = Search { -tab-house-name }
parking-none = { -tab-house-name } is empty. Right-click a tab and choose “{ parking-park }”.
parking-no-matches = No tab matches your search.
parking-row = { $site } · added { $date } on { $device }
parking-row-reminder = Reminder: { $date }
parking-open = Open
parking-opening = Opening…
parking-edit = Edit
parking-delete = Delete
parking-save = Save
parking-note-label = Note
parking-reminder-label = Remind me
parking-delete-title = Delete this tab from { -tab-house-name }?
parking-delete-text = It’s deleted from all your devices and your synced data, and can’t be brought back.
parking-footer = Opening a tab removes it from this list once the page and your text are back. They’re stored encrypted.

parking-reminder = Time to get back to “{ $title }”
parking-tomorrow = Tomorrow

parking-sign-in-choice-title = Use the saved sign-in?
parking-sign-in-choice-text = This device already has cookies for { $site }. The saved sign-in would replace them.
parking-keep-this-sign-in = Keep this device’s
parking-use-parked-sign-in = Use the saved one
