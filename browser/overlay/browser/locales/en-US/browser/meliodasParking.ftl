parking-park = Park this tab
parking-park-menu-item =
    .label = Park this tab
parking-list-menu-item =
    .label = Parked tabs

parking-parked = Parked. Your server has an encrypted copy, and the tab is closed.
parking-show-list = Show parked tabs
parking-not-a-page = Only web pages can be parked.
parking-failed = This tab couldn’t be parked. Try again after it has finished loading.
parking-too-large = This page holds too much data to park.
parking-needs-sync = Parking uses Sync. Sign in to Sync first.
parking-open-sync = Open Sync
parking-still-parked = The page didn’t load properly, so it’s still in Parked tabs.
parking-other-page = The site opened a different page, such as a sign-in page. Your parked copy is still in Parked tabs, so you can open it again.
parking-incomplete = Some of what you typed couldn’t be put back. Your parked copy is still in Parked tabs.
parking-sign-in-incomplete = Part of your parked sign-in couldn’t be used here. You may need to sign in again.
parking-open-failed = This tab couldn’t be fetched from your server. It’s still in Parked tabs.

parking-dialog-title = Park this tab?
parking-dialog-text = The tab goes to sleep on your server, which can’t read it. The page stops running and loads again when you open it.
parking-losses = This won’t come back:
parking-loss =
    { $loss ->
        [call] The call on this page. It ends now.
        [upload] An upload that’s still going. It stops now.
        [live] The live connection, such as a chat or live updates. It stops while parked.
        [unsaved] Changes this page says aren’t saved yet.
        [files] Files you attached.
        [secrets] Passwords and card numbers you typed.
        [guarded] Text in fields this site asks browsers not to keep.
        [form-result] This page is the answer to a form you sent. It may open differently.
        [site-data] Some of the site’s temporary data. It’s too large to park.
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
parking-sign-in-not-offered = Your { $site } sign-in isn’t parked, because this looks like a bank, email or sign-in site. You may need to sign in again.
parking-not-saved = Your server didn’t confirm the copy, so the tab stays open. Check your connection and try again.
parking-cancel =
    .label = Cancel
parking-confirm =
    .label = Park tab
parking-saving =
    .label = Parking…

parking-list-title = Parked tabs
parking-total =
    { $count ->
        [one] { $count } tab
       *[other] { $count } tabs
    }
parking-search =
    .placeholder = Search parked tabs
    .aria-label = Search parked tabs
parking-none = No parked tabs. Right-click a tab and choose “Park this tab”.
parking-no-matches = No parked tab matches your search.
parking-row = { $site } · parked { $date } on { $device }
parking-row-reminder = Reminder: { $date }
parking-open = Open
parking-opening = Opening…
parking-edit = Edit
parking-delete = Delete
parking-save = Save
parking-note-label = Note
parking-reminder-label = Remind me
parking-delete-title = Delete this parked tab?
parking-delete-text = It’s deleted from all your devices and your server, and can’t be brought back.
parking-footer = Opening a tab removes it from this list once the page and your text are back. Your server can’t read parked tabs.

parking-reminder =
    { $hasNote ->
        [yes] Time to get back to “{ $title }”: { $note }
       *[no] Time to get back to “{ $title }”.
    }
parking-tomorrow = Tomorrow

parking-sign-in-choice-title = Use the parked sign-in?
parking-sign-in-choice-text = This device already has cookies for { $site }. The parked sign-in would replace them.
parking-keep-this-sign-in = Keep this device’s
parking-use-parked-sign-in = Use the parked one
