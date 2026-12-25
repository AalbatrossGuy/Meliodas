shelf-title = Choose a file
shelf-sources =
    .aria-label = Where to choose from
shelf-computer =
    { PLATFORM() ->
        [macos] This Mac
       *[other] This computer
    }
shelf-paperless = Paperless
shelf-immich = Immich
shelf-seafile = Seafile
shelf-drop = Drop files here
shelf-drop-hint = or look through your folders
shelf-browse =
    .label = Browse…
shelf-recent = Recent downloads
shelf-drop-refused = Some files were left out. This site doesn’t accept them, or they’re folders.
shelf-details-hint = Pick a file to see it here.
shelf-nothing-picked = Nothing picked yet
shelf-tray =
    .aria-label = Picked files
shelf-remove =
    .title = Remove { $name }
    .aria-label = Remove { $name }
shelf-show-list =
    .title = Show as a list
    .aria-label = Show as a list
shelf-show-grid =
    .title = Show as a grid
    .aria-label = Show as a grid
shelf-search-computer =
    .placeholder = Search recent downloads
    .aria-label = Search recent downloads
shelf-search-paperless =
    .placeholder = Search your documents
    .aria-label = Search your documents
shelf-search-immich =
    .placeholder = Describe a photo, or type a file name
    .aria-label = Describe a photo, or type a file name
shelf-search-seafile =
    .placeholder = Search file names
    .aria-label = Search file names
shelf-loading = Loading…
shelf-nothing = Nothing found.
shelf-fetching = Getting { $name } ({ $number } of { $count })… { $percent }%
shelf-smaller =
    .title = Make it smaller
    .aria-label = Make it smaller
shelf-any-size = Full size
shelf-up-to = Up to { $size }
shelf-keep-location =
    .label = Keep photo location
shelf-cancel =
    .label = Cancel
shelf-attach =
    .label =
        { $count ->
            [0] Attach
            [one] Attach { $count } file
           *[other] Attach { $count } files
        }
shelf-too-big-title = Still too big
shelf-too-big-text =
    { $count ->
        [one] { $name } could only be brought down to { $size }. Attach it anyway?
       *[other] { $count } files are still over the size you chose. Attach them anyway?
    }
shelf-problem =
    { $reason ->
        [unreachable] The service couldn’t be reached. Check your connection and try again.
        [wrong-key] The service refused the key. Connect it again in Settings.
        [not-allowed] This key isn’t allowed to view or download files. Check its permissions.
        [too-large] This file is too large for the service that shrinks PDFs.
        [no-room] This computer doesn’t have enough free space for this file.
        [photo-unreadable] This photo or video’s location couldn’t be removed, so it wasn’t attached. Turn on “Keep photo location” to attach it as it is.
       *[unknown] Something went wrong. Try again.
    }

shelf-connect-title = Connect a service
shelf-connect-immich = In Immich, open Account Settings, then API Keys. Create a key with only asset.read, asset.view and asset.download.
shelf-connect-seafile = In Seafile, open a library’s menu, then Advanced, then API Token. Create a read-only token. Add one library at a time.
shelf-connect-stirling = In Stirling-PDF, open your account settings and copy your API key. It’s only used when you ask for a smaller PDF.
shelf-address =
    .label = Address
shelf-access-key =
    .label = Key
shelf-test-and-save =
    .label = Test and save
shelf-connect-problem =
    .message =
        { $reason ->
            [wrong-address] Enter an address that starts with https://.
            [no-key] Enter the key.
            [unreachable] Nothing answered at this address.
            [wrong-key] The service refused this key.
            [not-allowed] This key is missing a permission it needs.
           *[unknown] This doesn’t look like the right service, or something went wrong.
        }

shelf-group =
    .label = External Connections
    .description = Offers files from your own services when a website asks for an upload. Keys are stored encrypted on this device and never synced.
shelf-enabled =
    .label = Offer files from these when uploading
shelf-connected-service =
    .label = { $name }
    .description = { $address }
shelf-disconnected-service =
    .label = { $name }
    .description = Not connected
shelf-library =
    .label = Seafile: { $name }
    .description = { $address }
shelf-paperless-connected =
    .label = Paperless
    .description = Uses the connection in “Receipts and invoices”. Its key also needs permission to view documents.
shelf-connect-button =
    .label = Connect
shelf-add-library-button =
    .label = Add a library
shelf-disconnect-button =
    .label = Disconnect
