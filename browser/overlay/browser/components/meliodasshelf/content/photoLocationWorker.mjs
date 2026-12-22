import { removeLocation } from "chrome://browser/content/meliodasshelf/photoLocation.mjs";

async function writeCleanCopy({ source, target }) {
  const bytes = await IOUtils.read(source);
  if (!removeLocation(bytes)) {
    return "none";
  }
  if (removeLocation(bytes)) {
    return "kept";
  }
  const { lastModified } = await IOUtils.stat(source);
  await IOUtils.write(target, bytes);
  await IOUtils.setModificationTime(target, lastModified);
  return "cleaned";
}

self.onmessage = async ({ data }) => {
  self.postMessage(await writeCleanCopy(data).catch(() => "kept"));
};
