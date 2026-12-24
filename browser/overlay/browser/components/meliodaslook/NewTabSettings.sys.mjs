export const NEW_TAB_BRANCH = "meliodas.newTab.";
export const DESIGNS = ["tiles", "dock", "cards", "ring", "lists", "keys"];
export const LOGO_SIZES = ["small", "medium", "large"];
export const TITLE_LENGTH = 40;
export const SUBTITLE_LENGTH = 80;
export const MOST_SITES = 48;

const SITES_PREF = `${NEW_TAB_BRANCH}favourites`;
const PICTURE_PREF = `${NEW_TAB_BRANCH}pictureVersion`;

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

  get pictureVersion() {
    return Services.prefs.getIntPref(PICTURE_PREF, 0);
  },

  set pictureVersion(version) {
    Services.prefs.setIntPref(PICTURE_PREF, version);
  },

  get design() {
    return readChoice("design", DESIGNS, "tiles");
  },

  get header() {
    if (!readBool("showLogo")) {
      return null;
    }
    return {
      size: readChoice("logoSize", LOGO_SIZES, "large"),
      hasOwnPicture: this.pictureVersion > 0,
      title: readBool("showTitle")
        ? readText("title").slice(0, TITLE_LENGTH)
        : "",
      subtitle: readBool("showSubtitle")
        ? readText("subtitle").slice(0, SUBTITLE_LENGTH)
        : "",
    };
  },

  get page() {
    return {
      header: this.header,
      design: this.design,
      showsSites: readBool("showFavourites"),
      sites: this.sites,
      usesOptionKey: Services.appinfo.OS === "Darwin",
    };
  },
};
