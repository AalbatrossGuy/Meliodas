const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  PrivateBrowsingUtils:
    "resource://gre/modules/PrivateBrowsingUtils.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const ACTOR_NAME = "MeliodasForms";
const LONGEST_WAIT_MS = 1000;
const NOTHING = { long: false, short: false };

function ordinaryBrowsers() {
  return lazy.BrowserWindowTracker.orderedWindows
    .filter(win => !lazy.PrivateBrowsingUtils.isWindowPrivate(win))
    .flatMap(win => win.gBrowser.browsers)
    .filter(({ browsingContext }) => browsingContext);
}

function askFrame(context) {
  const actor = context.currentWindowGlobal?.getExistingActor(ACTOR_NAME);
  if (!actor) {
    return NOTHING;
  }
  return Promise.race([
    actor.sendQuery("MeliodasForms:Unsent").catch(() => NOTHING),
    new Promise(resolve =>
      lazy.setTimeout(() => resolve(NOTHING), LONGEST_WAIT_MS)
    ),
  ]);
}

async function askTab({ browsingContext, contentTitle }) {
  const frames = browsingContext.getAllBrowsingContextsInSubtree();
  const answers = await Promise.all(frames.map(askFrame));
  return {
    title: contentTitle,
    isLong: answers.some(({ long }) => long),
    isShort: answers.some(({ short }) => short),
  };
}

export async function unsentText() {
  const tabs = await Promise.all(ordinaryBrowsers().map(askTab));
  const long = tabs.filter(({ isLong }) => isLong);
  const short = tabs.filter(({ isShort }) => isShort);
  const written = long.length ? long : short;
  if (!written.length) {
    return null;
  }
  return {
    canKeep: long.length > 0,
    count: written.length,
    title: written[0].title,
  };
}
