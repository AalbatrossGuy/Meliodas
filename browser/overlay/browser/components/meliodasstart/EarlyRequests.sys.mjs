const REQUEST_TOPIC = "http-on-modify-request";
const MAX_KEPT_REQUESTS = 2000;

export const EarlyRequests = {
  channels: [],
  isWatching: false,

  init() {
    Services.obs.addObserver(this, REQUEST_TOPIC);
    this.isWatching = true;
  },

  observe(channel) {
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
