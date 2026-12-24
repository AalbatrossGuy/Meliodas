import {
  ADDED_ROWS,
  LEADING_MORE_ROWS,
  PRIMARY_GROUPS,
  SHORTCUT_KEYS,
} from "moz-src:///browser/components/meliodaslook/MainMenuRows.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  MainMenuSearch:
    "moz-src:///browser/components/meliodaslook/MainMenuSearch.sys.mjs",
  MenuPageMotion:
    "moz-src:///browser/components/meliodaslook/MenuPageMotion.sys.mjs",
  PasswordChoice:
    "moz-src:///browser/components/meliodastools/PasswordChoice.sys.mjs",
});

const REPLACED_ROWS = ["appMenu-passwords-button"];
const BANNER_ROWS = [
  "appMenu-addon-banners",
  "appMenu-update-banner",
  "appMenu-menu-message",
];

class MainMenu {
  #window;
  #view;
  #body;
  #search;
  #more;
  #back;
  #motion;

  constructor(window) {
    this.#window = window;
    this.#view = window.PanelMultiView.getViewNode(
      window.document,
      "appMenu-mainView"
    );
    this.#body = this.#view.querySelector(".panel-subview-body");
  }

  arrange() {
    this.#addRows();
    this.#more = this.#navigationRow("appMenu-meliodas-more", "menu-more");
    this.#back = this.#navigationRow("appMenu-meliodas-back", "menu-back");
    this.#search = new lazy.MainMenuSearch(this.#window, this.#view);
    this.#motion = new lazy.MenuPageMotion(this.#view);
    this.#order();
    this.#more.addEventListener("command", () => this.#showPage("more"));
    this.#back.addEventListener("command", () => this.#showPage("main"));
    this.#view.addEventListener("ViewShowing", event => this.#reset(event));
  }

  #find(id) {
    return this.#view.querySelector(`#${id}`);
  }

  #button(id, l10nId) {
    const button = this.#window.document.createXULElement("toolbarbutton");
    button.id = id;
    button.className = "subviewbutton";
    button.setAttribute("data-l10n-id", l10nId);
    return button;
  }

  #navigationRow(id, l10nId) {
    const button = this.#button(id, l10nId);
    button.setAttribute("closemenu", "none");
    return button;
  }

  #addRows() {
    for (const { id, l10nId, key, run } of ADDED_ROWS) {
      const button = this.#button(id, l10nId);
      if (key) {
        button.setAttribute("key", key);
      }
      button.addEventListener("command", () => run(this.#window));
      this.#body.append(button);
    }
    for (const [id, key] of Object.entries(SHORTCUT_KEYS)) {
      const row = this.#find(id);
      row.setAttribute("key", key);
      row.classList.remove("subviewbutton-nav");
    }
  }

  #primarySeparator() {
    const separator = this.#window.document.createXULElement("toolbarseparator");
    separator.classList.add("meliodas-menu-primary");
    return separator;
  }

  #primaryRows() {
    const rows = [];
    for (const group of PRIMARY_GROUPS) {
      for (const id of group) {
        const row = this.#find(id);
        row.classList.add("meliodas-menu-primary");
        rows.push(row);
      }
      rows.push(this.#primarySeparator());
    }
    this.#more.classList.add("meliodas-menu-primary", "subviewbutton-nav");
    return [...rows, this.#more];
  }

  #order() {
    for (const id of REPLACED_ROWS) {
      this.#find(id).remove();
    }
    const banners = BANNER_ROWS.map(id => this.#find(id)).filter(Boolean);
    const primary = this.#primaryRows();
    const leading = LEADING_MORE_ROWS.map(id => this.#find(id));
    const placed = new Set([...banners, ...primary, ...leading]);
    const rest = [...this.#body.children].filter(row => !placed.has(row));
    this.#body.append(
      this.#search.element,
      ...banners,
      ...primary,
      this.#back,
      ...leading,
      ...rest
    );
  }

  #showPage(page) {
    const isForward = page === "more";
    this.#motion
      .change(isForward, () => this.#view.setAttribute("meliodas-page", page))
      .catch(console.error);
    const target = isForward ? this.#back : this.#more;
    target.setAttribute("tabindex", "-1");
    target.focus();
  }

  #reset(event) {
    if (event.target !== this.#view) {
      return;
    }
    this.#motion.stop();
    this.#view.setAttribute("meliodas-page", "main");
    this.#search.clear();
    this.#find("appMenu-meliodas-boar-button").hidden = !lazy.PasswordChoice.canOpen();
  }
}

export const MainMenuSetup = {
  setUpWindow(window) {
    if (!window.toolbar.visible) {
      return;
    }
    window.MozXULElement.insertFTLIfNeeded("browser/meliodasMenu.ftl");
    new MainMenu(window).arrange();
  },
};
