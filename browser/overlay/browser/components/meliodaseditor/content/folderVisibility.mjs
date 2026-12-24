const { EditorSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorSettings.sys.mjs"
);

const NARROW_QUERY = "(max-width: 900px)";

const element = id => document.getElementById(id);

export class FolderVisibility {
  constructor() {
    this.narrow = matchMedia(NARROW_QUERY);
    this.narrow.addEventListener("change", () => this.restore());
    element("toggle-folders").addEventListener("click", () => {
      this.choose(false);
      element("show-folders").focus();
    });
    element("show-folders").addEventListener("click", () => {
      this.choose(true);
      element("toggle-folders").focus();
    });
  }

  show(isShown) {
    element("folders").hidden = !isShown;
    element("show-folders").hidden = isShown;
  }

  choose(isShown) {
    if (!this.narrow.matches) {
      EditorSettings.set("showsFolders", isShown);
    }
    this.show(isShown);
  }

  restore() {
    this.show(!this.narrow.matches && EditorSettings.all().showsFolders);
  }
}
