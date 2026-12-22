-leak-guard-name = Leak Guard

leak-guard-value =
    { $scrambled ->
        [true]
            { $kind ->
                [email] scrambled email
                [phone] scrambled phone number
               *[other] scrambled details
            }
       *[false]
            { $kind ->
                [email] email
                [phone] phone number
                [password] password
                [card] card number
               *[other] details
            }
    }
leak-guard-question = { -leak-guard-name } stopped this page from sending your { $value } to { $company }. If the page stops working, allow it and try again.
leak-guard-keep-blocking = Keep blocking
leak-guard-allow = Allow here

leak-guard-panel-title = { -leak-guard-name } stopped
leak-guard-panel-row = { $company }: { $values }
leak-guard-panel-more =
    { $count ->
        [one] and { $count } more company
       *[other] and { $count } more companies
    }

leak-guard-fix = { -leak-guard-name } for { $company }
leak-guard-all-fixes = { -leak-guard-name }

leak-guard-group =
    .label = { -leak-guard-name }
    .description = Stops pages from sending what you type to other companies. { -leak-guard-name } checks it on this device and keeps no record of it.
leak-guard-block-scrambled =
    .label = Block scrambled copies
    .description = Stops scrambled copies of your email and phone number, which advertisers use to recognise you.
leak-guard-block-readable =
    .label = Block readable copies
    .description = Stops your email, phone number and password until you submit the form, and your card number at any time. Known payment and sign-in services still work.
