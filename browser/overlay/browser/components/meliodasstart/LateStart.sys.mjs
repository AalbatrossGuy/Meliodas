const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  EarlyRequests:
    "moz-src:///browser/components/meliodasstart/EarlyRequests.sys.mjs",
});

const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const COMPONENTS = "moz-src:///browser/components";

const LATE_PARTS = [
  { name: "SelfAudit", folder: "meliodasaudit", watchesWindows: true },
  { name: "AccountLedger", folder: "meliodasaccounts" },
  { name: "SavedPages", folder: "meliodaspages", watchesWindows: true },
  { name: "MeliodasEditor", folder: "meliodaseditor", watchesWindows: true },
  { name: "TabParking", folder: "meliodasparking", watchesWindows: true },
  { name: "SearchTuning", folder: "meliodassearch", watchesWindows: true },
  { name: "DownloadVerifier", folder: "meliodasdownloads" },
  { name: "Paperwork", folder: "meliodaspaperwork" },
  { name: "HomeShelf", folder: "meliodasshelf" },
  { name: "SleepingTabs", folder: "meliodassleep" },
];

function idle() {
  return new Promise(resolve => ChromeUtils.idleDispatch(resolve));
}

function readyWindows() {
  return lazy.BrowserWindowTracker.orderedWindows.filter(
    win => win.gBrowserInit?.delayedStartupFinished
  );
}

function start({ name, folder, watchesWindows }) {
  const { [name]: part } = ChromeUtils.importESModule(
    `${COMPONENTS}/${folder}/${name}.sys.mjs`
  );
  part.init();
  if (watchesWindows) {
    readyWindows().forEach(win => part.observe(win, WINDOW_READY_TOPIC));
  }
}

export const LateStart = {
  isFinished: false,

  async run() {
    for (const part of LATE_PARTS) {
      await idle();
      try {
        start(part);
      } catch (error) {
        console.error(`Meliodas start: ${part.name} failed`, error);
      }
    }
    lazy.EarlyRequests.handOver();
    this.isFinished = true;
  },
};
