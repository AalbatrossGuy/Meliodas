const QUIET_COLLECTIONS = new Set(["meta", "devices"]);

export const ACTIVITY_TOPIC = "meliodas-sync:activity";

export const SyncActivity = {
  lastSealed: "",
  current: null,

  begin(kind) {
    this.current = { kind, sent: 0, received: 0 };
  },

  noteSent(collection, sealed) {
    this.lastSealed = sealed.at(-1).payload;
    if (this.current && !QUIET_COLLECTIONS.has(collection)) {
      this.current.sent += sealed.length;
    }
  },

  noteReceived(collection, count) {
    if (this.current && !QUIET_COLLECTIONS.has(collection)) {
      this.current.received += count;
    }
  },

  finish() {
    const activity = this.current;
    this.current = null;
    if (activity?.sent || activity?.received) {
      Services.obs.notifyObservers(
        { wrappedJSObject: activity },
        ACTIVITY_TOPIC
      );
    }
  },
};
