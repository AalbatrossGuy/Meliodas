search-suggestion =
    { $reason ->
        [exit] Lower { $site } in your search results?
        [skip] Lower { $site } in your search results?
        [reach] Raise { $site } in your search results?
       *[recheck] Keep { $site } lowered in your search results?
    }
    .detail =
        { $reason ->
            [exit] You often leave it quickly.
            [skip] You usually skip it.
            [reach] You often scroll down to it.
           *[recheck] You lowered it six months ago.
        }
search-lower = Lower
search-raise = Raise
search-never = Never suggest this site
search-keep-lowered = Keep it lowered
search-stop-lowering = Stop lowering

search-show-hidden =
    { $count ->
        [one] Show { $count } hidden result
       *[other] Show { $count } hidden results
    }

search-menu = Results from { $site }
search-menu-raise = Raise
search-menu-lower = Lower
search-menu-hide = Hide
search-menu-reset = Normal

search-tuning-group =
    .label = Search result order
    .description = Learns on this device which sites you leave, skip or stay on in your own search, and asks before changing anything. You can also right-click a result.
search-suggest-toggle =
    .label = Suggest sites to raise or lower
search-rule-raised =
    .label = { $site }
    .description = Raised
search-rule-lowered =
    .label = { $site }
    .description = Lowered
search-rule-hidden =
    .label = { $site }
    .description = Hidden
search-rule-reset =
    .title = Back to normal
search-forget-button =
    .label = Forget what it learned
