import { BuiltInTools } from "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs";

const DARK = "theme_dark";
const LIGHT = "theme_light";
const VAULT_TITLE = "app-vault popup-header h1";
const FIRST_TAB = "bit-bottom-navigation li:first-child > button";
const LOGO = "popup-header bit-svg[role='img']";
const WELCOME_TEXTS =
  ":is(app-welcome-page, app-intro-carousel) :is(h1, h2, p):not(.melpass-credit)";
const PAGE_ENDS = [
  "bit-bottom-navigation > footer",
  "bit-landing-footer > footer",
  "app-welcome-page [data-testid='popup-layout-scroll-region'] > div",
].join(", ");

export class MelPassPageChild extends JSWindowActorChild {
  handleEvent({ type }) {
    const { host, protocol } = this.contentWindow.location;
    const tool = BuiltInTools.passwordTool;
    if (
      !tool.hasOwnLook ||
      protocol !== "moz-extension:" ||
      WebExtensionPolicy.getByHostname(host)?.id !== tool.extensionId
    ) {
      return;
    }
    if (type === "DOMWindowCreated") {
      this.loadStylesheets(tool);
      return;
    }
    this.ownName = tool.name;
    this.realName = tool.realName;
    this.credit = new Localization(
      ["browser/meliodasHawk.ftl"],
      true
    ).formatValueSync("hawk-credit", { tool: tool.realName });
    this.followWindowColors();
    this.keepOwnNames();
  }

  loadStylesheets({ extensionId }) {
    const { windowUtils } = this.contentWindow;
    for (const sheet of BuiltInTools.pageStylesheets(extensionId)) {
      windowUtils.loadSheetUsingURIString(sheet, windowUtils.AUTHOR_SHEET);
    }
  }

  followWindowColors() {
    const { contentWindow } = this;
    const { classList } = contentWindow.document.documentElement;
    const isDark = contentWindow.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const [wanted, other] = isDark.matches ? [DARK, LIGHT] : [LIGHT, DARK];
      if (!classList.contains(wanted) || classList.contains(other)) {
        classList.remove(other);
        classList.add(wanted);
      }
    };
    isDark.addEventListener("change", apply);
    new contentWindow.MutationObserver(apply).observe(
      contentWindow.document.documentElement,
      { attributeFilter: ["class"] }
    );
    apply();
  }

  keepOwnNames() {
    const { document, MutationObserver } = this.contentWindow;
    const apply = () => {
      this.rename(document.querySelector(VAULT_TITLE));
      this.renameTab(document.querySelector(FIRST_TAB));
      this.replaceLogo(document.querySelector(LOGO));
      document
        .querySelectorAll(WELCOME_TEXTS)
        .forEach(element => this.useOwnName(element));
      document
        .querySelectorAll(PAGE_ENDS)
        .forEach(pageEnd => this.showCredit(pageEnd));
    };
    new MutationObserver(apply).observe(document.body, {
      childList: true,
      subtree: true,
    });
    apply();
  }

  rename(element) {
    if (element && element.textContent.trim() !== this.ownName) {
      element.textContent = this.ownName;
    }
  }

  useOwnName(element) {
    if (element.textContent.includes(this.realName)) {
      element.textContent = element.textContent.replaceAll(
        this.realName,
        this.ownName
      );
    }
  }

  renameTab(button) {
    this.rename(button?.querySelector(":scope > span"));
    if (button && button.title !== this.ownName) {
      button.title = this.ownName;
      button.setAttribute("aria-label", this.ownName);
    }
  }

  replaceLogo(logo) {
    if (!logo || logo.querySelector(".melpass-name")) {
      return;
    }
    const name = logo.ownerDocument.createElement("span");
    name.className = "melpass-name";
    name.textContent = this.ownName;
    logo.replaceChildren(name);
    logo.setAttribute("aria-label", this.ownName);
  }

  showCredit(pageEnd) {
    if (pageEnd.querySelector(".melpass-credit")) {
      return;
    }
    const note = pageEnd.ownerDocument.createElement("p");
    note.className = "melpass-credit";
    note.textContent = this.credit;
    pageEnd.append(note);
  }
}
