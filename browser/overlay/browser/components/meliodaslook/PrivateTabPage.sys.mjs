import { NewTabClock } from "moz-src:///browser/components/meliodaslook/NewTabClock.sys.mjs";

const RESOURCE = "browser/meliodasNewTab.ftl";

export class PrivateTabPage {
  #clock;

  constructor(document) {
    const l10n = new Localization([RESOURCE], true);
    this.#clock = new NewTabClock(document, (id, args) =>
      l10n.formatValueSync(id, args)
    );
    const top = document.createElement("div");
    top.id = "meliodas-new-tab-top";
    top.append(this.#clock.greeting);
    document.querySelector(".showPrivate.container").prepend(top);
  }

  show(shown) {
    this.#clock.show(shown);
  }
}
