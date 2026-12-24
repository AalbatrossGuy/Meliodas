import { SERVER } from "chrome://browser/content/meliodassync/syncMap.mjs";

const { SyncKinds } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncKinds.sys.mjs"
);
const { countOf } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncCounts.sys.mjs"
);

export const KIND_LABELS = {
  bookmarks: "Bookmarks",
  history: "History",
  tabs: "Open tabs",
  settings: "Settings and site choices",
  pages: "Saved pages",
  parking: "Tab House",
  accounts: "Login Journal",
  editor: "Code editor work",
};

const element = id => document.getElementById(id);

function tabItem({ title, url }, onOpenTab) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.className = "tab-link one-line";
  button.textContent = title || url;
  button.title = url;
  button.addEventListener("click", () => onOpenTab(url));
  item.append(button);
  return item;
}

function emptyItem(text) {
  const item = document.createElement("li");
  item.className = "muted";
  item.textContent = text;
  return item;
}

export function showDetails(chosenId, { devices, lastSealed, onOpenTab }) {
  const device = devices.find(({ id }) => id === chosenId);
  element("own-device").hidden = !device?.isOwn;
  element("other-device").hidden = !device || device.isOwn;
  element("server-details").hidden = chosenId !== SERVER;
  element("sealed-sample").textContent = lastSealed;
  if (device && !device.isOwn) {
    element("other-device-title").textContent = `Open on ${device.title}`;
    const items = device.tabs.map(tab => tabItem(tab, onOpenTab));
    element("tab-list").replaceChildren(
      ...(items.length ? items : [emptyItem("No open tabs to show")])
    );
  }
}

function kindItem(kind, onChoose) {
  const item = document.createElement("li");
  const label = document.createElement("label");
  const choice = document.createElement("input");
  const count = document.createElement("span");
  choice.type = "checkbox";
  choice.className = "switch";
  choice.setAttribute("role", "switch");
  choice.checked = SyncKinds.isOn(kind);
  count.className = "count";
  count.dataset.kind = kind;
  choice.addEventListener("change", () => {
    onChoose(kind, choice.checked);
    showCounts();
  });
  label.append(choice, KIND_LABELS[kind], count);
  item.append(label);
  return item;
}

export function buildKinds(onChoose) {
  element("kind-list").replaceChildren(
    ...SyncKinds.ids.map(kind => kindItem(kind, onChoose))
  );
}

export async function showCounts() {
  for (const count of document.querySelectorAll(".count")) {
    const { kind } = count.dataset;
    const total = SyncKinds.isOn(kind) ? await countOf(kind) : "Off";
    count.textContent = total?.toLocaleString() ?? "";
  }
}
