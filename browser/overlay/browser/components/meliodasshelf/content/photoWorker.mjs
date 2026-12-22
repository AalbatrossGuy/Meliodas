const JPEG = "image/jpeg";
const FULL_QUALITY = 0.92;
const SMALLER_QUALITIES = [0.85, 0.7, 0.55, 0.4];
const SHRINK_STEP = 0.75;
const MIN_SIDE = 200;

function draw(image, scale) {
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(image.width * scale)),
    Math.max(1, Math.round(image.height * scale))
  );
  canvas
    .getContext("2d")
    .drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function smallEnough(image, maxBytes) {
  let smallest = null;
  for (
    let scale = 1;
    Math.min(image.width, image.height) * scale >= MIN_SIDE || scale === 1;
    scale *= SHRINK_STEP
  ) {
    const canvas = draw(image, scale);
    for (const quality of SMALLER_QUALITIES) {
      smallest = await canvas.convertToBlob({ type: JPEG, quality });
      if (smallest.size <= maxBytes) {
        return smallest;
      }
    }
  }
  return smallest;
}

async function redraw({ photo, type, maxBytes }) {
  const image = await createImageBitmap(photo);
  const redrawn = await draw(image, 1).convertToBlob({
    type,
    quality: FULL_QUALITY,
  });
  const isTooBig = maxBytes > 0 && redrawn.size > maxBytes;
  return isTooBig ? smallEnough(image, maxBytes) : redrawn;
}

self.onmessage = async ({ data }) => {
  self.postMessage(await redraw(data).catch(() => null));
};
