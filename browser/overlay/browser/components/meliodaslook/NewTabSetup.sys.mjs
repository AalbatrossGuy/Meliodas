import { NewTabSettings } from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";

const PAGES = ["about:newtab", "about:home"];
const DIGIT = /^Digit([1-9])$/;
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

export function registerNewTabPage() {
  ChromeUtils.registerWindowActor("NewTabPage", {
    parent: {
      esModuleURI:
        "moz-src:///browser/components/meliodaslook/NewTabPageParent.sys.mjs",
    },
    child: {
      esModuleURI:
        "moz-src:///browser/components/meliodaslook/NewTabPageChild.sys.mjs",
      events: { DOMContentLoaded: {} },
    },
    matches: ["about:newtab*", "about:home*"],
    remoteTypes: ["parent", "privilegedabout"],
  });
}
