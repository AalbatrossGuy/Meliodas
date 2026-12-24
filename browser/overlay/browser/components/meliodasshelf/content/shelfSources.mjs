const ROOT = "moz-src:///browser/components/meliodasshelf/";
const { ImmichShelf } = ChromeUtils.importESModule(
  `${ROOT}ImmichShelf.sys.mjs`
);
const { LocalShelf } = ChromeUtils.importESModule(`${ROOT}LocalShelf.sys.mjs`);
const { PaperlessShelf } = ChromeUtils.importESModule(
  `${ROOT}PaperlessShelf.sys.mjs`
);
const { SeafileShelf } = ChromeUtils.importESModule(
  `${ROOT}SeafileShelf.sys.mjs`
);
const { ShelfStore } = ChromeUtils.importESModule(`${ROOT}ShelfStore.sys.mjs`);

const VIEW_PREF = "meliodas.shelf.view.";

export function shelfSources() {
  const { immich, seafile } = ShelfStore.connections;
  const services = [
    ["paperless", PaperlessShelf, ShelfStore.paperless],
    ["immich", ImmichShelf, immich],
    ["seafile", SeafileShelf, seafile],
  ];
  return [
    { id: "computer", shelf: new LocalShelf() },
    ...services
      .filter(([, , connection]) => connection)
      .map(([id, Shelf, connection]) => ({ id, shelf: new Shelf(connection) })),
  ];
}

export function chosenView(id) {
  return Services.prefs.getStringPref(VIEW_PREF + id, "list");
}

export function switchView(id) {
  const view = chosenView(id) === "grid" ? "list" : "grid";
  Services.prefs.setStringPref(VIEW_PREF + id, view);
}
