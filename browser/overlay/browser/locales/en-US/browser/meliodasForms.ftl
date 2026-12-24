forms-put-back-menu-item = Put typed text back
forms-draft-question = Put back what you typed?
    .detail =
        { $when ->
            [today] { $count } characters from earlier today
            [yesterday] { $count } characters from yesterday
           *[day] { $count } characters from { $day }
        }
forms-put-back = Put back
forms-forget = Forget

forms-hidden-field = This page won’t send
    .detail = A required field is hidden: “{ $name }”.
forms-hidden-unnamed = This page won’t send
    .detail = A required field is hidden.
forms-robot-check = Finish the “I’m not a robot” check first
forms-show-where = Show where

forms-cut = Only { $kept } of { $total } characters fit in this box
forms-cut-password = Only { $kept } of { $total } characters fit in this box
    .detail = A longer password would be saved wrong.

forms-paste-blocked = Paste anyway?
    .detail = This site blocks pasting here.
forms-paste-anyway = Paste anyway

forms-group =
    .label = Forms
    .description = Help with forms on web pages. Everything stays on this device.
forms-setting-draft-net =
    .label = Offer typed text back
    .description = Remembers longer text you type until you close Meliodas, so you can put it back if a page loses it. Never passwords, card numbers, codes, searches or private windows.
forms-setting-keep-drafts =
    .label = Keep drafts after closing Meliodas
    .description = Saves them encrypted on this device for seven days.
forms-setting-why-wont-send =
    .label = Explain why a form won’t send
    .description = Tells you when a hidden required field blocks it.
forms-setting-cut-off =
    .label = Warn when text is cut off
    .description = Tells you when a box keeps only part of what was pasted or filled in.
forms-setting-paste-anyway =
    .label = Offer to paste where a site blocks it
    .description = Reads the clipboard only when you choose Paste anyway.
