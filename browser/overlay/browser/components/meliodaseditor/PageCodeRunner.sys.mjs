const CODE_NAME = "Meliodas Editor";

export class PageCodeRunner {
  constructor(window) {
    this.window = window;
    this.sheet = null;
    this.mark = Services.uuid.generateUUID().number;
  }

  applyStyle(css) {
    const { windowUtils } = this.window;
    if (this.sheet) {
      windowUtils.removeSheetUsingURIString(
        this.sheet,
        windowUtils.AUTHOR_SHEET
      );
      this.sheet = null;
    }
    if (css) {
      const markedCss = `/*${this.mark}*/${css}`;
      this.sheet = `data:text/css;charset=utf-8,${encodeURIComponent(markedCss)}`;
      windowUtils.loadSheetUsingURIString(this.sheet, windowUtils.AUTHOR_SHEET);
    }
  }

  run(code) {
    const pageRights = new Cu.Sandbox(this.window, {
      sandboxPrototype: this.window,
      sameZoneAs: this.window,
      wantXrays: false,
      sandboxName: CODE_NAME,
    });
    try {
      Cu.evalInSandbox(code, pageRights, "latest", CODE_NAME, 1);
      return null;
    } catch (error) {
      return {
        message: `${error.name}: ${error.message}`,
        line: error.lineNumber ?? 0,
      };
    }
  }
}
