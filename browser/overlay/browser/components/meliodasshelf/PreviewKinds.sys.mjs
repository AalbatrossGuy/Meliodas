import { isHeic } from "moz-src:///browser/components/meliodasshelf/PhotoPreparer.sys.mjs";

const PICTURES = /\.(?:jpe?g|png|gif|webp|avif|bmp|ico)$/i;
const PDF = /\.pdf$/i;
const TEXTS = /\.(?:txt|md|csv|json|log|xml|ya?ml|ini|srt|tex)$/i;
const MAX_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_BYTES = 1024 * 1024;

export function previewKind({ name, size = 0 }) {
  if (size > MAX_BYTES) {
    return "";
  }
  if (PDF.test(name)) {
    return "pdf";
  }
  if (PICTURES.test(name) || isHeic(name)) {
    return "picture";
  }
  return TEXTS.test(name) && size <= MAX_TEXT_BYTES ? "text" : "";
}

export function isPicture({ name, type = "" }) {
  return type.startsWith("image/") || PICTURES.test(name) || isHeic(name);
}

export { MAX_BYTES };
