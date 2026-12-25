const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  LateStart: "moz-src:///browser/components/meliodasstart/LateStart.sys.mjs",
});

const WINDOW_READY_TOPIC = "browser-delayed-startup-finished";
const REQUEST_TOPIC = "http-on-modify-request";
const MAX_KEPT_REQUESTS = 2000;

export const EarlyRequests = {
  channels: [],
  isWatching: false,

  init() {
    Services.obs.addObserver(this, REQUEST_TOPIC);
    Services.obs.addObserver(this, WINDOW_READY_TOPIC);
    this.isWatching = true;
  },

  observe(channel, topic) {
    if (topic === WINDOW_READY_TOPIC) {
      Services.obs.removeObserver(this, WINDOW_READY_TOPIC);
      lazy.LateStart.run();
      return;
    }
    if (this.channels.length < MAX_KEPT_REQUESTS) {
      this.channels.push(channel);
    }
  },

  handOver() {
    if (this.isWatching) {
      Services.obs.removeObserver(this, REQUEST_TOPIC);
      this.isWatching = false;
    }
    const { channels } = this;
    this.channels = [];
    return channels;
  },
};
