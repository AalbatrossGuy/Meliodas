import {
  accountKey,
  createAccountRow,
  lastSeen,
} from "chrome://browser/content/meliodasaccounts/accountRow.mjs";
import {
  glideChoice,
  glideHeight,
} from "chrome://browser/content/meliodaslook/glide.mjs";

const MODULE_ROOT = "moz-src:///browser/components/meliodasaccounts/";
const { AccountLedger } = ChromeUtils.importESModule(
  `${MODULE_ROOT}AccountLedger.sys.mjs`
);
const { ACCOUNTS_CHANGED, Accounts } = ChromeUtils.importESModule(
  `${MODULE_ROOT}Accounts.sys.mjs`
);
const { suggestedSites } = ChromeUtils.importESModule(
  `${MODULE_ROOT}HistorySuggestions.sys.mjs`
);
const { passwordPage } = ChromeUtils.importESModule(
  `${MODULE_ROOT}PasswordPage.sys.mjs`
);
const { SiteDataManager } = ChromeUtils.importESModule(
  "resource:///modules/SiteDataManager.sys.mjs"
);

const element = id => document.getElementById(id);
let showsOnlyUnused = false;

function openPage(address) {
  window.browsingContext.topChromeWindow.openWebLinkIn(address, "tab");
}

function unusedSince() {
  const date = new Date();
  date.setMonth(date.getMonth() - AccountLedger.unusedMonths);
  return date.getTime();
}

async function confirmSignOut(site) {
  const [title, text] = await document.l10n.formatValues([
    { id: "accounts-sign-out-title", args: { site } },
    { id: "accounts-sign-out-text", args: { site } },
  ]);
  const answer = await Services.prompt.asyncConfirm(
    window.browsingContext,
    Services.prompt.MODAL_TYPE_CONTENT,
    title,
    text
  );
  return answer.get("ok");
}

const actions = {
  async signOut({ site }) {
    if (await confirmSignOut(site)) {
      await SiteDataManager.remove(site);
    }
  },
  async changePassword({ site }) {
    openPage(await passwordPage(site));
  },
  openGuide: openPage,
  remove: account => Accounts.remove(account),
};

function matchesSearch({ site, accountName }) {
  const search = element("search").value.trim().toLowerCase();
  return `${site} ${accountName}`.toLowerCase().includes(search);
}

function openRowKeys() {
  const openRows = element("account-list").querySelectorAll("details[open]");
  return new Set([...openRows].map(row => row.dataset.key));
}

function renderSummary(accounts, unusedCount) {
  document.l10n.setAttributes(element("account-summary"), "accounts-summary", {
    count: accounts.length,
  });
  element("unused-summary").hidden = !accounts.length;
  document.l10n.setAttributes(
    element("unused-summary"),
    "accounts-unused-summary",
    { count: unusedCount, months: AccountLedger.unusedMonths }
  );
  element("recording-off").hidden = AccountLedger.isWatching;
}

function render() {
  const cutoff = unusedSince();
  const isUnused = account => lastSeen(account) < cutoff;
  const accounts = Accounts.list().sort(
    (first, second) => lastSeen(second) - lastSeen(first)
  );
  const shown = accounts.filter(
    account => matchesSearch(account) && (!showsOnlyUnused || isUnused(account))
  );
  const openKeys = openRowKeys();
  renderSummary(accounts, accounts.filter(isUnused).length);
  element("account-list").replaceChildren(
    ...shown.map(account =>
      createAccountRow(account, {
        isUnused: isUnused(account),
        isOpen: openKeys.has(accountKey(account)),
        actions,
      })
    )
  );
  element("account-list").hidden = !shown.length;
  element("empty").hidden = Boolean(shown.length);
  document.l10n.setAttributes(
    element("empty"),
    accounts.length ? "accounts-none-match" : "accounts-none-yet"
  );
}

function setFilter(onlyUnused) {
  if (onlyUnused === showsOnlyUnused) {
    return;
  }
  showsOnlyUnused = onlyUnused;
  glideChoice(element("show-all").parentElement, () => {
    element("show-all").ariaPressed = String(!onlyUnused);
    element("show-unused").ariaPressed = String(onlyUnused);
  });
  glideHeight(element("results"), render);
}

function suggestionItem({ site, lastVisit }) {
  const item = document.createElement("li");
  item.className = "suggestion";
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.name = site;
  checkbox.value = lastVisit;
  const icon = document.createElement("img");
  icon.className = "site-icon";
  icon.alt = "";
  icon.src = `page-icon:https://${site}/`;
  const name = document.createElement("span");
  name.textContent = site;
  const visited = document.createElement("span");
  visited.className = "muted";
  document.l10n.setAttributes(visited, "accounts-last-seen", {
    date: new Date(lastVisit).toLocaleDateString(undefined, {
      dateStyle: "medium",
    }),
  });
  label.className = "row";
  name.className = "site-name one-line";
  label.append(checkbox, icon, name, visited);
  item.append(label);
  return item;
}

async function findSuggestions() {
  const suggestions = await suggestedSites(
    Accounts.list().map(({ site }) => site)
  );
  element("suggestion-list").replaceChildren(
    ...suggestions.map(suggestionItem)
  );
  element("suggestion-form").hidden = !suggestions.length;
  element("no-suggestions").hidden = Boolean(suggestions.length);
}

async function addSuggestions(event) {
  event.preventDefault();
  const chosen = element("suggestion-list").querySelectorAll("input:checked");
  await Accounts.add(
    [...chosen].map(({ name, value }) => ({
      site: name,
      lastVisit: Number(value),
    }))
  );
  await findSuggestions();
}

element("search").addEventListener("input", render);
element("show-all").addEventListener("click", () => setFilter(false));
element("show-unused").addEventListener("click", () => setFilter(true));
element("find-suggestions").addEventListener("click", findSuggestions);
element("suggestion-form").addEventListener("submit", addSuggestions);
element("deletion-guides").parentElement.addEventListener("click", event => {
  const link = event.target.closest("a");
  if (link) {
    event.preventDefault();
    openPage(link.href);
  }
});
Services.obs.addObserver(render, ACCOUNTS_CHANGED);
window.addEventListener("unload", () =>
  Services.obs.removeObserver(render, ACCOUNTS_CHANGED)
);

await Accounts.init();
render();
await AccountLedger.updateVisits();
