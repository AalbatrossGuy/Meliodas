const REQUEST_TOPIC = "http-on-modify-request";

export const EarlyRequests = {
  channels: [],

  init() {
    Services.obs.addObserver(this, REQUEST_TOPIC);
  },

  observe(channel) {
    this.channels.push(channel);
  },

  handOver() {
    Services.obs.removeObserver(this, REQUEST_TOPIC);
    const { channels } = this;
    this.channels = [];
    return channels;
  },
};
