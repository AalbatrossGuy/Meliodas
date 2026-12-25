import { openNewTabPage } from "moz-src:///browser/components/meliodaslook/NewTabFocus.sys.mjs";

function tellPage(page, isCovered) {
  if (page?.isCurrentGlobal && !page.isClosed) {
    page.getActor("NewTabPage").sendAsyncMessage("NewTab:Cover", isCovered);
  }
}

export class SearchPageFade {
  #window;
  #coveredPage = null;

  constructor(window) {
    this.#window = window;
  }

  follow(isPopupOpen) {
    const page = isPopupOpen ? openNewTabPage(this.#window) : null;
    if (page === this.#coveredPage) {
      return;
    }
    tellPage(this.#coveredPage, false);
    tellPage(page, true);
    this.#coveredPage = page;
  }
}
