look-new-tab = Search or enter address
look-local-file = File on this computer
look-extension-page = { $name } (extension)
look-open-search =
    .title = Search or enter address
    .aria-description = Search or go to an address
look-open-search-keys =
    .title = Search or enter address ({ $keys })
    .aria-description = Search or go to an address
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
look-tab-layout =
    .label = Tabs at the top
    .description = Changes right away in every window. Your open tabs stay as they are.
look-tab-layout-row =
    .label = Tab row
    .description = Your tabs stay visible next to the address
look-tab-layout-list =
    .label = Tab list
    .description = One button opens a searchable list of tabs
look-tab-layout-in-tab =
    .label = Address in tab
    .description = The active tab shows the site. Click it to search
look-tab-layout-growing =
    .label = Growing address
    .description = The address opens in place, over your tabs
look-tab-layout-two-lines =
    .label = Two lines
    .description = Tabs on top, a centred address below
look-tab-layout-classic =
    .label = Classic
    .description = Tabs on top and a wide address bar below
look-sidebar-glass =
    .label = Glass sidebar
    .description = Your desktop shows through the sidebar. Turn this off for a solid colour.
look-sidebar-shows =
    .label = Sidebar
look-sidebar-shows-always =
    .label = Always shown (default)
look-sidebar-shows-peek =
    .label = Hide, with a peek button
    .description = A small arrow opens and closes it.
look-sidebar-shows-hidden =
    .label = Hide completely
    .description = Nothing stays on screen. Move the pointer to the left edge to see it.
look-sidebar-opens =
    .label = When it opens
    .description = For the peek button. Choosing one turns it on.
look-sidebar-opens-beside =
    .label = Move the page aside (default)
    .description = Nothing gets covered.
look-sidebar-opens-over =
    .label = Lie on top of the page
    .description = The page keeps its size.
look-peek-button =
    .label = Button style
    .description = For the peek button. Choosing one turns it on.
look-peek-button-strip =
    .label = Slim strip (default)
    .description = The whole edge is clickable
look-peek-button-edge =
    .label = Edge tab
    .description = Halfway down the edge
look-peek-button-round =
    .label = Round button
    .description = In the bottom corner, over the page
look-peek-button-grip =
    .label = Grip line
    .description = A thin line that turns into an arrow when you point at it
look-peek-button-corner =
    .label = Top corner
    .description = Next to the window buttons
look-peek-button-icons =
    .label = Site icons
    .description = The icons of your tabs stay visible
look-peek-open =
    .title = Open the sidebar
    .aria-label = Open the sidebar
look-peek-close =
    .title = Close the sidebar
    .aria-label = Close the sidebar
look-address-opens =
    .label = Clicking the address field
look-address-opens-popup =
    .label = Opens a pop-up (default)
    .description = A large box under the bar, with results below it.
look-address-opens-field =
    .label = Types in the field itself
    .description = The field grows in its place and moves the tabs along. Results appear under it.
look-sleeping-tabs =
    .label = Let unused tabs sleep
    .description = Tabs you haven’t opened for 30 minutes free up memory and load again when you open them. Pinned tabs stay awake, and so do tabs with sound, a video you started, calls, notifications, uploads, live connections or text you typed.
look-sync =
    .label = Meliodas Sync
    .description = Keeps your browser the same on all your devices. What you browse and save is encrypted before it leaves this device. Works with your own server, a synced folder or WebDAV, and is off until you connect one.
look-sync-connection =
    .label = Check this device’s sign-in again
    .description = If you end this device’s sign-in on your server, it stops hearing about changes within this time. Shorter is stricter and uses a little more power.
look-sync-connection-minutes =
    .label = Every { $minutes } minutes
look-sync-open =
    .label = Open Meliodas Sync

look-password-manager =
    .label = Password manager
    .description = Only one is on at a time. What you saved in the other one stays there.
look-password-manager-own =
    .label = { $tool }
    .description = { $realName } inside. Works on your phone too, and needs a { $realName } account or your own server.
look-password-manager-built-in =
    .label = The browser’s own
    .description = Keeps passwords on this device only. No account and no server needed.
look-own-passwords =
    .label = { $tool }
    .description = Keeps your passwords, cards and addresses.
look-built-in-passwords =
    .label = Saved passwords
look-built-in-forms =
    .label = Cards and addresses
look-primary-password =
    .label = Primary password
    .description = Protects what Meliodas encrypts on this device, such as saved pages, your Login Journal and your sync sign-in.

look-more-choices =
    .title = More choices
    .aria-label = More choices

look-colors =
    .label = Colours
    .description = Pick one for light mode and one for dark mode.
look-colors-light =
    .label = Light mode
look-colors-dark =
    .label = Dark mode
look-colors-oat-milk = Oat Milk
look-colors-vanilla-paper = Vanilla Paper
look-colors-linen = Linen
look-colors-almond = Almond
look-colors-porcelain = Porcelain
look-colors-buttermilk = Buttermilk
look-colors-peach-silk = Peach Silk
look-colors-sandstone = Sandstone
look-colors-mushroom = Mushroom
look-colors-rice-paper = Rice Paper
look-colors-matcha-cream = Matcha Cream
look-colors-clay = Clay
look-colors-seashell = Seashell
look-colors-pebble = Pebble
look-colors-morning-mist = Morning Mist
look-colors-cocoa = Cocoa
look-colors-espresso = Espresso
look-colors-charcoal-linen = Charcoal Linen
look-colors-forest-night = Forest Night
look-colors-moss = Moss
look-colors-midnight-ink = Midnight Ink
look-colors-slate = Slate
look-colors-deep-sea = Deep Sea
look-colors-dusk = Dusk
look-colors-aubergine = Aubergine
look-colors-graphite = Graphite
look-colors-carbon = Carbon
look-colors-ash = Ash
look-colors-ember = Ember
look-colors-storm = Storm
look-colors-pine-smoke = Pine Smoke
look-colors-twilight = Twilight

actions-screenshot = Take a screenshot
actions-words-screenshot = screenshot, take a screenshot, screen capture, capture screen

actions-clear = Clear recent history
actions-words-clear = clear history, clear recent history, delete history, clear cookies, delete cookies, clear cache, browsing data

actions-theme = Switch to dark mode
actions-theme-light = Switch to light mode
actions-words-theme = dark mode, light mode, dark theme, light theme, theme, appearance

actions-downloads = Show downloads
actions-words-downloads = downloads, show downloads, open downloads

actions-history = Show history
actions-words-history = history, show history, open history

actions-bookmarks = Show bookmarks
actions-words-bookmarks = bookmarks, show bookmarks, open bookmarks

actions-logins = Show passwords
actions-words-logins = passwords, show passwords, logins

actions-extensions = Show extensions
actions-words-extensions = extensions, add-ons, addons

actions-settings = Open settings
actions-words-settings = settings, open settings, preferences, options

actions-private = Open a private window
actions-words-private = private window, private browsing, new private window, incognito

actions-print = Print this page
actions-words-print = print, print page, print this page

actions-translate = Translate a text
actions-words-translate = translate, translation

built-in-tools-look-group =
    .label = Extension style
    .description = Changes only how they look. Turn off to see the original design.
built-in-tools-look-item =
    .label = { $realName }
    .description = Show it as { $ownName }, in the Meliodas style
