import { PageCodeRunner } from "moz-src:///browser/components/meliodaseditor/PageCodeRunner.sys.mjs";

export class KeptCodeChild extends JSWindowActorChild {
  async handleEvent() {
    const { document, contentWindow } = this;
    const { css, javascript } = await this.sendQuery("KeptCode:Get");
    if (document !== this.document) {
      return;
    }
    const runner = new PageCodeRunner(contentWindow);
    if (css) {
      runner.applyStyle(css);
    }
    if (!javascript) {
      return;
    }
    await document.documentReadyForIdle;
    const problem = document === this.document && runner.run(javascript);
    if (problem) {
      contentWindow.console.error(problem.message);
    }
  }
}
