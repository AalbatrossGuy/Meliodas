const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  pageLosses:
    "moz-src:///browser/components/meliodasparking/PageLosses.sys.mjs",
});

const SHORTEST_KEPT_MEDIA_SECONDS = 60;
const SMALLEST_KEPT_CANVAS_PX = 200 * 200;

function isHalfway({ currentTime, duration, ended }) {
  return currentTime > 0 && !ended && duration > SHORTEST_KEPT_MEDIA_SECONDS;
}

function isLarge({ clientWidth, clientHeight }) {
  return clientWidth * clientHeight >= SMALLEST_KEPT_CANVAS_PX;
}

function isUsed(document) {
  return (
    Array.from(document.querySelectorAll("video, audio")).some(isHalfway) ||
    (document.hasBeenUserGestureActivated &&
      Array.from(document.querySelectorAll("canvas")).some(isLarge))
  );
}

export class SleepCheckChild extends JSWindowActorChild {
  wasReported = false;

  handleEvent({ isTrusted }) {
    if (isTrusted && !this.wasReported) {
      this.wasReported = true;
      this.sendAsyncMessage("SleepCheck:Typed");
    }
  }

  receiveMessage({ name }) {
    if (name === "SleepCheck:Work") {
      return lazy.pageLosses(this.document).filter(loss => loss !== "live");
    }
    return isUsed(this.document) || lazy.pageLosses(this.document).length > 0;
  }
}
