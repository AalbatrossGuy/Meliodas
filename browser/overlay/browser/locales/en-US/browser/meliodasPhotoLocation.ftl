photo-location-removed =
    { $count ->
        [one] Location removed from 1 photo
       *[other] Location removed from { $count } photos
    }
photo-location-kept =
    { $count ->
        [one] 1 photo still shows where it was taken
       *[other] { $count } photos still show where they were taken
    }
photo-location-kept-reason = The location couldn’t be removed.
photo-location-also-unchecked =
    { $count ->
        [one] 1 photo or video was sent as it is and may include one.
       *[other] { $count } photos or videos were sent as they are and may include one.
    }
photo-location-unchecked =
    { $count ->
        [one] 1 file may show where it was taken
       *[other] { $count } files may show where they were taken
    }
photo-location-unchecked-reason = Videos and some photo formats are sent as they are.
photo-location-send-originals = Send originals here
photo-location-remembered = Originals go to { $site } next time
photo-location-undo = Undo
photo-location-group =
    .label = Photo location
    .description = Removes where a photo was taken when you choose it for a website from your computer. Your files are not changed. Only JPEG photos are covered, and not folders, drag and drop or paste. Your connected home services always get the original.
photo-location-enabled =
    .label = Remove photo location before uploading
photo-location-original-site =
    .label = { $site }
    .description = Gets original photos
photo-location-no-sites =
    .label = No sites get original photos
photo-location-remove-button =
    .aria-label = Remove { $site }
    .title = Remove
