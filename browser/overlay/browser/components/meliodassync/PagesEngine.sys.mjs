import { PageStore } from "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs";
import { SyncAuth } from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import { SyncKeys } from "moz-src:///browser/components/meliodassync/SyncKeys.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { SyncedCollection } from "moz-src:///browser/components/meliodassync/SyncRecords.sys.mjs";

const PAGES = "pages";
const PICTURES = "page-pictures";
const CURSOR_NAME = "pages";
const PULL_PAGE_SIZE = 20;
const TOO_LARGE = 422;

function pictureId(id, name) {
  return `${id}.${name}`;
}

async function uploadPictures(pictures, { id, pictureNames }) {
  for (const name of pictureNames) {
    const bytes = await PageStore.picture(id, name);
    if (bytes) {
      const fields = { data: bytes.toBase64() };
      await pictures.push([{ id: pictureId(id, name), fields }]);
    }
  }
}

async function uploadRemoval(pages, pictures, { id, pictureNames }) {
  const removed = { deleted: true };
  await pictures.push(
    pictureNames.map(name => ({ id: pictureId(id, name), fields: removed }))
  );
  await pages.push([{ id, fields: removed }]);
  await PageStore.erase(id);
}

async function uploadPage(pages, pictures, page) {
  const { id, address, site, title, byline, article, body } = page;
  const { pictureNames, savedAt } = page;
  await uploadPictures(pictures, page);
  const addressKeys = await PageStore.addressKeys(id);
  const fields = {
    address,
    site,
    title,
    byline,
    article,
    body,
    pictureNames,
    savedAt,
    addressKeys,
  };
  await pages.push([{ id, fields }]);
  await PageStore.markSynced(id);
}

export const PagesEngine = {
  name: "saved pages",

  async sync(rootKey) {
    const pages = await SyncedCollection.open(rootKey, PAGES);
    const pictures = await SyncedCollection.open(rootKey, PICTURES);
    const since = SyncSettings.cursor(CURSOR_NAME);
    const changes = await pages.pull(since, { pageSize: PULL_PAGE_SIZE });
    if (!changes) {
      return;
    }
    if (since === 0) {
      await PageStore.markUnsyncedExcept(changes.records.map(({ id }) => id));
    }
    for (const { id, fields } of changes.records) {
      await PageStore.applyRemote(id, fields);
    }
    SyncSettings.setCursor(CURSOR_NAME, changes.cursor);
    const refused = [];
    for (const id of await PageStore.unsynced()) {
      const page = await PageStore.get(id);
      const upload = page.isRemoved ? uploadRemoval : uploadPage;
      try {
        await upload(pages, pictures, page);
      } catch (error) {
        if (error.status !== TOO_LARGE) {
          throw error;
        }
        refused.push(id);
      }
    }
    if (refused.length) {
      throw new Error(`${refused.length} saved pages are too large to sync`);
    }
  },

  async fetchPicture(id, name) {
    const canFetch =
      SyncSettings.isConfigured &&
      (await SyncAuth.isSignedIn()) &&
      (await SyncKeys.hasLocalRootKey());
    if (!canFetch) {
      return null;
    }
    const pictures = await SyncedCollection.open(
      await SyncKeys.rootKey(),
      PICTURES
    );
    const fields = await pictures.fetch(pictureId(id, name)).catch(() => null);
    if (!fields?.data) {
      return null;
    }
    const bytes = Uint8Array.fromBase64(fields.data);
    await PageStore.keepPicture(id, { name, bytes });
    return bytes;
  },
};
