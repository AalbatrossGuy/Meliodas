import { NewTabSettings } from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";

const FILE_NAME = "meliodas-newtab-picture.png";

function picturePath() {
  return PathUtils.join(PathUtils.profileDir, FILE_NAME);
}

export const NewTabPicture = {
  async read() {
    if (!NewTabSettings.pictureVersion) {
      return "";
    }
    try {
      const bytes = await IOUtils.read(picturePath());
      return `data:image/png;base64,${bytes.toBase64()}`;
    } catch (error) {
      console.error("The new tab picture couldn't be read", error);
      return "";
    }
  },

  async save(bytes) {
    await IOUtils.write(picturePath(), bytes, {
      tmpPath: `${picturePath()}.tmp`,
    });
    NewTabSettings.pictureVersion += 1;
  },

  async remove() {
    NewTabSettings.pictureVersion = 0;
    await IOUtils.remove(picturePath(), { ignoreAbsent: true });
  },
};
