import { SendToEditorParent } from "moz-src:///browser/components/meliodaseditor/SendToEditorParent.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  MeliodasEditor:
    "moz-src:///browser/components/meliodaseditor/MeliodasEditor.sys.mjs",
});

const ACTOR_NAME = "SendToEditor";
const KINDS = ["selection", "block", "file"];

function itemId(kind) {
  return `context-meliodas-editor-${kind}`;
}

function fileName(uri) {
  const name = uri.filePath.split("/").pop();
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export const SendToEditor = {
  init() {
    ChromeUtils.registerWindowActor(ACTOR_NAME, {
      allFrames: true,
      parent: {
        esModuleURI:
          "moz-src:///browser/components/meliodaseditor/SendToEditorParent.sys.mjs",
      },
      child: {
        esModuleURI:
          "moz-src:///browser/components/meliodaseditor/SendToEditorChild.sys.mjs",
        events: { contextmenu: { capture: true, mozSystemGroup: true } },
      },
      matches: ["http://*/*", "https://*/*", "file:///*", "data:*"],
      safeForUntrustedWebProcess: true,
    });
  },

  addMenuItems(win) {
    const { document } = win;
    const localization = new Localization(["browser/meliodasEditor.ftl"], true);
    const items = KINDS.map(kind => {
      const item = document.createXULElement("menuitem");
      item.id = itemId(kind);
      item.setAttribute(
        "label",
        localization.formatValueSync(`editor-send-${kind}`)
      );
      item.addEventListener("command", () =>
        this.send(win, kind).catch(console.error)
      );
      return item;
    });
    document.getElementById("context-savepage").before(...items);
    const menu = document.getElementById("contentAreaContextMenu");
    menu.addEventListener("popupshowing", event => {
      if (event.target === menu) {
        this.updateItems(win);
      }
    });
  },

  updateItems(win) {
    const { gContextMenu, document } = win;
    const { actor, hasBlock, isRawFile } = SendToEditorParent.latestOffer;
    const isCurrent =
      actor && actor.browsingContext === gContextMenu?.actor?.browsingContext;
    const isOffered = {
      selection: isCurrent && gContextMenu.isContentSelected,
      block: isCurrent && hasBlock,
      file: isCurrent && isRawFile,
    };
    for (const kind of KINDS) {
      document.getElementById(itemId(kind)).hidden = !isOffered[kind];
    }
  },

  async send(win, kind) {
    const { actor } = SendToEditorParent.latestOffer;
    const { documentURI } = actor.manager;
    const { text, language = "" } = await actor.sendQuery(
      "SendToEditor:Read",
      kind
    );
    const isWebPage =
      documentURI.schemeIs("http") || documentURI.schemeIs("https");
    lazy.MeliodasEditor.openText(win, {
      text,
      language,
      name: kind === "file" ? fileName(documentURI) : "",
      source: isWebPage ? documentURI.specIgnoringRef : "",
    });
  },
};
