import { searchKeybinds } from "chrome://browser/content/meliodaslook/keybindSearch.mjs";

const { KEYBINDS_TOPIC, readKeybinds } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/Keybinds.sys.mjs"
);

const l10n = new Localization(
  ["branding/brand.ftl", "browser/meliodasKeybinds.ftl"],
  true
);

function nameExtensionKeybind(keybind) {
  const { extension, description, isOpening } = keybind;
  keybind.name = isOpening
    ? l10n.formatValueSync("keybind-open-extension", { name: extension })
    : description;
  keybind.note = isOpening ? "" : extension;
}

function nameBrowserKeybind(keybind) {
  const [message] = l10n.formatMessagesSync([{ id: `keybind-${keybind.id}` }]);
  keybind.name = message?.value ?? keybind.id;
  keybind.note = message?.attributes?.[0]?.value ?? "";
}

function describe(keybind) {
  if (keybind.extension) {
    nameExtensionKeybind(keybind);
  } else {
    nameBrowserKeybind(keybind);
  }
  keybind.searchText = `${keybind.name} ${keybind.note}`.toLowerCase();
}

function markShared(keybinds) {
  const users = Map.groupBy(
    keybinds.flatMap(keybind =>
      [keybind.caps, ...(keybind.otherCaps ?? [])]
        .filter(({ length }) => length)
        .map(caps => ({ keybind, keys: caps.join(" ") }))
    ),
    ({ keys }) => keys
  );
  for (const sharing of users.values()) {
    sharing.forEach(({ keybind }, index) => {
      keybind.sharedWith ??= sharing.at(index ? 0 : 1)?.keybind.name;
    });
  }
}

export function formatText(id, args) {
  return l10n.formatValueSync(id, args);
}

class KeybindPage extends EventTarget {
  keybinds = [];
  shown = [];
  query = "";
  nextFocus = null;
  #isStarted = false;

  constructor() {
    super();
    const search = document.getElementById("searchInput");
    search?.addEventListener("focusin", () => this.start(), { once: true });
    if (search && document.activeElement === search) {
      this.start();
    }
  }

  start() {
    if (this.#isStarted) {
      return;
    }
    this.#isStarted = true;
    const follow = () => this.refresh().catch(console.error);
    Services.obs.addObserver(follow, KEYBINDS_TOPIC);
    window.addEventListener(
      "unload",
      () => Services.obs.removeObserver(follow, KEYBINDS_TOPIC),
      { once: true }
    );
    follow();
  }

  get browserWindow() {
    return window.browsingContext.topChromeWindow;
  }

  get changed() {
    return this.keybinds.filter(({ isChanged }) => isChanged);
  }

  async refresh() {
    this.keybinds = await readKeybinds(this.browserWindow);
    this.keybinds.forEach(describe);
    markShared(this.keybinds);
    this.#show();
  }

  search(query) {
    this.query = query.trim();
    this.#show();
  }

  #show() {
    this.shown = this.query
      ? searchKeybinds(this.keybinds, this.query)
      : this.keybinds;
    this.dispatchEvent(new CustomEvent("change"));
    this.nextFocus = null;
  }
}

export const keybindPage = new KeybindPage();
