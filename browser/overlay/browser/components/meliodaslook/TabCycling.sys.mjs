import { listedTabs } from "moz-src:///browser/components/meliodaslook/TabListRows.sys.mjs";
import { tabLayout } from "moz-src:///browser/components/meliodaslook/TabLayout.sys.mjs";

function isTabKey(event) {
  return (
    event.key === "Tab" && event.ctrlKey && !event.altKey && !event.metaKey
  );
}

export class TabCycling {
  constructor(window, tabList) {
    this.window = window;
    this.tabList = tabList;
    for (const type of ["keydown", "keyup", "blur"]) {
      window.addEventListener(type, this, {
        capture: true,
        mozSystemGroup: type === "keydown",
      });
    }
  }

  handleEvent(event) {
    if (event.type === "keydown") {
      this.#onKeyDown(event);
    } else if (event.type === "keyup" && event.key === "Control") {
      this.tabList.finishCycle();
    } else if (event.type === "blur" && event.target === this.window) {
      this.tabList.finishCycle();
    }
  }

  #onKeyDown(event) {
    if (!isTabKey(event) || tabLayout() !== "list") {
      return;
    }
    if (listedTabs(this.window.gBrowser).length < 2) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    this.tabList.cycle(event.shiftKey ? -1 : 1);
  }
}
