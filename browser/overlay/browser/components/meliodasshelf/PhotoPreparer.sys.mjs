import { ShelfError } from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";
import { ShelfFiles } from "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
});

const CONVERTER = "/usr/bin/sips";
const HEIC = /\.hei[cf]$/i;
const REDRAWN_TYPES = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  avif: "image/jpeg",
};
const JPEG = "image/jpeg";
const WORKER_URL =
  "chrome://browser/content/meliodasshelf/photoWorker.mjs";

function extensionOf(name) {
  return name.split(".").at(-1).toLowerCase();
}

export function isHeic(name) {
  return HEIC.test(name);
}

export function canConvertHere() {
  return Services.appinfo.OS === "Darwin";
}

export function jpegName(name) {
  return `${name.replace(/\.[^.]+$/, "")}.jpg`;
}

export function canRedraw(name) {
  return extensionOf(name) in REDRAWN_TYPES;
}

export async function heicToJpeg(path) {
  const target = jpegName(path);
  const converter = await lazy.Subprocess.call({
    command: CONVERTER,
    arguments: [
      ...["-s", "format", "jpeg"],
      ...["-s", "formatOptions", "best"],
      path,
      ...["--out", target],
    ],
    stderr: "ignore",
  });
  const { exitCode } = await converter.wait();
  if (exitCode !== 0 || !(await IOUtils.exists(target))) {
    throw new ShelfError("photo-unreadable");
  }
  await IOUtils.remove(path);
  return target;
}

function redraw(photo, type, maxBytes) {
  const { promise, resolve, reject } = Promise.withResolvers();
  const worker = new ChromeWorker(WORKER_URL, { type: "module" });
  worker.onmessage = ({ data }) =>
    data ? resolve(data) : reject(new ShelfError("photo-unreadable"));
  worker.onerror = () => reject(new ShelfError("photo-unreadable"));
  worker.postMessage({ photo, type, maxBytes });
  return promise.finally(() => worker.terminate());
}

export async function redrawPhoto(path, { maxBytes }) {
  const name = PathUtils.filename(path);
  const photo = await File.createFromFileName(path);
  const type = REDRAWN_TYPES[extensionOf(name)];
  const redrawn = await redraw(photo, type, maxBytes);
  const redrawnName = redrawn.type === JPEG ? jpegName(name) : name;
  return ShelfFiles.writeBeside(path, redrawnName, redrawn);
}
