import { DATE_PARTS } from "moz-src:///browser/components/meliodaslook/NewTabClock.sys.mjs";

export const NEW_TAB_BRANCH = "meliodas.newTab.";
export const DESIGNS = ["tiles", "dock", "cards", "ring", "lists", "keys"];
export const CLOCK_PLACES = [
  "top-right",
  "top-left",
  "bottom-right",
  "bottom-left",
  "hidden",
];
export const CLOCK_HOURS = ["12", "24"];
export const NAME_LENGTH = 40;
export const MOST_SITES = 48;

const SITES_PREF = `${NEW_TAB_BRANCH}favourites`;
const USUAL_NAME = "Human";
const USUAL_DATE = {
  dateWeekday: "long",
  dateDay: "plain",
  dateMonth: "long",
  dateYear: "hidden",
  dateOrder: "day-month-year",
  dateSeparator: "space",
};

const readBool = name =>
  Services.prefs.getBoolPref(NEW_TAB_BRANCH + name, true);
const readText = name =>
  Services.prefs.getStringPref(NEW_TAB_BRANCH + name, "");

function readChoice(name, choices, usual) {
  const chosen = readText(name);
  return choices.includes(chosen) ? chosen : usual;
}

function isValidSite(site) {
  const texts = [site?.id, site?.url, site?.name, site?.group];
  return (
    texts.every(text => typeof text === "string") &&
    /^https?:\/\//.test(site.url) &&
    URL.canParse(site.url)
  );
}

export const NewTabSettings = {
  get hasSites() {
    return Services.prefs.prefHasUserValue(SITES_PREF);
  },

  get sites() {
    if (!this.hasSites) {
      return [];
    }
    try {
      return JSON.parse(readText("favourites"))
        .filter(isValidSite)
        .slice(0, MOST_SITES);
    } catch (error) {
      console.error("The favourite sites couldn't be read", error);
      return [];
    }
  },

  set sites(sites) {
    Services.prefs.setStringPref(SITES_PREF, JSON.stringify(sites));
  },

  get design() {
    return readChoice("design", DESIGNS, "tiles");
  },

  get greetingName() {
    return readText("greetingName").trim().slice(0, NAME_LENGTH) || USUAL_NAME;
  },

  get clock() {
    return {
      place: readChoice("clockPlace", CLOCK_PLACES, "top-right"),
      hours: readChoice("clockHours", CLOCK_HOURS, "12"),
      date: this.date,
    };
  },

  get date() {
    return Object.fromEntries(
      Object.entries(DATE_PARTS).map(([name, choices]) => [
        name,
        readChoice(name, choices, USUAL_DATE[name]),
      ])
    );
  },

  get page() {
    return {
      greetingName: this.greetingName,
      clock: this.clock,
      design: this.design,
      showsSites: readBool("showFavourites"),
      sites: this.sites,
      usesOptionKey: Services.appinfo.OS === "Darwin",
    };
  },
};
