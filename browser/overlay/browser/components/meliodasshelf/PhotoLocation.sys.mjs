import { isHomeService } from "moz-src:///browser/components/meliodasshelf/HomeServices.sys.mjs";
import { ShelfFiles } from "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs";
import { PhotoCopies } from "moz-src:///browser/components/meliodasshelf/PhotoCopies.sys.mjs";
import { OriginalPhotoSites } from "moz-src:///browser/components/meliodasshelf/OriginalPhotoSites.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  FileUtils: "resource://gre/modules/FileUtils.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
  PhotoLocationNote:
    "moz-src:///browser/components/meliodasshelf/PhotoLocationNote.sys.mjs",
});

const ENABLED_PREF = "meliodas.photoLocation.enabled";
const WORKER_URL =
  "chrome://browser/content/meliodasshelf/photoLocationWorker.mjs";
const MAX_BYTES = 100 * 1024 * 1024;
const MAX_WAIT_MS = 30000;
const UNCHECKED = /\.(?:heic|heif|tiff?|png|webp|avif|mp4|mov|m4v)$/i;

function isWebAddress(address) {
  return address.schemeIs("https") || address.schemeIs("http");
}

function isWebUpload(context) {
  const page = context.top.currentWindowGlobal;
  const principal = context.currentWindowGlobal.documentPrincipal;
  const isWebFrame = principal.isNullPrincipal || isWebAddress(principal);
  return isWebFrame && isWebAddress(page.documentURI);
}

async function isJpegFile(path) {
  const { type } = await IOUtils.stat(path);
  if (type !== "regular") {
    return false;
  }
  const start = await IOUtils.read(path, { maxBytes: 3 });
  return start[0] === 0xff && start[1] === 0xd8 && start[2] === 0xff;
}

function writeCleanCopy(source, target) {
  const { promise, resolve } = Promise.withResolvers();
  const worker = new ChromeWorker(WORKER_URL, { type: "module" });
  worker.onmessage = ({ data }) => resolve(data);
  worker.onerror = () => resolve("kept");
  const giveUp = lazy.setTimeout(resolve, MAX_WAIT_MS, "kept");
  worker.postMessage({ source, target });
  return promise.finally(() => {
    lazy.clearTimeout(giveUp);
    worker.terminate();
  });
}

async function cleanJpeg(file) {
  const { size } = await IOUtils.stat(file.path);
  if (size > MAX_BYTES) {
    return { file, outcome: "kept" };
  }
  const folder = await ShelfFiles.freshFolder();
  const target = PathUtils.join(folder, file.leafName);
  const outcome = await writeCleanCopy(file.path, target);
  if (outcome !== "cleaned") {
    await IOUtils.remove(folder, { recursive: true });
    return { file, outcome };
  }
  ShelfFiles.rememberSource(folder, file.parent.path);
  return { file: new lazy.FileUtils.File(target), outcome };
}

async function cleanedOrOriginal(file) {
  const isJpeg = await isJpegFile(file.path).catch(() => false);
  if (!isJpeg) {
    const outcome = UNCHECKED.test(file.leafName) ? "unchecked" : "none";
    return { file, outcome };
  }
  try {
    return await cleanJpeg(file);
  } catch (error) {
    console.error("A photo was passed on unchanged", error.name);
    return { file, outcome: "kept" };
  }
}

async function wantsOriginals(context) {
  const page = context.top.currentWindowGlobal.documentPrincipal;
  const frame = context.currentWindowGlobal.documentPrincipal;
  return OriginalPhotoSites.has(page) || isHomeService([page, frame]);
}

function showNote(context, results) {
  const browser = context.top.embedderElement;
  if (!browser?.documentGlobal.gBrowser) {
    return;
  }
  const count = wanted =>
    results.filter(({ outcome }) => outcome === wanted).length;
  lazy.PhotoLocationNote.show(browser, context.top.currentWindowGlobal, {
    kept: count("kept"),
    cleaned: count("cleaned"),
    unchecked: count("unchecked"),
  }).catch(console.error);
}

function deleteCopiesAfter(page, files, results) {
  const copies = results
    .map(result => result.file)
    .filter(file => !files.includes(file))
    .map(file => file.path);
  if (copies.length) {
    PhotoCopies.deleteAfterPage(page, copies);
  }
}

export const PhotoLocation = {
  async clean(context, files) {
    if (
      !Services.prefs.getBoolPref(ENABLED_PREF, true) ||
      !isWebUpload(context) ||
      (await wantsOriginals(context))
    ) {
      return files;
    }
    const page = context.top.currentWindowGlobal;
    const results = [];
    for (const file of files) {
      results.push(await cleanedOrOriginal(file));
    }
    deleteCopiesAfter(page, files, results);
    showNote(context, results);
    return results.map(result => result.file);
  },
};
