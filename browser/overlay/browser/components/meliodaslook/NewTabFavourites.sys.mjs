import {
  MOST_SITES,
  NewTabSettings,
} from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  NewTabUtils: "resource://gre/modules/NewTabUtils.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const LONGEST_TEXT = 60;
const LONGEST_ADDRESS = 2000;
const ICON_SIZE = 64;
const ID_LENGTH = 8;

function cleanText(text) {
  return String(text ?? "").trim().slice(0, LONGEST_TEXT);
}

function cleanAddress(typed) {
  const text = String(typed ?? "").trim();
  const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(text);
  const url = URL.parse(hasScheme ? text : `https://${text}`);
  const isWebSite = ["http:", "https:"].includes(url?.protocol);
  return isWebSite && url.href.length <= LONGEST_ADDRESS ? url.href : null;
}

function nameFrom(address) {
  const [first] = new URL(address).hostname.replace(/^www\./, "").split(".");
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function siteFrom({ address, name, group }) {
  const url = cleanAddress(address);
  return url
    ? { url, name: cleanText(name) || nameFrom(url), group: cleanText(group) }
    : null;
}

function withId(site) {
  const id = Services.uuid.generateUUID().toString().slice(1, 1 + ID_LENGTH);
  return { id, ...site };
}

async function iconOf({ url }) {
  const icon = await lazy.PlacesUtils.favicons
    .getFaviconForPage(Services.io.newURI(url), ICON_SIZE)
    .catch(() => null);
  return icon?.dataURI?.spec ?? "";
}

export const NewTabFavourites = {
  bringPinnedSites() {
    if (NewTabSettings.hasSites) {
      return;
    }
    NewTabSettings.sites = lazy.NewTabUtils.pinnedLinks.links
      .filter(Boolean)
      .map(({ url, label }) => siteFrom({ address: url, name: label }))
      .filter(Boolean)
      .slice(0, MOST_SITES)
      .map(withId);
  },

  async readIcons() {
    const { sites } = NewTabSettings;
    const icons = await Promise.all(sites.map(iconOf));
    return Object.fromEntries(sites.map(({ id }, index) => [id, icons[index]]));
  },

  add(details) {
    const site = siteFrom(details);
    const { sites } = NewTabSettings;
    if (!site || sites.length >= MOST_SITES) {
      return false;
    }
    NewTabSettings.sites = [...sites, withId(site)];
    return true;
  },

  edit({ id, ...details }) {
    const changed = siteFrom(details);
    if (!changed) {
      return false;
    }
    NewTabSettings.sites = NewTabSettings.sites.map(site =>
      site.id === id ? { id, ...changed } : site
    );
    return true;
  },

  remove({ id }) {
    NewTabSettings.sites = NewTabSettings.sites.filter(
      site => site.id !== id
    );
  },

  place({ id, targetId, joinsGroup }) {
    const { sites } = NewTabSettings;
    const site = sites.find(each => each.id === id);
    const target = sites.find(each => each.id === targetId);
    if (!site || !target || site === target) {
      return;
    }
    const position = sites.indexOf(target);
    const others = sites.filter(each => each !== site);
    const group = joinsGroup ? target.group : site.group;
    NewTabSettings.sites = others.toSpliced(position, 0, { ...site, group });
  },
};
