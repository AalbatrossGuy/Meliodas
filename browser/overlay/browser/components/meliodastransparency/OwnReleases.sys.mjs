import { platformName } from "moz-src:///browser/components/meliodasupdate/SignedNotice.sys.mjs";

const LIST = "chrome://browser/content/meliodastransparency/releases.json";

let loading = null;

function loadList() {
  loading ??= fetch(LIST).then(answer => answer.json());
  return loading;
}

export function currentVersion() {
  return Services.prefs.getStringPref("meliodas.version", "");
}

function buildDate() {
  const [, year, month, day] = /^(\d{4})(\d\d)(\d\d)/.exec(
    Services.appinfo.appBuildID
  );
  return `${year}-${month}-${day}`;
}

function thisBuild() {
  return {
    version: currentVersion(),
    engine: Services.appinfo.platformVersion,
    date: buildDate(),
    isUnlisted: true,
  };
}

export const OwnReleases = {
  async firefoxSeed() {
    return (await loadList()).firefox;
  },

  async all() {
    const { meliodas } = await loadList();
    const [system] = platformName().split("-");
    const releases = meliodas.map(({ buildIds, ...release }) => ({
      ...release,
      buildId: buildIds[system] ?? "",
    }));
    const current = thisBuild();
    const isListed = releases.some(
      ({ version, engine }) =>
        version === current.version && engine === current.engine
    );
    return isListed ? releases : [current, ...releases];
  },
};

export function firstReleaseWith(engineVersion, releases) {
  return releases.findLast(
    ({ engine }) => Services.vc.compare(engine, engineVersion) >= 0
  );
}
