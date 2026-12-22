import { pdfText } from "moz-src:///browser/components/meliodaspaperwork/PdfText.sys.mjs";

const LINKS_PREF = "print.save_as_pdf.links.enabled";
const PAPER_WIDTH_INCHES = 8.27;
const PAPER_HEIGHT_INCHES = 11.69;
const MARGIN_INCHES = 0.4;

function printSettings(path, origin) {
  const {
    kOutputDestinationFile,
    kOutputFormatPDF,
    kPaperSizeInches,
  } = Ci.nsIPrintSettings;
  const settings = Cc["@mozilla.org/gfx/printsettings-service;1"]
    .getService(Ci.nsIPrintSettingsService)
    .createNewPrintSettings();
  return Object.assign(settings, {
    isInitializedFromPrinter: true,
    isInitializedFromPrefs: true,
    printSilent: true,
    printerName: "",
    outputFormat: kOutputFormatPDF,
    outputDestination: kOutputDestinationFile,
    toFileName: path,
    paperSizeUnit: kPaperSizeInches,
    paperWidth: PAPER_WIDTH_INCHES,
    paperHeight: PAPER_HEIGHT_INCHES,
    marginTop: MARGIN_INCHES,
    marginBottom: MARGIN_INCHES,
    marginLeft: MARGIN_INCHES,
    marginRight: MARGIN_INCHES,
    shrinkToFit: true,
    printBGColors: true,
    printBGImages: true,
    headerStrLeft: "",
    headerStrCenter: "",
    headerStrRight: "",
    footerStrLeft: origin,
    footerStrCenter: "",
    footerStrRight: "&D",
  });
}

async function printWithoutLinks(browsingContext, settings) {
  const defaults = Services.prefs.getDefaultBranch("");
  defaults.setBoolPref(LINKS_PREF, false);
  try {
    await browsingContext.print(settings);
  } finally {
    defaults.setBoolPref(LINKS_PREF, true);
  }
}

async function lacksNumber(path, number) {
  if (!number) {
    return false;
  }
  const text = (await pdfText(path)).replace(/\s/g, "");
  return !text.includes(number.replace(/\s/g, ""));
}

export async function pageToPdf({ browsingContext, currentURI }, number) {
  const folder = await IOUtils.createUniqueDirectory(
    PathUtils.tempDir,
    "meliodas-paperwork"
  );
  const path = PathUtils.join(folder, "page.pdf");
  try {
    await printWithoutLinks(
      browsingContext,
      printSettings(path, currentURI.prePath)
    );
    return {
      bytes: await IOUtils.read(path),
      isIncomplete: await lacksNumber(path, number),
    };
  } finally {
    await IOUtils.remove(folder, { recursive: true, ignoreAbsent: true });
  }
}
