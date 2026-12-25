const VERTICAL_TABS_PREF = "sidebar.verticalTabs";
const SHOWS_PREF = "meliodas.sidebar.shows";
const OPENS_PREF = "meliodas.sidebar.opens";
const BUTTON_PREF = "meliodas.sidebar.peekButton";
const OLD_HIDING_PREF = "meliodas.sidebar.autoHide";
const BUTTONS = ["strip", "edge", "round", "grip", "corner", "icons"];

export const SIDEBAR_PREFS = [
  VERTICAL_TABS_PREF,
  SHOWS_PREF,
  OPENS_PREF,
  BUTTON_PREF,
];

export function hasVerticalTabs() {
  return Services.prefs.getBoolPref(VERTICAL_TABS_PREF, false);
}

function chosenShows() {
  return hasVerticalTabs()
    ? Services.prefs.getStringPref(SHOWS_PREF, "always")
    : "always";
}

export function sidebarChoices(shows = chosenShows()) {
  if (shows === "hidden") {
    return { shows, opens: "over", button: null };
  }
  if (shows !== "peek") {
    return { shows: "always", opens: null, button: null };
  }
  const opens = Services.prefs.getStringPref(OPENS_PREF, "beside");
  const button = Services.prefs.getStringPref(BUTTON_PREF, "strip");
  return {
    shows,
    opens: opens === "over" ? opens : "beside",
    button: BUTTONS.includes(button) ? button : "strip",
  };
}

export function moveOldChoice() {
  if (Services.prefs.getBoolPref(OLD_HIDING_PREF, false)) {
    Services.prefs.setStringPref(SHOWS_PREF, "hidden");
  }
  Services.prefs.clearUserPref(OLD_HIDING_PREF);
}
