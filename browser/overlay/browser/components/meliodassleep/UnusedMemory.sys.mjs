import { clearTimeout, setTimeout } from "resource://gre/modules/Timer.sys.mjs";
import { XPCOMUtils } from "resource://gre/modules/XPCOMUtils.sys.mjs";

const lazy = {};
XPCOMUtils.defineLazyServiceGetter(
  lazy,
  "powerManager",
  "@mozilla.org/power/powermanagerservice;1",
  Ci.nsIPowerManagerService
);

const RESTED = "user-interaction-inactive-non-synthesized";
const RETURNED = "user-interaction-active-non-synthesized";
const REST_BEFORE_FREEING_MS = 5 * 60 * 1000;
const KEEPS_VISITED_PAGES = "unused-memory";
const PLAYING_TOPICS = ["audio-playing", "video-playing"];

function isPlaying() {
  return PLAYING_TOPICS.some(
    topic => lazy.powerManager.getWakeLockState(topic) !== "unlocked"
  );
}

export const UnusedMemory = {
  timer: null,
  isFreed: false,

  init() {
    Services.obs.addObserver(this, RESTED);
    Services.obs.addObserver(this, RETURNED);
    this.wait();
  },

  observe(_subject, topic) {
    if (topic === RETURNED) {
      clearTimeout(this.timer);
      this.timer = null;
      this.isFreed = false;
    } else if (!this.timer && !this.isFreed) {
      this.wait();
    }
  },

  wait() {
    this.timer = setTimeout(() => {
      this.timer = null;
      this.free();
    }, REST_BEFORE_FREEING_MS);
  },

  free() {
    if (isPlaying()) {
      this.wait();
      return;
    }
    this.isFreed = true;
    Services.obs.notifyObservers(null, "memory-pressure", KEEPS_VISITED_PAGES);
    Services.obs.notifyObservers(null, "memory-pressure-stop");
  },
};
