import {
  articleDocument,
  viewDocument,
} from "chrome://browser/content/meliodaspages/copyDocument.mjs";
import { glideChoice } from "chrome://browser/content/meliodaslook/glide.mjs";

const { PageStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs"
);
const { compareWithLive } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/PageComparison.sys.mjs"
);
const { PagesEngine } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/PagesEngine.sys.mjs"
);

const element = id => document.getElementById(id);
const ALL_SANDBOX_RULES = 0xfffff;
const BLOCKS_NEW_TABS = 0x2;
const SPREADS_TO_NEW_TABS = 0x1000;
const VIEWS = ["text", "picture", "changes"];

function longDate(time) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(time);
}

function changedParts(parts) {
  const isChanged = index => (parts[index]?.kind ?? "same") !== "same";
  return parts.filter((part, index) =>
    [index - 1, index, index + 1].some(isChanged)
  );
}

function createLockedFrame() {
  const frame = document.createXULElement("browser");
  frame.setAttribute("type", "content");
  frame.setAttribute("remote", "true");
  frame.setAttribute("remoteType", "web");
  frame.setAttribute("disableglobalhistory", "true");
  frame.setAttribute("messagemanagergroup", "browsers");
  frame.id = "copy-frame";
  return frame;
}

async function searchWithFindBar(browser) {
  const tabBrowser = window.docShell.chromeEventHandler;
  const { gBrowser } = window.browsingContext.topChromeWindow;
  const tab = gBrowser.getTabForBrowser(tabBrowser);
  if (tab) {
    const findBar = await gBrowser.getFindBar(tab);
    findBar.browser = browser ?? tabBrowser;
  }
}

async function showInFrame(html) {
  element("copy-frame")?.remove();
  const frame = createLockedFrame();
  const frameReady = new Promise(resolve =>
    frame.addEventListener("XULFrameLoaderCreated", resolve, { once: true })
  );
  element("copy").append(frame);
  await frameReady;
  frame.browsingContext.allowJavascript = false;
  frame.browsingContext.sandboxFlags =
    ALL_SANDBOX_RULES & ~BLOCKS_NEW_TABS & ~SPREADS_TO_NEW_TABS;
  const address = `data:text/html;charset=utf-8;base64,${new TextEncoder()
    .encode(html)
    .toBase64()}`;
  frame.loadURI(Services.io.newURI(address), {
    triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
  });
  await searchWithFindBar(frame);
}

export class ReadingView {
  constructor(page, onRemoved) {
    this.page = page;
    this.onRemoved = onRemoved;
    this.pictureFor = async name =>
      name
        ? ((await PageStore.picture(page.id, name)) ??
          (await PagesEngine.fetchPicture(page.id, name)))
        : null;
  }

  async open() {
    const { page } = this;
    document.title = page.title;
    window.addEventListener("pagehide", () =>
      searchWithFindBar(null).catch(console.error)
    );
    element("copy-title").textContent = page.title;
    document.l10n.setAttributes(element("copy-details"), "pages-copy-details", {
      site: page.site,
      date: longDate(page.savedAt),
    });
    element("open-live").onclick = () => this.openLive();
    element("remove-copy").onclick = () => this.remove();
    for (const view of VIEWS) {
      element(`show-${view}`).onclick = () =>
        this.show(view).catch(console.error);
    }
    element("show-changes").hidden = !page.article;
    await this.show(page.article ? "text" : "picture");
  }

  async show(view) {
    glideChoice(element("show-text").parentElement, () => {
      for (const name of VIEWS) {
        element(`show-${name}`).setAttribute("aria-pressed", name === view);
      }
    });
    element("copy").hidden = view === "changes";
    element("changes").hidden = view !== "changes";
    if (view === "changes") {
      element("no-picture").hidden = true;
      await searchWithFindBar(null);
      await this.showChanges();
      return;
    }
    const html =
      view === "text"
        ? await articleDocument(this.page, this.pictureFor)
        : await viewDocument(this.page, this.pictureFor);
    element("copy").hidden = !html;
    element("no-picture").hidden = Boolean(html);
    if (html) {
      await showInFrame(html);
    }
  }

  async showChanges() {
    const status = element("changes-status");
    const list = element("changes-list");
    list.replaceChildren();
    document.l10n.setAttributes(status, "pages-comparing");
    const { problem, parts = [], hasChanges } = await compareWithLive(
      this.page
    ).catch(error => {
      console.error("Comparing the page failed", error);
      return { problem: "unreachable" };
    });
    const result = problem ?? (hasChanges ? "changed" : "same");
    document.l10n.setAttributes(status, "pages-comparison", { result });
    list.replaceChildren(
      ...changedParts(parts).map(({ kind, text }) => {
        const paragraph = document.createElement(
          { added: "ins", removed: "del", same: "p" }[kind]
        );
        paragraph.textContent = text;
        return paragraph;
      })
    );
  }

  openLive() {
    window.browsingContext.topChromeWindow.openWebLinkIn(
      this.page.address,
      "tab"
    );
  }

  async remove() {
    const [title, text] = await document.l10n.formatValues([
      "pages-delete-title",
      "pages-delete-text",
    ]);
    const answer = await Services.prompt.asyncConfirm(
      window.browsingContext,
      Services.prompt.MODAL_TYPE_CONTENT,
      title,
      text
    );
    if (answer.get("ok")) {
      await PageStore.remove(this.page.id);
      this.onRemoved();
    }
  }
}
