look-new-tab = New tab
look-local-file = File on this computer
look-extension-page = { $name } (extension)
look-open-search =
    .title = Search or go to an address
look-reload =
    .title = Reload this page
    .aria-label = Reload this page
look-stop =
    .title = Stop loading
    .aria-label = Stop loading

look-tab-count =
    { $count ->
        [one] { $count } tab
       *[other] { $count } tabs
    }
look-tab-number = { $count }
look-show-tabs =
    .title =
        { $count ->
            [one] { $count } tab, show list
           *[other] { $count } tabs, show list
        }
    .aria-label =
        { $count ->
            [one] { $count } tab, show list
           *[other] { $count } tabs, show list
        }
look-open-new-tab =
    .title = Open a new tab
    .aria-label = Open a new tab
look-tab-list =
    .aria-label = Your tabs
look-tab-list-search =
    .placeholder = Search tabs, history and the web
    .aria-label = Search tabs, history and the web
look-this-tab = This tab
look-playing = Playing
look-muted = Muted
look-close-tab =
    .title = Close tab
    .aria-label = Close tab
look-search-for = Search for “{ $words }”
look-hint-next-tab =
    { $platform ->
        [macosx] ⌃Tab for the next tab
       *[other] Ctrl+Tab for the next tab
    }
look-hint-new-tab =
    { $platform ->
        [macosx] ⌘T for a new tab
       *[other] Ctrl+T for a new tab
    }
look-hint-commands = Type > for commands
look-return-open = ↵ Open
look-return-switch = ↵ Switch to tab
look-return-search = ↵ Search
look-tab-layout =
    .label = Tabs at the top
    .description = Changes right away in every window. Your open tabs stay as they are.
look-tab-layout-row =
    .label = Tab row
    .description = Your tabs stay visible next to the address
look-tab-layout-list =
    .label = Tab list
    .description = One button opens a searchable list of tabs
look-sidebar-glass =
    .label = Glass sidebar
    .description = Your desktop shows through the sidebar. Turn this off for a solid color.
look-sidebar-auto-hide =
    .label = Hide the sidebar until you point at the edge
    .description = The page gets the full width. The sidebar comes back when your pointer reaches the edge.
look-sleeping-tabs =
    .label = Let unused tabs sleep
    .description = Tabs you haven’t opened for 2 hours free up memory and load again when you open them. Pinned tabs stay awake, and so do tabs with sound, calls, notifications, uploads, live connections or text you typed.
look-version =
    .heading = Version { $version }
    .message = Meliodas looks for a new version once a day and tells you when there is one.
look-sync =
    .label = Meliodas Sync
    .description = Keeps your browser the same on all your devices. What you browse and save is encrypted before it leaves this device.
look-sync-open =
    .label = Open Meliodas Sync
