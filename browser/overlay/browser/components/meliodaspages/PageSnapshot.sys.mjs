const PICTURE_TYPE = "image/webp";
const QUALITIES = [0.6, 0.35, 0.15];
const STRIP_HEIGHT = 2000;
const MAX_HEIGHT = 16000;
const TARGET_WIDTH = 1000;
const MAX_STRIP_BYTES = 350 * 1024;

async function compress(bitmap) {
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close();
  for (const quality of QUALITIES) {
    const blob = await canvas.convertToBlob({ type: PICTURE_TYPE, quality });
    if (blob.size <= MAX_STRIP_BYTES) {
      return new Uint8Array(await blob.arrayBuffer());
    }
  }
  return null;
}

export async function pageSnapshot(page, { width, height }) {
  const scale = Math.min(1, TARGET_WIDTH / width);
  const fullHeight = Math.min(height, MAX_HEIGHT);
  const strips = [];
  for (let top = 0; top < fullHeight; top += STRIP_HEIGHT) {
    const area = new DOMRect(
      0,
      top,
      width,
      Math.min(STRIP_HEIGHT, fullHeight - top)
    );
    const bitmap = await page.drawSnapshot(area, scale, "white", {
      resetScrollPosition: true,
    });
    const bytes = await compress(bitmap);
    if (bytes) {
      strips.push({ name: `view-${strips.length}`, bytes });
    }
  }
  return strips;
}
