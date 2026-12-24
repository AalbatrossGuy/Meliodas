-account-ledger-name = Login Journal

accounts-page-title = { -account-ledger-name }
accounts-menu-item =
    .label = { -account-ledger-name }

accounts-summary =
    { $count ->
        [one] { $count } account on this list.
       *[other] { $count } accounts on this list.
    }
accounts-unused-summary =
    { $count ->
        [0] All seen here in the last { $months } months.
        [one] { $count } not seen here for { $months } months.
       *[other] { $count } not seen here for { $months } months.
    }
accounts-encrypted = Encrypted on this device.
accounts-private-windows = Private windows are never recorded.

accounts-heading = { -account-ledger-name }
accounts-about = { -account-ledger-name } lists the sites you sign in to so you can find old accounts and close the ones you no longer need. New sign-ins are added as you browse and your passwords are never stored. Open an entry to sign out on this device, change the password or find out how to delete the account.
accounts-search =
    .placeholder = Search sites and names
    .aria-label = Search sites and names
accounts-filters =
    .aria-label = Which accounts to show
accounts-show-all = All
accounts-show-unused = Not seen lately

accounts-recording-off = Recording is off, so new sign-ins aren’t added. You can turn it on in Settings.
accounts-none-yet = No accounts yet. They appear here after you sign in to a site.
accounts-none-match = No accounts match.

accounts-method =
    { $method ->
        [password] Password
        [code] One-time code
        [provider] Sign in with { $provider }
        [passkey] Passkey
       *[unknown] Added from history
    }
accounts-last-seen = Last seen { $date }
accounts-not-seen-since = Not seen here since { $date }
accounts-dates = First sign-in seen { $first }. Last sign-in seen { $last }.
accounts-dates-unknown = No sign-in seen yet.
accounts-guide =
    { $difficulty ->
        [easy] Deleting this account is easy.
        [medium] Deleting this account takes a few extra steps.
        [hard] Deleting this account is hard. You may have to contact the company.
        [limited] Deleting this account is only possible in some places.
       *[impossible] This account can’t be deleted, according to JustDeleteMe.
    }

accounts-sign-out = Sign out on this device
accounts-change-password = Change password
accounts-delete = Delete account
accounts-remove = Remove from list
accounts-sign-out-title = Sign out of { $site }?
accounts-sign-out-text = This clears the cookies and data { $site } keeps in this browser. You stay signed in on other devices.

accounts-suggestions-heading = Add accounts you already have
accounts-suggestions-text = Looks for sign-in and account pages in your history. Nothing is added until you choose it.
accounts-find-suggestions = Look in my history
accounts-add-suggestions = Add selected
accounts-no-suggestions = No other sign-in pages found in your history.

accounts-footer = Dates show what this browser saw. Sign-ins in apps and other browsers don’t appear. Deletion links come from <a data-l10n-name="deletion-guides">JustDeleteMe</a>.

accounts-group =
    .label = { -account-ledger-name }
    .description = A private list of the sites you sign in to. Passwords are never stored.
accounts-record-toggle =
    .label = Record new sign-ins
accounts-unused-select =
    .label = Mark an account as unused after
accounts-unused-option =
    .label =
        { $months ->
            [one] { $months } month
           *[other] { $months } months
        }
accounts-open-button =
    .label = Open { -account-ledger-name }
accounts-clear-button =
    .label = Clear all
accounts-clear-title = Clear { -account-ledger-name }?
accounts-clear-text = This empties the list on all your synced devices. It doesn’t sign you out or delete any account.
