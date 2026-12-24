import {
  dayGroups,
  rowList,
} from "chrome://browser/content/meliodaspages/dayGroups.mjs";
import { ReadingView } from "chrome://browser/content/meliodaspages/readingView.mjs";

const { PAGES_CHANGED, PageStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs"
);
const { MATCH_END, MATCH_START } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/PageWords.sys.mjs"
);
const { PageCipher } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/PageCipher.sys.mjs"
);

const LIST_ADDRESS = "about:meliodas-pages";
const element = id => document.getElementById(id);

function excerptNodes(excerpt) {
  return excerpt.split(MATCH_START).flatMap((part, index) => {
    if (index === 0) {
      return [part];
    }
    const [matched, rest] = part.split(MATCH_END);
    const mark = document.createElement("mark");
    mark.textContent = matched;
    return [mark, rest ?? ""];
  });
}

function pageRow({ id, site, title, savedAt, excerpt }) {
  const row = element("page-template").content.cloneNode(true);
  const link = row.querySelector("a");
  link.href = `${LIST_ADDRESS}#${id}`;
  row.querySelector(".site-icon").src = `page-icon:https://${site}/`;
  row.querySelector(".title").textContent = title;
  row.querySelector(".title").title = title;
  document.l10n.setAttributes(row.querySelector(".details"), "pages-row", {
    site,
    date: new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
      savedAt
    ),
  });
  row.querySelector(".excerpt").append(...excerptNodes(excerpt));
  return row;
}

function listNodes(pages, searchText) {
  if (!pages.length) {
    return [];
  }
  if (searchText.trim()) {
    return [rowList(pages.map(pageRow))];
  }
  return dayGroups(pages, ({ savedAt }) => savedAt, pageRow);
}

async function renderList() {
  const searchText = element("search").value;
  const [pages, total] = await Promise.all([
    PageStore.list(searchText),
    PageStore.count(),
  ]);
  if (searchText !== element("search").value) {
    return;
  }
  element("page-list").replaceChildren(...listNodes(pages, searchText));
  element("empty").hidden = pages.length > 0;
  document.l10n.setAttributes(
    element("empty"),
    total ? "pages-no-matches" : "pages-none"
  );
  document.l10n.setAttributes(element("total"), "pages-total", {
    count: total,
  });
}

function showProblem(error) {
  if (!PageCipher.isLocked()) {
    console.error(error);
    return;
  }
  element("list-view").hidden = false;
  element("empty").hidden = true;
  element("locked").hidden = false;
}

function showList() {
  element("list-view").hidden = false;
  const update = () => renderList().catch(showProblem);
  element("search").addEventListener("input", update);
  Services.obs.addObserver(update, PAGES_CHANGED);
  window.addEventListener("unload", () => {
    Services.obs.removeObserver(update, PAGES_CHANGED);
    PageStore.releaseWords();
  });
  update();
}

async function start() {
  window.addEventListener("hashchange", () => location.reload());
  element("unlock").addEventListener("click", () => location.reload());
  const id = location.hash.slice(1);
  const page = id ? await PageStore.get(id) : null;
  if (!page || page.isRemoved) {
    showList();
    return;
  }
  element("reading-view").hidden = false;
  document.body.classList.add("reading");
  await new ReadingView(page, () => location.replace("#")).open();
}

start().catch(showProblem);
