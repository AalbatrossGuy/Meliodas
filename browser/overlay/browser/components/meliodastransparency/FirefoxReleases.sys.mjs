import { OwnReleases } from "moz-src:///browser/components/meliodastransparency/OwnReleases.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  JSONFile: "resource://gre/modules/JSONFile.sys.mjs",
});

const VERSION_LISTS = "https://product-details.mozilla.org/1.0";
const MOZILLA = "https://www.mozilla.org";
const FIXED_PROBLEMS = `${MOZILLA}/en-US/security/known-vulnerabilities/firefox/`;
const FILE_NAME = "meliodas-firefox-releases.json";
const FIRST_VERSION = "162.0";
const RELEASE_VERSION = /^\d+\.0(\.\d+)?$/;
const NOTICE_ADDRESS = /\/mfsa(\d{4}-\d+)\/$/;
const LEVELS = ["critical", "high", "moderate", "low"];
const FRESH_MS = 60 * 60 * 1000;

export function noticeAddress(notice) {
  return `${MOZILLA}/en-US/security/advisories/mfsa${notice}/`;
}

export function releaseNotesAddress(version) {
  return `https://www.firefox.com/en-US/firefox/${version}/releasenotes/`;
}

async function request(address) {
  const answer = await fetch(address, {
    cache: "no-cache",
    credentials: "omit",
    referrerPolicy: "no-referrer",
  });
  if (!answer.ok) {
    throw new Error(`${address} answered ${answer.status}`);
  }
  return answer;
}

async function requestPage(address) {
  const text = await (await request(address)).text();
  return new DOMParser().parseFromString(text, "text/html");
}

async function requestList(name) {
  return (await request(`${VERSION_LISTS}/${name}.json`)).json();
}

function isBetween(version, first, last) {
  return (
    Services.vc.compare(version, first) >= 0 &&
    Services.vc.compare(version, last) <= 0
  );
}

function noticeOf(heading) {
  const [entry] = heading.nextElementSibling?.querySelectorAll("a[href]") ?? [];
  const notice = NOTICE_ADDRESS.exec(entry?.getAttribute("href"))?.[1];
  const classes = entry?.querySelector(".level")?.classList;
  const level = LEVELS.find(name => classes?.contains(name)) ?? "";
  return { notice, level };
}

export function noticesByVersion(page) {
  const notices = new Map();
  for (const heading of page.querySelectorAll("h3[id^='firefox']")) {
    const number = heading.id.slice("firefox".length);
    const version = number.includes(".") ? number : `${number}.0`;
    const { notice, level } = noticeOf(heading);
    if (notice) {
      notices.set(version, { notice, level });
    }
  }
  if (!notices.has(FIRST_VERSION)) {
    throw new Error("Mozilla's list of fixed problems has a new shape");
  }
  return notices;
}

async function countFixes(notice) {
  const page = await requestPage(noticeAddress(notice));
  const count = page.querySelectorAll("h4[id^='CVE-']").length;
  if (!count) {
    throw new Error(`Mozilla's notice ${notice} has a new shape`);
  }
  return count;
}

async function requestReleases(known) {
  const [{ LATEST_FIREFOX_VERSION: latest }, major, minor, page] =
    await Promise.all([
      requestList("firefox_versions"),
      requestList("firefox_history_major_releases"),
      requestList("firefox_history_stability_releases"),
      requestPage(FIXED_PROBLEMS),
    ]);
  const dates = { ...major, ...minor };
  if (!RELEASE_VERSION.test(latest) || !dates[latest]) {
    throw new Error("Mozilla's version list has a new shape");
  }
  const notices = noticesByVersion(page);
  const counts = new Map(known.map(({ notice, fixes }) => [notice, fixes]));
  const versions = Object.keys(dates)
    .filter(version => RELEASE_VERSION.test(version))
    .filter(version => isBetween(version, FIRST_VERSION, latest))
    .sort((first, second) => Services.vc.compare(second, first));
  return Promise.all(
    versions.map(async version => {
      const { notice = "", level = "" } = notices.get(version) ?? {};
      const fixes = notice
        ? counts.get(notice) || (await countFixes(notice))
        : 0;
      return { version, date: dates[version], notice, level, fixes };
    })
  );
}

export const FirefoxReleases = {
  file: null,
  loading: null,
  checking: null,
  hasFailed: false,

  load() {
    this.loading ??= this.readFile();
    return this.loading;
  },

  async readFile() {
    this.file = new lazy.JSONFile({
      path: PathUtils.join(PathUtils.profileDir, FILE_NAME),
    });
    await this.file.load();
    const { data } = this.file;
    data.checkedAt ??= 0;
    data.releases ??= await OwnReleases.firefoxSeed();
  },

  get all() {
    return this.file.data.releases;
  },

  get checkedAt() {
    return this.file.data.checkedAt;
  },

  get isFresh() {
    return !this.hasFailed && Date.now() - this.checkedAt < FRESH_MS;
  },

  check() {
    this.checking ??= this.requestAndKeep().finally(() => {
      this.checking = null;
    });
    return this.checking;
  },

  async requestAndKeep() {
    await this.load();
    try {
      this.file.data.releases = await requestReleases(this.all);
      this.file.data.checkedAt = Date.now();
      this.hasFailed = false;
      this.file.saveSoon();
    } catch (error) {
      console.warn("Mozilla's release list could not be read", error);
      this.hasFailed = true;
    }
  },
};
