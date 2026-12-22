import {
  TAB_TOO_LARGE,
  captureTab,
} from "moz-src:///browser/components/meliodasparking/TabCapture.sys.mjs";
import {
  containerNameOf,
  openParkedTab,
} from "moz-src:///browser/components/meliodasparking/ParkedTabOpener.sys.mjs";
import { ParkedSignIn } from "moz-src:///browser/components/meliodasparking/ParkedSignIn.sys.mjs";
import { ParkedTabs } from "moz-src:///browser/components/meliodasparking/ParkedTabs.sys.mjs";
import {
  ParkingBars,
  openParkedTabs,
  parkingText,
} from "moz-src:///browser/components/meliodasparking/ParkingBars.sys.mjs";
import { ParkingEngine } from "moz-src:///browser/components/meliodassync/ParkingEngine.sys.mjs";
import { ParkingReminders } from "moz-src:///browser/components/meliodasparking/ParkingReminders.sys.mjs";
import { SyncScheduler } from "moz-src:///browser/components/meliodassync/SyncScheduler.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  PanelMultiView:
    "moz-src:///browser/components/customizableui/PanelMultiView.sys.mjs",
  PrivateBrowsingUtils: "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
});

const ACTOR_NAME = "ParkedPage";
const DIALOG = "chrome://browser/content/meliodasparking/parkTab.html";
const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const FORGET_SITE_TOPIC = "meliodas-forget-site";
const APP_MENU_ITEMS = [
  "appMenu-meliodas-park-tab-button",
  "appMenu-meliodas-parked-tabs-button",
];
const CONTEXT_ITEM_ID = "context-meliodas-park-tab";
const SIGN_IN_LIFETIME_MS = 24 * 60 * 60 * 1000;
const SYNC_DELAY_MS = 500;
const KEPT_MESSAGES = {
  failed: "parking-still-parked",
  "other-page": "parking-other-page",
  incomplete: "parking-incomplete",
};

function canPark(browser) {
  const { currentURI } = browser;
  return (
    (currentURI.schemeIs("http") || currentURI.schemeIs("https")) &&
    !lazy.PrivateBrowsingUtils.isBrowserPrivate(browser)
  );
}

function tabReady(tab) {
  return tab.hasAttribute("pending")
    ? new Promise(resolve =>
        tab.addEventListener("SSTabRestored", resolve, { once: true })
      )
    : Promise.resolve();
}

function closeTab(win, tab) {
  const { gBrowser } = win;
  if (gBrowser.tabs.length === 1) {
    gBrowser.addTrustedTab(win.BROWSER_NEW_TAB_URL);
  }
  gBrowser.removeTab(tab, { skipPermitUnload: true });
}

export const TabParking = {
  busyTabs: new WeakSet(),
  openingIds: new Set(),

  init() {
    ChromeUtils.registerWindowActor(ACTOR_NAME, {
      allFrames: true,
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodasparking/ParkedPageChild.sys.mjs",
      },
      matches: ["http://*/*", "https://*/*"],
      safeForUntrustedWebProcess: true,
    });
    ParkingReminders.init({
      openTab: (win, id) => this.open(win, id),
      onChange: () => this.syncSoon(),
    });
    Services.obs.addObserver(this, WINDOW_READY_TOPIC);
    Services.obs.addObserver(this, FORGET_SITE_TOPIC);
  },

  observe(subject, topic, message) {
    if (topic === FORGET_SITE_TOPIC) {
      ParkedTabs.removeSite(message)
        .then(() => this.syncSoon())
        .catch(console.error);
      return;
    }
    this.addContextItem(subject);
    this.hideMenuItemsWhenPrivate(subject);
    ParkedTabs.init()
      .then(() => ParkingReminders.check())
      .catch(console.error);
  },

  hideMenuItemsWhenPrivate(win) {
    for (const id of APP_MENU_ITEMS) {
      const item = lazy.PanelMultiView.getViewNode(win.document, id);
      if (item) {
        item.hidden = lazy.PrivateBrowsingUtils.isWindowPrivate(win);
      }
    }
  },

  addContextItem(win) {
    const { document } = win;
    const item = document.createXULElement("menuitem");
    item.id = CONTEXT_ITEM_ID;
    item.setAttribute("label", parkingText("parking-park"));
    item.addEventListener("command", () =>
      this.park(win, win.TabContextMenu.contextTab).catch(console.error)
    );
    document.getElementById("context_unloadTab").after(item);
    const menu = document.getElementById("tabContextMenu");
    menu.addEventListener("popupshowing", event => {
      const { contextTab } = win.TabContextMenu;
      if (event.target === menu) {
        item.hidden = !contextTab || !canPark(contextTab.linkedBrowser);
      }
    });
  },

  syncSoon() {
    SyncScheduler.syncSoon(SYNC_DELAY_MS);
  },

  showList(win) {
    openParkedTabs(win);
  },

  parkCurrent(win) {
    return this.park(win, win.gBrowser.selectedTab);
  },

  async park(win, tab) {
    const browser = tab.linkedBrowser;
    if (this.busyTabs.has(tab)) {
      return;
    }
    if (!canPark(browser)) {
      await ParkingBars.showProblem(win, "parking-not-a-page");
      return;
    }
    if (!(await ParkingEngine.isReady())) {
      await ParkingBars.showNeedsSync(win);
      return;
    }
    this.busyTabs.add(tab);
    try {
      const ready = tabReady(tab);
      win.gBrowser.selectedTab = tab;
      await ready;
      const { losses } = await captureTab(tab);
      await this.confirm(win, tab, losses);
    } catch (error) {
      console.error("Parking the tab failed", error);
      await ParkingBars.showProblem(
        win,
        error.message === TAB_TOO_LARGE ? "parking-too-large" : "parking-failed"
      );
    } finally {
      this.busyTabs.delete(tab);
    }
  },

  async confirm(win, tab, losses) {
    const browser = tab.linkedBrowser;
    const request = {
      site: Services.eTLD.getSchemelessSite(browser.currentURI),
      losses,
      canTakeSignIn: ParkedSignIn.isOffered(browser),
      isParked: false,
      save: async choices => {
        await this.store(tab, choices);
        request.isParked = true;
      },
    };
    await win.gBrowser.getTabDialogBox(browser).open(
      DIALOG,
      { features: "resizable=no", keepOpenSameOriginNav: false },
      request
    ).closedPromise;
    if (request.isParked) {
      closeTab(win, tab);
      await ParkingBars.showParked(win);
    }
  },

  async store(tab, { note, remindAt, takesSignIn }) {
    const browser = tab.linkedBrowser;
    const { currentURI } = browser;
    const { contents } = await captureTab(tab);
    const signIn = takesSignIn ? await ParkedSignIn.read(browser) : null;
    const parked = {
      id: Services.uuid.generateUUID().toString().slice(1, -1),
      address: currentURI.spec,
      site: Services.eTLD.getSchemelessSite(currentURI),
      title: browser.contentTitle || currentURI.displaySpec,
      note,
      deviceId: SyncSettings.deviceId,
      deviceName: SyncSettings.deviceName,
      parkedAt: Date.now(),
      remindAt,
      signInExpiresAt: signIn ? Date.now() + SIGN_IN_LIFETIME_MS : 0,
      containerName: containerNameOf(tab),
    };
    await ParkedTabs.init();
    try {
      await ParkingEngine.store(parked, contents, signIn);
    } catch (error) {
      ParkingEngine.discard(parked.id).catch(() => null);
      throw error;
    }
  },

  async open(win, id) {
    if (this.openingIds.has(id)) {
      return;
    }
    this.openingIds.add(id);
    try {
      const { result, isSignInComplete } = await openParkedTab(win, id);
      if (result === "restored") {
        await this.remove(id);
      } else {
        await ParkingBars.showProblem(win, KEPT_MESSAGES[result]);
      }
      if (!isSignInComplete) {
        await ParkingBars.showProblem(win, "parking-sign-in-incomplete");
      }
    } catch (error) {
      console.error("Opening the parked tab failed", error);
      await ParkingBars.showProblem(win, "parking-open-failed");
    } finally {
      this.openingIds.delete(id);
    }
  },

  async change(id, changes) {
    await ParkedTabs.change(id, changes);
    this.syncSoon();
  },

  async remove(id) {
    await ParkedTabs.remove(id);
    this.syncSoon();
  },
};
