const HISTORY_LIMIT = 500;
const WEB_ADDRESS = /^https?:/i;
const ROOT_FOLDER_NAMES = {
  menu: "Bookmarks menu",
  toolbar: "Bookmarks toolbar",
  unfiled: "Other bookmarks",
  mobile: "Mobile bookmarks",
};

function link(title, url) {
  return { title: title || url, url };
}

function tabGroups(records) {
  return [...records.values()]
    .sort((first, second) => second.updatedAt - first.updatedAt)
    .map(device => ({
      heading: device.deviceName,
      links: device.tabs.map(tab => link(tab.title, tab.url)),
    }));
}

function bookmarkGroups(records) {
  const linksByFolder = Map.groupBy(
    [...records.values()].filter(record => record.bmkUri),
    record => record.parentid
  );
  return [...linksByFolder].map(([folderId, bookmarks]) => ({
    heading:
      ROOT_FOLDER_NAMES[folderId] ?? (records.get(folderId)?.title || "Folder"),
    links: bookmarks.map(bookmark => link(bookmark.title, bookmark.bmkUri)),
  }));
}

function lastVisit(page) {
  return Math.max(0, ...page.visits.map(visit => visit.date / 1000));
}

function historyGroups(records) {
  const pages = [...records.values()]
    .filter(page => page.histUri)
    .map(page => ({ ...link(page.title, page.histUri), visitedAt: lastVisit(page) }))
    .sort((first, second) => second.visitedAt - first.visitedAt);
  const pagesByDay = Map.groupBy(pages, page =>
    new Date(page.visitedAt).toLocaleDateString(undefined, { dateStyle: "full" })
  );
  return [...pagesByDay].map(([heading, links]) => ({ heading, links }));
}

const GROUPINGS = {
  tabs: tabGroups,
  bookmarks: bookmarkGroups,
  history: historyGroups,
};

function textSpan(className, text) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function linkItem({ title, url }) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.append(textSpan("title", title), textSpan("address", url));
  const item = document.createElement("li");
  item.append(anchor);
  return item;
}

function groupElements({ heading, links }) {
  const title = document.createElement("h2");
  title.textContent = heading;
  const list = document.createElement("ul");
  list.append(...links.map(linkItem));
  return [title, list];
}

export function renderView(container, view, records, filterText) {
  const wanted = filterText.trim().toLowerCase();
  let remaining = view === "history" ? HISTORY_LIMIT : Infinity;
  const groups = [];
  for (const { heading, links } of GROUPINGS[view](records)) {
    const shown = links
      .filter(({ url }) => WEB_ADDRESS.test(url))
      .filter(({ title, url }) => `${title} ${url}`.toLowerCase().includes(wanted))
      .slice(0, remaining);
    remaining -= shown.length;
    if (shown.length) {
      groups.push({ heading, links: shown });
    }
  }
  if (!groups.length) {
    container.replaceChildren(textSpan("address", "Nothing to show here."));
    return;
  }
  container.replaceChildren(...groups.flatMap(groupElements));
}
