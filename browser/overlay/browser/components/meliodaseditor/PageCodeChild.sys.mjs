import { PageCodeRunner } from "moz-src:///browser/components/meliodaseditor/PageCodeRunner.sys.mjs";

export class PageCodeChild extends JSWindowActorChild {
  runner = null;

  receiveMessage({ name, data }) {
    this.runner ??= new PageCodeRunner(this.contentWindow);
    if (name === "PageCode:Style") {
      this.runner.applyStyle(data);
      return null;
    }
    return this.runner.run(data);
  }
}
