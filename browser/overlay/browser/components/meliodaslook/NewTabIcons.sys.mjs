const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  fetchSiteIcon:
    "moz-src:///browser/components/meliodaslook/SiteIconFetch.sys.mjs",
  JSONFile: "resource://gre/modules/JSONFile.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
  TippyTopProvider:
    "moz-src:///browser/components/topsites/TippyTopProvider.sys.mjs",
});

export const NEW_TAB_ICONS_CHANGED = "meliodas-new-tab-icons:changed";

const FILE_NAME = "meliodas-new-tab-icons.json";
const ICONS_ALLOWED_PREF = "browser.chrome.site_icons";
const VISITED_ICON_SIZE = 64;
const AT_ONCE = 3;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const WAITS_BEFORE_RETRY_MS = [10 * MINUTE_MS, DAY_MS, 7 * DAY_MS];
const NO_ICON = { picture: "", tone: "" };

const running = new Set();
let file = null;
let loading = null;
let bundledIcons = null;

async function loadFile() {
  file = new lazy.JSONFile({
    path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
    dataPostProcessor: ({ icons }) => ({
      icons: icons && typeof icons === "object" ? icons : {},
    }),
  });
  await file.load();
}

function keyOf({ id, url }) {
  return `${id} ${url}`;
}

function savedIcon({ id, url }) {
  const saved = file.data.icons[id];
  return saved?.url === url ? saved : null;
}

function isDue(site) {
  const saved = savedIcon(site);
  if (!saved) {
    return true;
  }
  const wait = WAITS_BEFORE_RETRY_MS[saved.attempts - 1];
  const waited = Date.now() - saved.triedAt;
  return !saved.picture && (waited > wait || waited < 0);
}

function mayFetch() {
  return (
    Services.prefs.getBoolPref(ICONS_ALLOWED_PREF, true) &&
    !Services.io.offline &&
    Services.io.connectivity
  );
}

function forgetOthers(sites) {
  const wanted = new Set(sites.map(({ id }) => id));
  for (const id of Object.keys(file.data.icons)) {
    if (!wanted.has(id)) {
      delete file.data.icons[id];
      file.saveSoon();
    }
  }
}

async function fetchAndKeep(site) {
  const icon = await lazy.fetchSiteIcon(site.url).catch(() => null);
  file.data.icons[site.id] = {
    url: site.url,
    picture: icon?.picture ?? "",
    tone: icon?.tone ?? "",
    attempts: (savedIcon(site)?.attempts ?? 0) + 1,
    triedAt: Date.now(),
  };
  file.saveSoon();
}

async function fetchNext(queue) {
  while (queue.length) {
    const site = queue.shift();
    await fetchAndKeep(site);
    running.delete(keyOf(site));
    Services.obs.notifyObservers(null, NEW_TAB_ICONS_CHANGED);
  }
}

async function visitedIcon({ url }) {
  const icon = await lazy.PlacesUtils.favicons
    .getFaviconForPage(Services.io.newURI(url), VISITED_ICON_SIZE)
    .catch(() => null);
  return icon?.dataURI ? { picture: icon.dataURI.spec, tone: "" } : null;
}

async function bundledIcon({ url }) {
  if (!bundledIcons) {
    const provider = new lazy.TippyTopProvider();
    bundledIcons = provider.init().then(() => provider);
  }
  const { tippyTopIcon } = (await bundledIcons).processSite({ url });
  return tippyTopIcon ? { picture: tippyTopIcon, tone: "" } : null;
}

async function iconToShow(site, isWaiting) {
  const saved = savedIcon(site);
  if (saved?.picture) {
    return { picture: saved.picture, tone: saved.tone };
  }
  if (isWaiting) {
    return visitedIcon(site);
  }
  return (await visitedIcon(site)) ?? (await bundledIcon(site)) ?? NO_ICON;
}

export const NewTabIcons = {
  init() {
    return (loading ??= loadFile());
  },

  async read(sites, { isPrivate }) {
    await this.init();
    forgetOthers(sites);
    const canFetch = !isPrivate && mayFetch();
    const due = canFetch ? sites.filter(isDue) : [];
    const queue = due.filter(site => !running.has(keyOf(site)));
    queue.forEach(site => running.add(keyOf(site)));
    for (let lane = 0; lane < AT_ONCE; lane++) {
      fetchNext(queue).catch(console.error);
    }
    const icons = await Promise.all(
      sites.map(site => iconToShow(site, due.includes(site)))
    );
    return Object.fromEntries(sites.map(({ id }, index) => [id, icons[index]]));
  },
};
