import { ShelfDetails } from "chrome://browser/content/meliodasshelf/shelfDetails.mjs";
import { ShelfGrid } from "chrome://browser/content/meliodasshelf/shelfGrid.mjs";
import {
  PictureAddresses,
  sizeText,
} from "chrome://browser/content/meliodasshelf/shelfPicture.mjs";
import { ShelfTray } from "chrome://browser/content/meliodasshelf/shelfTray.mjs";
import {
  chosenView,
  shelfSources,
  switchView,
} from "chrome://browser/content/meliodasshelf/shelfSources.mjs";

const ROOT = "moz-src:///browser/components/meliodasshelf/";
const { isPicture } = ChromeUtils.importESModule(
  `${ROOT}PreviewKinds.sys.mjs`
);
const { localItem } = ChromeUtils.importESModule(`${ROOT}LocalShelf.sys.mjs`);
const { prepareItem } = ChromeUtils.importESModule(
  `${ROOT}ShelfPreparation.sys.mjs`
);
const { ShelfFiles } = ChromeUtils.importESModule(`${ROOT}ShelfFiles.sys.mjs`);

const { answer, acceptsMany, rules } = window.arguments[0];
const SEARCH_DELAY_MS = 350;
const TALLEST_PX = 600;
const SPACE_AROUND_PX = 32;
const MEGABYTE = 1024 * 1024;
const SIZE_CHOICES = [10, 5, 2, 1, 0.5].map(size => size * MEGABYTE);

const element = id => document.getElementById(id);
const closing = new AbortController();
const pictures = new PictureAddresses();
const details = new ShelfDetails(pictures);
const sources = shelfSources();
let source = sources[0];
let loading = null;
let folders = [];
let nextPage = null;
let searchTimer = 0;
let isAttaching = false;

const tray = new ShelfTray({
  list: element("tray"),
  acceptsMany,
  pictures,
  onChange: updateFooter,
  finish: attach,
});
const grid = new ShelfGrid({
  list: element("items"),
  template: element("item-template"),
  rules,
  tray,
  pictures,
  onFolder: openFolder,
  onFile: showDetails,
});

function say(id, options = {}, place = "message") {
  document.l10n.setAttributes(element(place), id, options);
  element(place).hidden = false;
}

function showDetails(entry) {
  details.show(entry).catch(console.error);
}

function onlyOnce(load) {
  let loaded = null;
  return () => (loaded ??= load().catch(() => null));
}

function entryFor(item, { id, shelf } = source) {
  const { signal } = closing;
  const picture = onlyOnce(async () =>
    item.hasPreview ? shelf.preview(item, signal) : null
  );
  const largePicture = onlyOnce(async () =>
    shelf.largePreview ? shelf.largePreview(item, signal) : null
  );
  return { key: `${id}:${item.id}`, item, shelf, picture, largePicture };
}

function updateFooter() {
  const { entries } = tray;
  const count = entries.length;
  document.l10n.setAttributes(element("attach"), "shelf-attach", { count });
  element("attach").disabled = !count || isAttaching;
  element("max-size").hidden = !count;
  element("nothing-picked").hidden = Boolean(count);
  element("tray").hidden = !count;
  element("keep-location").hidden = !entries.some(({ item }) =>
    isPicture(item)
  );
  element("progress").hidden = true;
  grid.showPicked();
}

function showPlace() {
  const isComputer = source.id === "computer";
  const isSearching = Boolean(element("search").value.trim());
  const folder = folders.at(-1);
  element("drop-area").hidden = !isComputer || isSearching;
  element("up").hidden = !folder;
  element("folder-name").textContent = folder?.name ?? "";
}

function showOutcome() {
  const count = element("items").childElementCount;
  const isComputer = source.id === "computer";
  const isSearching = Boolean(element("search").value.trim());
  element("items").hidden = !count;
  element("message").hidden = true;
  element("recent-heading").hidden = !isComputer || isSearching || !count;
  if (!count && (!isComputer || isSearching)) {
    say("shelf-nothing");
  }
}

async function load({ isMore = false } = {}) {
  loading?.abort();
  const current = new AbortController();
  loading = current;
  if (!isMore) {
    grid.clear();
    details.clear();
    nextPage = null;
    element("items").hidden = true;
    element("recent-heading").hidden = true;
    showPlace();
    say("shelf-loading");
  }
  try {
    const { items, next } = await source.shelf.list({
      query: element("search").value.trim(),
      folder: folders.at(-1)?.folder,
      next: nextPage,
      signal: current.signal,
    });
    if (loading === current) {
      nextPage = next;
      grid.append(items.map(item => entryFor(item)));
      showOutcome();
      if (!isMore && grid.firstFile) {
        showDetails(grid.firstFile);
      }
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

function showView() {
  const view = chosenView(source.id);
  element("items").dataset.view = view;
  document.l10n.setAttributes(
    element("view"),
    view === "grid" ? "shelf-show-list" : "shelf-show-grid"
  );
}

function openSource(chosen, button) {
  source = chosen;
  folders = [];
  document
    .querySelectorAll(".source")
    .forEach(other => other.removeAttribute("aria-current"));
  button.setAttribute("aria-current", "true");
  element("search").value = "";
  document.l10n.setAttributes(element("search"), `shelf-search-${chosen.id}`);
  showView();
  load();
}

function openFolder(item) {
  folders.push(item);
  element("search").value = "";
  load();
}

function showProgress(item, number, count, share) {
  const percent = Math.round(share * 100);
  say(
    "shelf-fetching",
    { name: item.name, number, count, percent },
    "progress"
  );
}

async function discardCopies(copies) {
  await Promise.all(
    copies
      .filter(({ isOriginal }) => !isOriginal)
      .map(({ path }) => ShelfFiles.discard(path))
  );
}

async function copyPicked(entries) {
  const copies = [];
  const maxBytes = Number(element("max-size").value);
  const keepsLocation = element("keep-location").checked;
  try {
    for (const [index, { item, shelf }] of entries.entries()) {
      const onProgress = share =>
        showProgress(item, index + 1, entries.length, share);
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
  document.querySelector("main").inert = isBusy;
  element("tray").inert = isBusy;
  element("attach").disabled = isBusy || !tray.entries.length;
}

async function attach() {
  if (isAttaching || !tray.entries.length) {
    return;
  }
  setBusy(true);
  try {
    const copies = await copyPicked(tray.entries);
    if (await acceptsTooBig(copies)) {
      answer.copies = copies;
      answer.keepsLocation = element("keep-location").checked;
      window.close();
      return;
    }
    await discardCopies(copies);
    element("progress").hidden = true;
  } catch (error) {
    if (error.reason !== "cancelled") {
      console.error("Home shelf copy failed", error.reason ?? error);
      say("shelf-problem", { reason: error.reason ?? "unknown" }, "progress");
    }
  } finally {
    setBusy(false);
  }
}

async function addDropped(files) {
  const paths = files.map(({ mozFullPath }) => mozFullPath).filter(Boolean);
  const found = await Promise.allSettled(paths.map(localItem));
  const allowed = found
    .map(({ value }) => value)
    .filter(item => item && rules.allows(item));
  for (const item of allowed) {
    const entry = entryFor(item, sources[0]);
    tray.add(entry);
    showDetails(entry);
  }
  if (allowed.length < files.length) {
    say("shelf-drop-refused", {}, "progress");
  }
}

function acceptDrops() {
  window.addEventListener("dragover", event => {
    event.preventDefault();
    document.body.toggleAttribute("dropping", true);
  });
  window.addEventListener("dragleave", ({ relatedTarget }) => {
    document.body.toggleAttribute("dropping", Boolean(relatedTarget));
  });
  window.addEventListener("drop", event => {
    event.preventDefault();
    document.body.toggleAttribute("dropping", false);
    addDropped([...event.dataTransfer.files]).catch(console.error);
  });
}

function sourceButton(each) {
  const button = document.createElement("button");
  button.className = "source";
  button.id = each.id === "computer" ? "computer" : `source-${each.id}`;
  const icon = document.createElement("span");
  icon.className = `source-icon ${each.id}-icon`;
  const name = document.createElement("span");
  document.l10n.setAttributes(name, `shelf-${each.id}`);
  button.append(icon, name);
  button.addEventListener("click", () => openSource(each, button));
  return button;
}

function addSizes() {
  for (const size of SIZE_CHOICES) {
    const option = document.createElement("option");
    option.value = size;
    document.l10n.setAttributes(option, "shelf-up-to", {
      size: sizeText(size),
    });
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

function fitInTab() {
  const { selectedBrowser } = window.browsingContext.topChromeWindow.gBrowser;
  const height = Math.min(
    TALLEST_PX,
    selectedBrowser.clientHeight - SPACE_AROUND_PX
  );
  document.documentElement.style.height = `${height}px`;
}

fitInTab();
document.querySelector("nav").append(...sources.map(sourceButton));
addSizes();
acceptDrops();
element("browse").addEventListener("click", () => {
  answer.usesComputer = true;
  window.close();
});
element("view").addEventListener("click", () => {
  switchView(source.id);
  showView();
});
element("cancel").addEventListener("click", () => window.close());
element("attach").addEventListener("click", attach);
element("items").addEventListener("scroll", loadMoreWhenNeeded);
element("up").addEventListener("click", () => {
  folders.pop();
  load();
});
element("search").addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(load, SEARCH_DELAY_MS);
});
window.addEventListener("unload", () => {
  closing.abort();
  loading?.abort();
  pictures.release();
});
openSource(sources[0], element("computer"));
document.subDialogSetDefaultFocus = (_isInitialFocus, options) =>
  element("browse").focus(options);
