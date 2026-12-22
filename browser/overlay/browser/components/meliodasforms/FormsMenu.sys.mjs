import { formsText } from "moz-src:///browser/components/meliodasforms/FormsNotes.sys.mjs";
import { DraftStore } from "moz-src:///browser/components/meliodasforms/DraftStore.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
});

const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const ITEM_ID = "context-meliodas-put-text-back";
const targets = new WeakMap();

export const FormsMenu = {
  init() {
    Services.obs.addObserver(this, WINDOW_READY_TOPIC);
    for (const win of lazy.BrowserWindowTracker.orderedWindows) {
      this.addItem(win);
    }
  },

  observe(win) {
    this.addItem(win);
  },

  setTarget(browser, target) {
    if (target) {
      targets.set(browser, target);
    } else {
      targets.delete(browser);
    }
  },

  addItem(win) {
    const { document } = win;
    const menu = document.getElementById("contentAreaContextMenu");
    if (!menu || document.getElementById(ITEM_ID)) {
      return;
    }
    const item = document.createXULElement("menuitem");
    item.id = ITEM_ID;
    item.hidden = true;
    item.setAttribute("label", formsText("forms-put-back-menu-item"));
    item.addEventListener("command", () =>
      targets.get(win.gBrowser.selectedBrowser)?.putBack()
    );
    document.getElementById("context-undo").before(item);
    menu.addEventListener("popupshowing", event => {
      if (event.target !== menu) {
        return;
      }
      const target = targets.get(win.gBrowser.selectedBrowser);
      item.hidden =
        !win.gContextMenu?.onTextInput ||
        !target ||
        !DraftStore.peek(target.key);
    });
  },
};
