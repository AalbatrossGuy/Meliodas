keybind-search =
    .placeholder =
        { PLATFORM() ->
            [macos] Search by name or keys, such as “new tab” or “cmd shift”
           *[other] Search by name or keys, such as “new tab” or “ctrl shift”
        }
    .aria-label = Search keybinds by name or keys
keybind-other-names = Keyboard shortcuts, hotkeys, key bindings
keybind-total =
    { $count ->
        [one] { $count } keybind
       *[other] { $count } keybinds
    }
keybind-results =
    { $count ->
        [0] No keybinds match “{ $query }”
        [one] { $count } keybind matches “{ $query }”
       *[other] { $count } keybinds match “{ $query }”
    }
keybind-reset-all =
    .label = Restore defaults
keybind-reset-all-question =
    { $count ->
        [one] Go back to the default keybinds? The one you changed will be lost.
       *[other] Go back to the default keybinds? The { $count } you changed will be lost.
    }
keybind-reset-all-confirm =
    .label = Restore
keybind-reset-all-cancel =
    .label = Cancel

keybind-group-tabs =
    .label = Tabs
keybind-group-windows =
    .label = Windows
keybind-group-navigation =
    .label = Navigation
keybind-group-search =
    .label = Search and address
keybind-group-page =
    .label = Page
keybind-group-library =
    .label = Bookmarks and history
keybind-group-tools =
    .label = Tools
keybind-group-extensions =
    .label = Extensions
keybind-group-editing =
    .label = Editing text
keybind-group-developer =
    .label = Developer

keybind-not-set = Not set
keybind-keys =
    .aria-label = { $keys }
keybind-fixed =
    .title = Can’t be changed
    .aria-label = { $keys }, can’t be changed
keybind-system-set =
    .title = Set in your system’s keyboard settings
    .aria-label = { $keys }, set in your system’s keyboard settings
keybind-change =
    .title = Change
    .aria-label = { $name }, { $keys }. Change
keybind-set =
    .title = Set
    .aria-label = { $name }, not set. Set
keybind-clear =
    .title = Remove
    .aria-label = Remove the keybind for { $name }
keybind-reset =
    .title = Back to { $keys }
    .aria-label = Back to the default keybind for { $name }
keybind-reset-empty =
    .title = Back to the default
    .aria-label = Back to the default for { $name }
keybind-recorder =
    .placeholder = Press keys
    .aria-label = Press the new keybind for { $name }. Escape cancels.
keybind-cancel-hint = Esc to cancel
keybind-conflict = { $keys } is used for “{ $other }”.
keybind-replace = Use it here
keybind-types-characters = On some keyboards, { $keys } types a character. It may get in the way there.
keybind-use-anyway = Use anyway
keybind-shared = used twice
    .title = Also set for “{ $other }”
keybind-keep = Cancel
keybind-problem-fixed = { $keys } is used for “{ $other }”, which can’t be changed. Try other keys.
keybind-problem-reserved = { $keys } moves between tabs or text, which can’t be changed. Try other keys.
keybind-problem-system = { $keys } belongs to your system. Try other keys.
keybind-problem-bare =
    { PLATFORM() ->
        [macos] Add ⌘, ⌥ or ⌃, so it doesn’t get in the way of typing.
       *[other] Add Ctrl or Alt, so it doesn’t get in the way of typing.
    }
keybind-problem-typing = { $keys } types a character on many keyboards. Add ⌘ or ⌃.
keybind-problem-unusable = This key can’t be used. Try other keys.
keybind-problem-extension = Extensions can only use letters, numbers, arrows and function keys with one or two of { PLATFORM() ->
        [macos] ⌘, ⌥, ⌃ and ⇧
       *[other] Ctrl, Alt and Shift
    }.
keybind-open-extension = Open { $name }

keybind-key_newNavigatorTab = New tab
keybind-key_close = Close tab
keybind-key_restoreLastClosedTabOrWindowOrSession = Reopen the last closed tab or window
keybind-key_undoCloseTab = Reopen the last closed tab in this window
keybind-next-tab = Next tab
keybind-previous-tab = Previous tab
keybind-tab-forward = Move tab forward
keybind-tab-backward = Move tab back
keybind-key_selectTab1 = Go to tab 1
keybind-key_selectTab2 = Go to tab 2
keybind-key_selectTab3 = Go to tab 3
keybind-key_selectTab4 = Go to tab 4
keybind-key_selectTab5 = Go to tab 5
keybind-key_selectTab6 = Go to tab 6
keybind-key_selectTab7 = Go to tab 7
keybind-key_selectTab8 = Go to tab 8
keybind-key_selectLastTab = Go to the last tab
keybind-key_searchTabs = Search your tabs
keybind-key_duplicateTab = Duplicate tab
keybind-key_copyTabURL = Copy the address of the tab
keybind-key_toggleMute = Mute or unmute tab
keybind-key_meliodasParkTab = Add the tab to Tab House
keybind-key_meliodasParkedTabs = Open Tab House
keybind-key_addTabSplitView = Show two tabs side by side
keybind-key_separateTabSplitView = Separate side-by-side tabs
keybind-toggleSidebarKb = Show or hide the sidebar
keybind-key_meliodasMoveTabs = Move tabs to the top or the side
keybind-viewOpenTabsSidebarKb = Open tabs in the sidebar

keybind-key_newNavigator = New window
keybind-key_privatebrowsing = New private window
keybind-key_closeWindow = Close window
keybind-key_undoCloseWindow = Reopen the last closed window
keybind-key_enterFullScreen = Full screen
keybind-key_enterFullScreen_old = Full screen
    .note = second keybind
keybind-key_enterFullScreen_compat = Full screen
    .note = third keybind
keybind-key_minimizeWindow = Minimise window
keybind-key_hideThisAppCmdMac = Hide { -brand-short-name }
keybind-key_hideOtherAppsCmdMac = Hide other apps
keybind-key_quitApplication = Quit { -brand-short-name }

keybind-goBackKb = Back
keybind-goBackKb2 = Back
    .note = second keybind
keybind-goForwardKb = Forward
keybind-goForwardKb2 = Forward
    .note = second keybind
keybind-key_reload = Reload
keybind-key_reload2 = Reload
    .note = second keybind
keybind-key_reload_skip_cache = Reload without saved files
keybind-key_reload_skip_cache2 = Reload without saved files
    .note = second keybind
keybind-key_stop = Stop loading
keybind-key_stop_mac = Stop loading
    .note = second keybind
keybind-goHome = Home page
keybind-next-area = Move between the toolbar and the page
keybind-previous-area = Move between the toolbar and the page, backwards

keybind-focusURLBar = Search or enter address
keybind-focusURLBar2 = Search or enter address
    .note = second keybind
keybind-key_openAddressBar = Search or enter address
    .note = { PLATFORM() ->
        [macos] second keybind
       *[other] third keybind
    }
keybind-key_search = Search the web
keybind-key_search2 = Search the web
    .note = second keybind
keybind-key_find = Find on the page
keybind-key_findAgain = Find next
keybind-key_findAgain2 = Find next
    .note = second keybind
keybind-key_findPrevious = Find previous
keybind-key_findPrevious2 = Find previous
    .note = second keybind
keybind-key_findSelection = Use the selected text for Find
keybind-quick-find = Quick find

keybind-key_fullZoomEnlarge = Zoom in
keybind-key_fullZoomReduce = Zoom out
keybind-key_fullZoomReset = Normal size
keybind-key_toggleReaderMode = Reader view
keybind-key_togglePictureInPicture = Floating video
keybind-key_screenshot = Take a screenshot
keybind-key_savePage = Save page as a file
keybind-key_meliodasSavePage = Add to saved pages
keybind-printKb = Print
keybind-key_viewInfo = Page info
keybind-text-cursor = Text cursor in pages

keybind-addBookmarkAsKb = Bookmark this page
keybind-bookmarkAllTabsKb = Bookmark all tabs
keybind-manBookmarkKb = Show all bookmarks
keybind-viewBookmarksSidebarKb = Bookmarks in the sidebar
keybind-viewBookmarksToolbarKb = Show or hide the bookmarks bar
keybind-showAllHistoryKb = Show all history
keybind-key_gotoHistory = History in the sidebar
keybind-key_sanitize = Clear recent history
keybind-key_sanitize_mac = Clear recent history
    .note = second keybind
keybind-key_meliodasSavedPages = Show saved pages
keybind-favourites = Open a favourite on the new tab page

keybind-key_preferencesCmdMac = Settings
keybind-key_meliodasSettings = Settings
keybind-key_openDownloads = Downloads
keybind-key_openAddons = Extensions
keybind-openFileKb = Open a file
keybind-key_meliodasPasswords = Passwords
keybind-key_meliodasDashboard = Protection dashboard
keybind-key_meliodasSync = Sync
keybind-key_meliodasEditor = Code editor
keybind-key_aboutProcesses = Task manager

keybind-key_undo = Undo
keybind-key_redo = Redo
keybind-key_cut = Cut
keybind-key_copy = Copy
keybind-key_paste = Paste
keybind-key_delete = Delete
keybind-key_selectAll = Select all
keybind-key_switchTextDirection = Switch text direction

keybind-key_toggleToolbox = Developer tools
keybind-key_toggleToolboxF12 = Developer tools
    .note = second keybind
keybind-key_inspector = Inspector
keybind-key_inspectorMac = Inspector
    .note = second keybind
keybind-key_webconsole = Web console
keybind-key_jsdebugger = Debugger
keybind-key_netmonitor = Network
keybind-key_styleeditor = Style editor
keybind-key_performance = Performance
keybind-key_storage = Storage
keybind-key_accessibility = Accessibility
keybind-key_responsiveDesignMode = Phone and tablet view
keybind-key_browserConsole = Browser console
keybind-key_browserToolbox = Browser toolbox
keybind-key_viewSource = Page source
keybind-key_viewSourceSafari = Page source
    .note = second keybind
