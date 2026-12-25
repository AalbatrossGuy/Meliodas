import {
  NEW_TAB_BRANCH,
  NewTabSettings,
} from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";

const PAGES = ["about:newtab", "about:home"];
const DIGIT = /^Digit([1-9])$/;
const OLD_LOGO_FILE = "meliodas-newtab-picture.png";
const OLD_LOGO_PREF = `${NEW_TAB_BRANCH}pictureVersion`;
const OLD_PREFS = [
  "pictureVersion",
  "showLogo",
  "logoSize",
  "showTitle",
  "title",
  "showSubtitle",
  "subtitle",
  "dateStyle",
];
const IS_MAC = Services.appinfo.OS === "Darwin";

function pressedNumber({ code, altKey, ctrlKey, metaKey, shiftKey }) {
  const hasKeys = altKey && ctrlKey !== IS_MAC && !metaKey && !shiftKey;
  return hasKeys ? Number(DIGIT.exec(code)?.[1] ?? 0) : 0;
}

function siteForKey(event, { gBrowser, gURLBar }) {
  const number = pressedNumber(event);
  const isWaiting =
    number &&
    !gURLBar.value &&
    PAGES.includes(gBrowser.currentURI.specIgnoringRef);
  if (!isWaiting) {
    return null;
  }
  const { design, showsSites, sites } = NewTabSettings.page;
  return design === "keys" && showsSites ? sites[number - 1] : null;
}

export function followNewTabKeys(window) {
  window.addEventListener(
    "keydown",
    event => {
      const site = siteForKey(event, window);
      if (site) {
        event.preventDefault();
        event.stopPropagation();
        window.openTrustedLinkIn(site.url, "current");
      }
    },
    true
  );
}

function forgetOldLogo() {
  const hasOwnLogo = Services.prefs.prefHasUserValue(OLD_LOGO_PREF);
  for (const name of OLD_PREFS) {
    Services.prefs.clearUserPref(NEW_TAB_BRANCH + name);
  }
  if (hasOwnLogo) {
    const path = PathUtils.join(PathUtils.profileDir, OLD_LOGO_FILE);
    IOUtils.remove(path, { ignoreAbsent: true }).catch(console.error);
  }
}

export function registerNewTabPage() {
  forgetOldLogo();
  ChromeUtils.registerWindowActor("NewTabPage", {
    parent: {
      esModuleURI:
        "moz-src:///browser/components/meliodaslook/NewTabPageParent.sys.mjs",
    },
    child: {
      esModuleURI:
        "moz-src:///browser/components/meliodaslook/NewTabPageChild.sys.mjs",
      events: {
        DOMContentLoaded: {},
        pageshow: {},
        scroll: { capture: true, passive: true },
      },
    },
    matches: ["about:newtab*", "about:home*", "about:privatebrowsing*"],
    remoteTypes: ["parent", "privilegedabout"],
  });
}
