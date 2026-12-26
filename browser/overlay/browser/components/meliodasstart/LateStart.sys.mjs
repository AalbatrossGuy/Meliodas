const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  BrowserWindowTracker: "resource:///modules/BrowserWindowTracker.sys.mjs",
  EarlyRequests:
    "moz-src:///browser/components/meliodasstart/EarlyRequests.sys.mjs",
});

const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const COMPONENTS = "moz-src:///browser/components";

const LONGEST_WAIT_MS = 2000;

const LATE_PARTS = [
  { name: "DownloadVerifier", folder: "meliodasdownloads" },
  { name: "SelfAudit", folder: "meliodasaudit", watchesWindows: true },
  { name: "AccountLedger", folder: "meliodasaccounts" },
  { name: "SavedPages", folder: "meliodaspages", watchesWindows: true },
  { name: "MeliodasEditor", folder: "meliodaseditor", watchesWindows: true },
  { name: "TabParking", folder: "meliodasparking", watchesWindows: true },
  { name: "SearchTuning", folder: "meliodassearch", watchesWindows: true },
  { name: "Paperwork", folder: "meliodaspaperwork" },
  { name: "HomeShelf", folder: "meliodasshelf" },
  { name: "SleepingTabs", folder: "meliodassleep" },
  { name: "UnusedMemory", folder: "meliodassleep" },
  { name: "InstallLog", folder: "meliodastransparency" },
  { name: "DraftReturn", folder: "meliodasforms" },
  { name: "UpdateNews", folder: "meliodasupdate" },
];

function idleUntil(deadline) {
  const timeout = Math.max(deadline - Date.now(), 1);
  return new Promise(resolve => ChromeUtils.idleDispatch(resolve, { timeout }));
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
  isStarted: false,
  isFinished: false,

  async run() {
    if (this.isStarted) {
      return;
    }
    this.isStarted = true;
    const deadline = Date.now() + LONGEST_WAIT_MS;
    for (const part of LATE_PARTS) {
      try {
        start(part);
      } catch (error) {
        console.error(`Meliodas start: ${part.name} failed`, error);
      }
      await idleUntil(deadline);
    }
    lazy.EarlyRequests.handOver();
    this.isFinished = true;
  },
};
