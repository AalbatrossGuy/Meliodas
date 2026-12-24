const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  SyncScheduler:
    "moz-src:///browser/components/meliodassync/SyncScheduler.sys.mjs",
});

const SYNC_STATUS_TOPIC = "meliodas-sync:status";
const CALM_SYNC_STATES = new Set(["idle", "off", "syncing"]);

export class ToolAttention {
  #window;

  constructor(window) {
    this.#window = window;
    Services.obs.addObserver(this, SYNC_STATUS_TOPIC);
    window.addEventListener(
      "unload",
      () => Services.obs.removeObserver(this, SYNC_STATUS_TOPIC),
      { once: true }
    );
    this.observe();
  }

  observe() {
    const { state, errors } = lazy.SyncScheduler.status;
    const needsAttention = !CALM_SYNC_STATES.has(state) || errors.length > 0;
    this.#window.document.documentElement.toggleAttribute(
      "meliodas-sync-attention",
      needsAttention
    );
  }
}
