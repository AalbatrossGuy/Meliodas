import {
  canConvertHere,
  canRedraw,
  heicToJpeg,
  isHeic,
  jpegName,
  redrawPhoto,
} from "moz-src:///browser/components/meliodasshelf/PhotoPreparer.sys.mjs";
import { PdfShrinker } from "moz-src:///browser/components/meliodasshelf/PdfShrinker.sys.mjs";
import { ShelfError } from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";
import { ShelfFiles } from "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs";
import { ShelfStore } from "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs";

const PDF = /\.pdf$/i;
const UNCLEANABLE =
  /\.(?:dng|tiff?|cr[23]|nef|arw|raf|orf|rw2|jxl|hif|mp4|mov|m4v|3gp|avi|mkv|webm|mts|m2ts)$/i;

async function sizeOf(path) {
  return (await IOUtils.stat(path)).size;
}

async function fetchCopy(shelf, item, options) {
  const { signal } = options;
  if (isHeic(item.name) && !canConvertHere() && shelf.downloadConverted) {
    const response = await shelf.downloadConverted(item, signal);
    return ShelfFiles.save(response, jpegName(item.name), options);
  }
  return ShelfFiles.save(
    await shelf.download(item, signal),
    item.name,
    options
  );
}

async function preparePhoto(path, { keepsLocation, maxBytes }) {
  const photo = isHeic(path) ? await heicToJpeg(path) : path;
  if (UNCLEANABLE.test(photo) && !keepsLocation) {
    throw new ShelfError("photo-unreadable");
  }
  const isTooBig = maxBytes > 0 && (await sizeOf(photo)) > maxBytes;
  return canRedraw(photo) && (!keepsLocation || isTooBig)
    ? redrawPhoto(photo, { maxBytes })
    : photo;
}

async function shrinkPdf(path, options) {
  const { stirling } = ShelfStore.connections;
  const isTooBig =
    options.maxBytes > 0 && (await sizeOf(path)) > options.maxBytes;
  return isTooBig && stirling
    ? new PdfShrinker(stirling).shrink(path, options.maxBytes, options)
    : path;
}

export async function prepareItem(shelf, item, options) {
  if (item.isLocal && !options.maxBytes) {
    return { path: item.path, size: item.size, isOriginal: true };
  }
  let path = await fetchCopy(shelf, item, options);
  try {
    path = PDF.test(path)
      ? await shrinkPdf(path, options)
      : await preparePhoto(path, options);
  } catch (error) {
    await ShelfFiles.discard(path);
    throw error;
  }
  const size = await sizeOf(path);
  return {
    path,
    size,
    isTooBig: options.maxBytes > 0 && size > options.maxBytes,
  };
}
