-editor-name = Meliodas Editor

editor-menu-item =
    .label = { -editor-name }
editor-page-title = { -editor-name }

editor-toolbar =
    .aria-label = Editor tools
editor-open-files =
    .aria-label = Open files
editor-folder-panel =
    .aria-label = Folders
editor-folders = Folders
editor-folders-button =
    .aria-label = Folders
    .title = Folders
editor-open-button =
    .aria-label = Open file
    .title = Open file
editor-open-folder-button =
    .aria-label = Open folder
    .title = Open folder
editor-menu-button =
    .aria-label = Editor tools
    .title = Editor tools
editor-new-button =
    .aria-label = New
    .title = New
editor-open = Open file
editor-open-folder = Open folder
editor-save = Save
editor-save-as = Save as
editor-save-button =
    .title = Save
editor-preview-button =
    .title = Preview
editor-run-button =
    .title = Run
editor-search = Search
editor-tidy = Tidy up
editor-preview = Preview
editor-run = Run
editor-try = Try on page
editor-compare = Compare
editor-recently-closed = Recently closed
editor-settings = Settings
editor-to-tab = Move to own tab
editor-to-split = Move beside a page

editor-untitled = Untitled
editor-close-file =
    .aria-label = Close file
    .title = Close file

editor-language = Language
editor-plain-text = Plain text
editor-position = Line { $line }, column { $column }
editor-large = Large file: colours and suggestions are off
editor-saved-state =
    { $state ->
        [saving] Saving draft…
        [draft] Draft saved
        [unsynced] Draft saved on this device only. It’s too large to sync
        [committed] No changes since the last commit
        [uncommitted] Not committed yet. Draft saved
        [changed] Not saved to the file yet. Draft saved
        [private] Private: not kept
       *[saved] Saved
    }

editor-no-folders = No folder open.
editor-folder-unreadable = This folder can’t be read.
editor-new-file-here =
    .aria-label = New file
    .title = New file
editor-new-folder-here =
    .aria-label = New folder
    .title = New folder
editor-remove-folder =
    .aria-label = Remove from list
    .title = Remove from list
editor-rename =
    .aria-label = Rename
    .title = Rename
editor-move-to-bin =
    .aria-label = Move to Bin
    .title = Move to Bin

editor-name-file = Name of the new file
editor-name-folder = Name of the new folder
editor-name-rename = New name
editor-accept = OK
editor-choice-cancel = Cancel
editor-choice-bin = Move to Bin
editor-choice-discard = Close and lose it
editor-choice-reload = Use the file’s version
editor-choice-overwrite = Keep mine and save it
editor-ask-bin = Move “{ $name }” to the Bin?
editor-ask-close-private = In a private window, this text isn’t kept.

editor-closed-note = Kept for 30 days, then deleted.
editor-reopen = Reopen
editor-forget = Delete
editor-done = Done
editor-elsewhere-drafts = On your other computers
editor-both-versions = This draft was also changed on another computer. Both versions are open now. Yours is “{ $name }”.

editor-font-size = Text size
editor-tab-size = Spaces per indent
editor-wrap = Wrap long lines
editor-vim = Vim keys
editor-tidy-on-save = Tidy up when saving

editor-picker-open = Open files
editor-picker-folder = Open a folder
editor-picker-save = Save file
editor-untitled-file = untitled.txt

editor-elsewhere = The editor is already open in another tab or window.
editor-go-elsewhere = Go to it

editor-dismiss = OK
editor-problem-missing = “{ $name }” isn’t there any more.
editor-problem-not-text = “{ $name }” isn’t a text file the editor can read.
editor-problem-too-large = “{ $name }” is larger than 50 MB, so it can’t be opened.
editor-problem-read-only = “{ $name }” can’t be changed. Use “Save as” to keep your version.
editor-problem-changed-outside = Another program changed “{ $name }” after you opened it.
editor-problem-outside-folder = That’s outside the folder you opened.
editor-problem-bad-name = That name can’t be used.
editor-problem-name-taken = Something with that name is already there.
editor-problem-no-bin = It couldn’t be moved to the Bin, so nothing was changed.
editor-problem-no-page = Open a web page in this window first.
editor-problem-draft-not-saved = A draft couldn’t be saved on this device.
editor-problem-unreadable-drafts =
    { $count ->
        [one] { $count } draft couldn’t be read. Its file was left alone.
       *[other] { $count } drafts couldn’t be read. Their files were left alone.
    }
editor-problem-unknown = Something went wrong. Nothing was changed in your file.

editor-problem-sensitive-site = “{ $site }” looks like a bank, email, password or sign-in site, so code can’t be tried there.
editor-problem-page-changed = The page was closed or changed. Choose “Try on page” again.
editor-problem-page-script = Line { $line }: { $message }

editor-send-selection = Send selection to { -editor-name }
editor-send-block = Send this code to { -editor-name }
editor-send-file = Open this file in { -editor-name }
editor-source = From { $site }
    .title = { $address }

editor-preview-panel =
    .aria-label = Preview
editor-output =
    .aria-label = Output
editor-restart = Run again
editor-stop = Stop
editor-close = Close
editor-close-button =
    .aria-label = Close
    .title = Close
editor-clear-output = Clear output
editor-internet = Allow internet
editor-output-finished = Finished.
editor-output-dropped = Some lines were left out because the page wrote too many at once.
editor-output-dialog = The page asked for a window, which previews don’t show. { $detail }
editor-output-blocked = Not loaded, because the internet is off: { $detail }
editor-output-failed = Couldn’t be loaded: { $detail }. It may be missing, or on your home network, which previews can’t reach.
editor-output-leaving = The page tried to leave the preview, so this was stopped: { $detail }
editor-output-missing = Not found in this folder: { $detail }
editor-output-alone = Not found: { $detail }. To use linked files, open their folder.

editor-trial-style = Trying this CSS on { $site }. It updates as you type and goes away when the page reloads.
editor-trial-script = Trying this JavaScript on { $site }. Reload the page to undo what it did.
editor-run-on-page = Run on page
editor-keep = Keep for this site
editor-end-trial = Stop trying
editor-ask-script = JavaScript you run on { $site } can do anything you can do there. It can read the page, click things and act as you. Only run code you understand.
editor-ask-keep-style =
    { $isReplacing ->
        [yes] Use this CSS every time you visit { $site }? It replaces the CSS you already keep there.
       *[no] Use this CSS every time you visit { $site }?
    }
editor-ask-keep-script =
    { $isReplacing ->
        [yes] Run this JavaScript every time you visit { $site }? It can read those pages and act as you. It replaces the JavaScript you already keep there.
       *[no] Run this JavaScript every time you visit { $site }? It can read those pages and act as you.
    }
editor-choice-understood = I understand
editor-choice-keep = Keep it

editor-comparison =
    .aria-label = Compare
editor-compare-with = Left side
editor-saved-version = Saved version
editor-nothing-to-compare = Open another file to compare with.

editor-kept-code-group =
    .label = { -editor-name }
    .description = Code you keep for a site runs each time you visit it, except in private windows.
editor-kept-code-turn-on =
    .label = Turn on
    .aria-label = Turn on the { $language } kept for { $site }
editor-kept-code-turn-off =
    .label = Turn off
    .aria-label = Turn off the { $language } kept for { $site }
editor-kept-code-delete =
    .label = Delete
    .aria-label = Delete the { $language } kept for { $site }
editor-kept-code-none =
    .label = No code kept for any site

editor-gitea = Gitea
editor-gitea-explanation = In Gitea, open Settings, then Applications, and create an access token. Give it read and write access to repositories, and read access to user. It’s stored encrypted on this device only.
editor-gitea-address = Address
editor-gitea-key = Access token
editor-gitea-connect = Connect
editor-gitea-disconnect = Disconnect
editor-gitea-find = Find a repository
editor-gitea-repository = Repository
editor-gitea-branch = Branch
editor-gitea-shared = shared with you
editor-gitea-latest = Latest in Gitea: { $name }
editor-commit = Save to Gitea
editor-commit-suggestion = Update { $name }
editor-commit-message = What did you change?
editor-commit-new-branch = To a new branch
editor-commit-branch-name =
    .aria-label = Name of the new branch
editor-commit-same-branch = Straight to { $branch }
editor-commit-button = Commit
editor-problem-gitea-address = Use the full address, starting with https://.
editor-problem-gitea-wrong-key = Gitea didn’t accept this token.
editor-problem-gitea-not-allowed = This token isn’t allowed to do that. Check its access in Gitea.
editor-problem-gitea-not-connected = Connect to the Gitea this file came from first.
editor-problem-gitea-unreachable = Gitea couldn’t be reached. Nothing was changed there.
editor-problem-gitea-missing = That isn’t in Gitea any more.
editor-problem-gitea-refused = Gitea refused this. Nothing was changed there.
editor-problem-gitea-unexpected-answer = That address didn’t answer like Gitea.
editor-problem-gitea-too-large = This file is too large to open from Gitea.
editor-problem-gitea-branch-taken = A branch with that name already exists. Choose another name.
editor-problem-gitea-refused-because = Gitea refused this, so nothing was saved there. It said: { $message }
editor-problem-gitea-changed = Someone changed this file in Gitea after you opened it, so nothing was saved. Their version is on the left. Copy over what you need, then save again.

editor-snippets = Snippets
editor-snippets-private = In private windows, you can insert snippets but not save them.
editor-snippet-search =
    .placeholder = Search by name, tag, language or code
    .aria-label = Search snippets
editor-snippet-save-selection = Save selection as snippet
editor-snippet-name = Name
editor-snippet-tags = Tags, separated by commas
editor-snippet-code = Code
editor-snippet-save = Save snippet
editor-snippet-insert = Insert
editor-snippet-edit = Edit
editor-no-snippets = No snippets found. Select some code, then open this again to save it.

editor-regex = Test a pattern
editor-regex-pattern = Pattern (regular expression)
editor-regex-text = Text to search
editor-regex-problem = This pattern has a mistake: { $problem }
editor-regex-slow = This pattern took too long, so it was stopped.
editor-regex-count =
    { $count ->
        [one] { $count } match
       *[other] { $count } matches
    }
