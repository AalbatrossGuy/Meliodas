import { AcceptRules } from "moz-src:///browser/components/meliodasshelf/AcceptRules.sys.mjs";
import { ShelfFiles } from "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs";
import { ShelfStore } from "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
  PhotoLocation:
    "moz-src:///browser/components/meliodasshelf/PhotoLocation.sys.mjs",
});

const ENABLED_PREF = "meliodas.shelf.enabled";
const PANEL_URL = "chrome://browser/content/meliodasshelf/panel.html";
const PANEL_FEATURES = "resizable=no";
const NATIVE_PICKER = "@mozilla.org/filepicker;1";
const { modeOpen, modeOpenMultiple, returnCancel, returnOK } =
  Ci.nsIFilePicker;
const PASSED_ON = [
  "addToRecentDocs",
  "capture",
  "defaultExtension",
  "defaultString",
  "displaySpecialDirectory",
  "filterIndex",
  "okButtonLabel",
];

function tabBoxFor(context) {
  const browser = context.top.embedderElement;
  const gBrowser = browser?.documentGlobal.gBrowser;
  return gBrowser?.getTabForBrowser?.(browser)
    ? gBrowser.getTabDialogBox(browser)
    : null;
}

export class UploadPicker {
  QueryInterface = ChromeUtils.generateQI(["nsIFilePicker"]);

  filterCalls = [];
  rawFilters = [];
  addToRecentDocs = false;
  capture = Ci.nsIFilePicker.captureNone;
  defaultExtension = "";
  defaultString = "";
  displayDirectory = null;
  displaySpecialDirectory = "";
  filterIndex = 0;
  okButtonLabel = "";
  chosenFiles = [];

  init(context, title, mode) {
    this.context = context;
    this.title = title;
    this.mode = mode;
  }

  isModeSupported() {
    return Promise.resolve(true);
  }

  appendFilters(mask) {
    this.filterCalls.push(["appendFilters", mask]);
  }

  appendFilter(title, filter) {
    this.filterCalls.push(["appendFilter", title, filter]);
  }

  appendRawFilter(filter) {
    this.rawFilters.push(filter);
    this.filterCalls.push(["appendRawFilter", filter]);
  }

  get file() {
    return this.chosenFiles[0] ?? null;
  }

  get fileURL() {
    return this.file ? Services.io.newFileURI(this.file) : null;
  }

  get files() {
    const files = Cc["@mozilla.org/array;1"].createInstance(
      Ci.nsIMutableArray
    );
    this.chosenFiles.forEach(file => files.appendElement(file));
    return files.enumerate();
  }

  open(callback) {
    this.choose(callback).catch(error => {
      console.error("Home shelf panel failed", error);
      this.openNative(callback);
    });
  }

  async choose(callback) {
    await ShelfStore.init();
    const isFilePick = [modeOpen, modeOpenMultiple].includes(this.mode);
    const isWanted =
      Services.prefs.getBoolPref(ENABLED_PREF, true) && ShelfStore.hasShelves;
    const tabBox = isFilePick && isWanted ? tabBoxFor(this.context) : null;
    if (!tabBox) {
      this.openNative(callback);
      return;
    }
    const answer = { copies: [], keepsLocation: false, usesComputer: false };
    const { closedPromise } = tabBox.open(
      PANEL_URL,
      { features: PANEL_FEATURES },
      {
        answer,
        acceptsMany: this.mode === modeOpenMultiple,
        rules: new AcceptRules(this.rawFilters),
      }
    );
    await closedPromise;
    if (answer.usesComputer) {
      this.openNative(callback);
      return;
    }
    this.chosenFiles = await this.filesFrom(answer);
    callback.done(this.chosenFiles.length ? returnOK : returnCancel);
  }

  async filesFrom({ copies, keepsLocation }) {
    const files = copies.map(({ path }) => new lazy.FileUtils.File(path));
    const originals = files.filter((_file, index) => copies[index].isOriginal);
    if (!originals.length || keepsLocation) {
      return files;
    }
    const cleaned = await lazy.PhotoLocation.clean(this.context, originals);
    return files.map(file =>
      originals.includes(file) ? cleaned[originals.indexOf(file)] : file
    );
  }

  openNative(callback) {
    const picker = Cc[NATIVE_PICKER].createInstance(Ci.nsIFilePicker);
    picker.init(this.context, this.title, this.mode);
    for (const [method, ...values] of this.filterCalls) {
      picker[method](...values);
    }
    for (const name of PASSED_ON) {
      if (this[name]) {
        picker[name] = this[name];
      }
    }
    const folder = ShelfFiles.folderToShow(this.displayDirectory);
    if (folder) {
      picker.displayDirectory = folder;
    }
    picker.open(result => this.takeNativeFiles(picker, result, callback));
  }

  async takeNativeFiles(picker, result, callback) {
    try {
      if (result === returnCancel) {
        return;
      }
      this.chosenFiles =
        this.mode === modeOpenMultiple
          ? [...picker.files].map(file => file.QueryInterface(Ci.nsIFile))
          : [picker.file].filter(Boolean);
      if ([modeOpen, modeOpenMultiple].includes(this.mode)) {
        ShelfFiles.lastPickedFolder = this.chosenFiles[0]?.parent.path;
        this.chosenFiles = await lazy.PhotoLocation.clean(
          this.context,
          this.chosenFiles
        );
      }
    } catch (error) {
      console.error("A chosen file was passed on unchanged", error.name);
    } finally {
      callback.done(result);
    }
  }
}
