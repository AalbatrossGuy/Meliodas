const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  pageLosses:
    "moz-src:///browser/components/meliodasparking/PageLosses.sys.mjs",
});

export class SleepCheckChild extends JSWindowActorChild {
  wasReported = false;

  handleEvent({ isTrusted }) {
    if (isTrusted && !this.wasReported) {
      this.wasReported = true;
      this.sendAsyncMessage("SleepCheck:Typed");
    }
  }

  receiveMessage() {
    return lazy.pageLosses(this.document).length > 0;
  }
}
