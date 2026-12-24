import {
  canConvertHere,
  heicToJpeg,
  isHeic,
} from "moz-src:///browser/components/meliodasshelf/PhotoPreparer.sys.mjs";
import {
  MAX_BYTES,
  previewKind,
} from "moz-src:///browser/components/meliodasshelf/PreviewKinds.sys.mjs";
import { PreviewPage } from "moz-src:///browser/components/meliodasshelf/PreviewPage.sys.mjs";
import { ShelfFiles } from "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const PICTURE_WIDTH = 560;
const TEXT_LENGTH = 1200;
const AT_ONCE = 3;
const MAX_KEPT = 150;
const KEEP_MS = 10 * 60 * 1000;

const kept = new Map();
const waiting = [];
let runningCount = 0;
let forgetTimer = 0;

function forgetLater() {
  lazy.clearTimeout(forgetTimer);
  forgetTimer = lazy.setTimeout(() => kept.clear(), KEEP_MS);
}

function startNext() {
  while (runningCount < AT_ONCE && waiting.length) {
    const { work, signal, resolve, reject } = waiting.shift();
    if (signal?.aborted) {
      resolve(null);
      continue;
    }
    runningCount++;
    work()
      .then(resolve, reject)
      .finally(() => {
        runningCount--;
        startNext();
      });
  }
}

function whenFree(work, signal) {
  const { promise, resolve, reject } = Promise.withResolvers();
  waiting.push({ work, signal, resolve, reject });
  startNext();
  return promise;
}

async function limitedBytes(response) {
  const declared = Number(response.headers.get("Content-Length")) || 0;
  if (declared > MAX_BYTES) {
    await response.body?.cancel();
    return null;
  }
  const chunks = [];
  let received = 0;
  for await (const chunk of response.body) {
    received += chunk.length;
    if (received > MAX_BYTES) {
      return null;
    }
    chunks.push(chunk);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

async function convertedHeic(response, name, signal) {
  const path = await ShelfFiles.save(response, name, { signal });
  let photo = path;
  try {
    photo = await heicToJpeg(path);
    return await IOUtils.read(photo);
  } finally {
    await ShelfFiles.discard(photo);
  }
}

async function make(item, fetchFile, signal) {
  const kind = previewKind(item);
  const isUnreadable = isHeic(item.name) && !canConvertHere();
  if (!kind || isUnreadable) {
    return null;
  }
  const response = await fetchFile();
  const bytes = isHeic(item.name)
    ? await convertedHeic(response, item.name, signal)
    : await limitedBytes(response);
  if (!bytes) {
    return null;
  }
  return kind === "text"
    ? new TextDecoder().decode(bytes.subarray(0, TEXT_LENGTH * 4)).slice(0, TEXT_LENGTH)
    : PreviewPage.draw(kind, bytes, PICTURE_WIDTH);
}

export const Previews = {
  async of(key, item, fetchFile, signal) {
    forgetLater();
    if (kept.has(key)) {
      return kept.get(key);
    }
    const preview = await whenFree(
      () => make(item, fetchFile, signal),
      signal
    );
    if (preview) {
      kept.set(key, preview);
      if (kept.size > MAX_KEPT) {
        kept.delete(kept.keys().next().value);
      }
    }
    return preview;
  },
};
