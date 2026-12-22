import {
  ShelfGrid,
  sizeText,
} from "chrome://browser/content/meliodasshelf/shelfGrid.mjs";

const ROOT = "moz-src:///browser/components/meliodasshelf/";
const { ImmichShelf } = ChromeUtils.importESModule(
  `${ROOT}ImmichShelf.sys.mjs`
);
const { PaperlessShelf } = ChromeUtils.importESModule(
  `${ROOT}PaperlessShelf.sys.mjs`
);
const { SeafileShelf } = ChromeUtils.importESModule(
  `${ROOT}SeafileShelf.sys.mjs`
);
const { prepareItem } = ChromeUtils.importESModule(
  `${ROOT}ShelfPreparation.sys.mjs`
);
const { ShelfFiles } = ChromeUtils.importESModule(`${ROOT}ShelfFiles.sys.mjs`);
const { ShelfStore } = ChromeUtils.importESModule(`${ROOT}ShelfStore.sys.mjs`);

const { answer, acceptsMany, rules } = window.arguments[0];
const SEARCH_DELAY_MS = 350;
const MEGABYTE = 1024 * 1024;
const SIZE_CHOICES = [10, 5, 2, 1, 0.5].map(size => size * MEGABYTE);
const SHELVES = [
  { id: "paperless", Shelf: PaperlessShelf, of: () => ShelfStore.paperless },
  {
    id: "immich",
    Shelf: ImmichShelf,
    of: () => ShelfStore.connections.immich,
  },
  {
    id: "seafile",
    Shelf: SeafileShelf,
    of: () => ShelfStore.connections.seafile,
  },
];

const element = id => document.getElementById(id);
const closing = new AbortController();
let shelf = null;
let loading = null;
let folders = [];
let nextPage = null;
let searchTimer = 0;
let isAttaching = false;

const grid = new ShelfGrid({
  list: element("items"),
  template: element("item-template"),
  rules,
  acceptsMany,
  onOpen: openItem,
  onSelect: updateAttach,
});

function say(id, details = {}) {
  document.l10n.setAttributes(element("message"), id, details);
  element("message").hidden = false;
}

function updateAttach() {
  const count = grid.items.length;
  document.l10n.setAttributes(element("attach"), "shelf-attach", { count });
  element("attach").disabled = !count || isAttaching;
}

async function load({ isMore = false } = {}) {
  loading?.abort();
  const current = new AbortController();
  loading = current;
  if (!isMore) {
    grid.clear();
    nextPage = null;
    element("items").hidden = true;
    say("shelf-loading");
  }
  try {
    const { items, next } = await shelf.list({
      query: element("search").value.trim(),
      folder: folders.at(-1),
      next: nextPage,
      signal: current.signal,
    });
    if (loading !== current) {
      return;
    }
    nextPage = next;
    grid.append(items, item => shelf.preview(item, closing.signal));
    const isEmpty = !element("items").childElementCount;
    element("items").hidden = isEmpty;
    element("message").hidden = !isEmpty;
    if (isEmpty) {
      say("shelf-nothing");
    }
  } catch (error) {
    if (loading === current && error.reason !== "cancelled") {
      console.error("Home shelf list failed", error.reason ?? error);
      say("shelf-problem", { reason: error.reason ?? "unknown" });
    }
  } finally {
    if (loading === current) {
      loading = null;
    }
  }
}

function openShelf({ id, Shelf, of }, button) {
  shelf = new Shelf(of());
  folders = [];
  document
    .querySelectorAll(".source")
    .forEach(source => source.removeAttribute("aria-current"));
  button.setAttribute("aria-current", "true");
  element("tools").hidden = false;
  element("up").hidden = true;
  element("search").value = "";
  document.l10n.setAttributes(element("search"), `shelf-search-${id}`);
  load();
}

function openItem(item) {
  if (item.isFolder) {
    folders.push(item.folder);
    element("up").hidden = false;
    element("search").value = "";
    load();
  } else {
    attach();
  }
}

function showProgress(item, number, count, share) {
  say("shelf-fetching", {
    name: item.name,
    number,
    count,
    percent: Math.round(share * 100),
  });
}

async function discardCopies(copies) {
  await Promise.all(copies.map(({ path }) => ShelfFiles.discard(path)));
}

async function copyItems(items) {
  const copies = [];
  const maxBytes = Number(element("max-size").value);
  const keepsLocation = element("keep-location").checked;
  try {
    for (const [index, item] of items.entries()) {
      const onProgress = share =>
        showProgress(item, index + 1, items.length, share);
      onProgress(0);
      const { signal } = closing;
      const options = { maxBytes, keepsLocation, onProgress, signal };
      copies.push({ item, ...(await prepareItem(shelf, item, options)) });
    }
    return copies;
  } catch (error) {
    await discardCopies(copies);
    throw error;
  }
}

async function acceptsTooBig(copies) {
  const tooBig = copies.filter(({ isTooBig }) => isTooBig);
  if (!tooBig.length) {
    return true;
  }
  const [title, text] = await document.l10n.formatValues([
    "shelf-too-big-title",
    {
      id: "shelf-too-big-text",
      args: {
        name: tooBig[0].item.name,
        size: sizeText(tooBig[0].size),
        count: tooBig.length,
      },
    },
  ]);
  const reply = await Services.prompt.asyncConfirm(
    window.browsingContext,
    Services.prompt.MODAL_TYPE_INTERNAL_WINDOW,
    title,
    text
  );
  return reply.get("ok");
}

function setBusy(isBusy) {
  isAttaching = isBusy;
  document.body.toggleAttribute("busy", isBusy);
  element("items").inert = isBusy;
  updateAttach();
}

async function attach() {
  if (isAttaching || !grid.items.length) {
    return;
  }
  setBusy(true);
  try {
    const copies = await copyItems(grid.items);
    if (await acceptsTooBig(copies)) {
      answer.paths = copies.map(({ path }) => path);
      window.close();
      return;
    }
    await discardCopies(copies);
    element("message").hidden = true;
  } catch (error) {
    if (error.reason !== "cancelled") {
      console.error("Home shelf copy failed", error.reason ?? error);
      say("shelf-problem", { reason: error.reason ?? "unknown" });
    }
  } finally {
    setBusy(false);
  }
}

function addSources() {
  for (const source of SHELVES.filter(({ of }) => of())) {
    const button = document.createElement("button");
    button.className = "source";
    button.id = `source-${source.id}`;
    const icon = document.createElement("span");
    icon.className = `source-icon ${source.id}-icon`;
    const name = document.createElement("span");
    document.l10n.setAttributes(name, `shelf-${source.id}`);
    button.append(icon, name);
    button.addEventListener("click", () => openShelf(source, button));
    document.querySelector("nav").append(button);
  }
}

function addSizes() {
  for (const size of SIZE_CHOICES) {
    const option = document.createElement("option");
    option.value = size;
    option.textContent = sizeText(size);
    element("max-size").append(option);
  }
}

function loadMoreWhenNeeded() {
  const { scrollTop, clientHeight, scrollHeight } = element("items");
  const isNearEnd = scrollTop + clientHeight > scrollHeight - 300;
  if (isNearEnd && nextPage && !loading) {
    load({ isMore: true });
  }
}

addSources();
addSizes();
element("computer").focus();
element("computer").addEventListener("click", () => {
  answer.usesComputer = true;
  window.close();
});
element("cancel").addEventListener("click", () => window.close());
element("attach").addEventListener("click", attach);
element("items").addEventListener("scroll", loadMoreWhenNeeded);
element("up").addEventListener("click", () => {
  folders.pop();
  element("up").hidden = !folders.length;
  load();
});
element("search").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(load, SEARCH_DELAY_MS);
});
window.addEventListener("unload", () => {
  closing.abort();
  loading?.abort();
});
