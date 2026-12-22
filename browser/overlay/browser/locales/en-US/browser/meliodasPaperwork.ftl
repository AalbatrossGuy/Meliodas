paperwork-menu-item =
    .label = Save to Paperless

paperwork-offer =
    { $kind ->
        [invoice] This looks like an invoice. Save it to Paperless?
       *[receipt] This looks like a receipt. Save it to Paperless?
    }
paperwork-save = Save
paperwork-not-now = Not now
paperwork-never = Never on this site
paperwork-filed = Saved to Paperless.
paperwork-sent = Sent to Paperless. It’s still being processed there.
paperwork-not-a-page = This page can’t be saved to Paperless.

paperwork-form-title = Save to Paperless
paperwork-shop =
    .label = Shop
paperwork-number =
    .label = Order or invoice number
paperwork-date =
    .label = Date
    .placeholder = 2026-12-31
paperwork-amount =
    .label = Total
    .placeholder = 0.00
paperwork-currency =
    .label = Currency
    .placeholder = INR
paperwork-kind =
    .label = Tag
paperwork-kind-receipt =
    .label = receipt
paperwork-kind-invoice =
    .label = invoice
paperwork-cancel = Cancel
paperwork-save-to-disk = Save to this computer
paperwork-file = File it
paperwork-filing = Filing…
paperwork-try-again = Try again
paperwork-seller-pdf = This page links to the seller’s own PDF, which is usually better for tax than a saved page.
paperwork-open-pdf = Open the seller’s PDF
paperwork-card-warning =
    .message = This shows a full card number. It would be readable in Paperless.
paperwork-incomplete-warning =
    .message = The saved page is missing the order number, because this site hides details when printing. Use the seller’s PDF if there is one.
paperwork-filed-warning =
    .message = You already saved this one to Paperless.

paperwork-failure =
    .message =
        { $reason ->
            [unreachable] Paperless can’t be reached. Check the address and that it’s running.
            [wrong-key] Paperless didn’t accept the access key.
            [not-allowed] This Paperless user isn’t allowed to do that. Check its permissions.
            [too-large] The file is too large for your Paperless server.
            [not-paperless] That address didn’t answer like Paperless.
            [not-accepted] Paperless couldn’t process the file. Its task list says why.
            [wrong-address] Enter an address that starts with https.
            [no-key] Enter an access key.
            [wrong-date] Write the date like 2026-12-31.
            [wrong-amount] Write the total like 1060.82.
            [wrong-currency] Use a three-letter currency code, such as INR.
            [disk] The file couldn’t be saved here.
           *[unknown] Something went wrong. Try again.
        }

paperwork-connect-title = Connect to Paperless
paperwork-connect-text = The access key is stored encrypted on this computer and never synced. Meliodas adds the tags “receipt” and “invoice” and the fields “Number” and “Total” to Paperless if they don’t exist.
paperwork-address =
    .label = Paperless address
    .placeholder = https://paperless.example.com
paperwork-access-key =
    .label = Access key
    .description = In Paperless, open My Profile and copy the API auth token.
paperwork-test-and-save = Test and save

paperwork-group =
    .label = Receipts and invoices
    .description = Offers to save receipts and invoices to Paperless. Pages are checked on this computer, and nothing is sent until you choose to save.
paperwork-enabled =
    .label = Offer to save receipts and invoices
paperwork-connect-button =
    .label = Connect to Paperless
paperwork-connected-button =
    .label = Connected to Paperless
    .description = { $address }
paperwork-ask-again =
    .label = Ask again on all sites
paperwork-disconnect =
    .label = Disconnect
