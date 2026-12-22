import { askChoice } from "chrome://browser/content/meliodaseditor/questions.mjs";

const { EditorProblem } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorProblem.sys.mjs"
);
const { EditorSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorSettings.sys.mjs"
);
const { MeliodasEditor } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/MeliodasEditor.sys.mjs"
);
const { SiteCode } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/SiteCode.sys.mjs"
);
const { isSensitiveHost } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasparking/SensitiveSites.sys.mjs"
);

const ACTOR_NAME = "PageCode";
const APPLY_DELAY_MS = 300;

const element = id => document.getElementById(id);

export class PageTrial {
  constructor(workspace, { isPrivate, onProblem }) {
    this.workspace = workspace;
    this.isPrivate = isPrivate;
    this.onProblem = onProblem;
    this.page = null;
    this.file = null;
    this.site = "";
    this.applyTimer = null;
    element("run-on-page").addEventListener("click", () =>
      this.attempt(() => this.run())
    );
    element("keep-for-site").addEventListener("click", () =>
      this.attempt(() => this.keep())
    );
    element("end-trial").addEventListener("click", () => this.end());
  }

  async attempt(work) {
    try {
      await work();
    } catch (error) {
      this.onProblem(error);
    }
  }

  async start(file) {
    this.end();
    const tab = MeliodasEditor.pageBeside(
      window.browsingContext.topChromeWindow
    );
    if (!tab) {
      throw new EditorProblem("no-page");
    }
    const { currentURI, browsingContext } = tab.linkedBrowser;
    const page = browsingContext.currentWindowGlobal;
    if (isSensitiveHost(currentURI.host)) {
      throw new EditorProblem("sensitive-site", { site: currentURI.host });
    }
    this.site = Services.eTLD.getSchemelessSite(currentURI);
    const isScript = file.language === "JavaScript";
    if (isScript && !(await this.acceptsRisk())) {
      return;
    }
    if (browsingContext.currentWindowGlobal !== page) {
      throw new EditorProblem("page-changed");
    }
    this.page = page;
    this.file = file;
    element("trial").hidden = false;
    element("run-on-page").hidden = !isScript;
    element("keep-for-site").hidden = this.isPrivate;
    element("trial-text").textContent = await document.l10n.formatValue(
      isScript ? "editor-trial-script" : "editor-trial-style",
      { site: currentURI.host }
    );
    if (!isScript) {
      await this.applyStyle();
    }
  }

  async acceptsRisk() {
    if (EditorSettings.isScriptAllowedOn(this.site)) {
      return true;
    }
    const choice = await askChoice("editor-ask-script", { site: this.site }, [
      "cancel",
      "understood",
    ]);
    if (choice === "understood" && !this.isPrivate) {
      EditorSettings.allowScriptOn(this.site);
    }
    return choice === "understood";
  }

  currentPage() {
    const isGone =
      !this.page ||
      this.page.isClosed ||
      this.page.browsingContext?.currentWindowGlobal !== this.page;
    if (isGone) {
      this.end();
      throw new EditorProblem("page-changed");
    }
    return this.page.getActor(ACTOR_NAME);
  }

  edited(file) {
    if (file !== this.file || file.language !== "CSS") {
      return;
    }
    clearTimeout(this.applyTimer);
    this.applyTimer = setTimeout(
      () => this.attempt(() => this.applyStyle()),
      APPLY_DELAY_MS
    );
  }

  applyStyle() {
    return this.currentPage().sendQuery(
      "PageCode:Style",
      this.workspace.textOf(this.file)
    );
  }

  async run() {
    const problem = await this.currentPage().sendQuery(
      "PageCode:Run",
      this.workspace.textOf(this.file)
    );
    if (problem) {
      throw new EditorProblem("page-script", problem);
    }
  }

  async keep() {
    const { language } = this.file;
    await SiteCode.init();
    const isReplacing = Boolean(SiteCode.find(this.site, language));
    const question =
      language === "CSS" ? "editor-ask-keep-style" : "editor-ask-keep-script";
    const choice = await askChoice(
      question,
      { site: this.site, isReplacing: isReplacing ? "yes" : "no" },
      ["cancel", "keep"]
    );
    if (choice === "keep") {
      const code = this.workspace.textOf(this.file);
      await SiteCode.keep(this.site, language, code);
    }
  }

  end() {
    clearTimeout(this.applyTimer);
    if (this.file?.language === "CSS" && !this.page?.isClosed) {
      try {
        this.page.getActor(ACTOR_NAME).sendQuery("PageCode:Style", "").catch(
          () => {}
        );
      } catch {}
    }
    this.page = null;
    this.file = null;
    element("trial").hidden = true;
  }
}
