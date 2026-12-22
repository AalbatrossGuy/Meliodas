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
const MAX_SEALED_LENGTH = 1024 * 1024;
const REFUSED_SETTING = "pagesRefused";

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
  const sealed = await pages.sealed({ id, fields });
  if (sealed.payload.length > MAX_SEALED_LENGTH) {
    throw Object.assign(new Error("saved page too large"), { status: TOO_LARGE });
  }
  await uploadPictures(pictures, page);
  await pages.send([sealed]);
  await PageStore.markSynced(id);
}

async function isRefused(pages, pictures, page, refusedIds) {
  if (page.isRemoved) {
    await uploadRemoval(pages, pictures, page);
    return false;
  }
  if (refusedIds.has(page.id)) {
    return true;
  }
  try {
    await uploadPage(pages, pictures, page);
    return false;
  } catch (error) {
    if (error.status !== TOO_LARGE) {
      throw error;
    }
    return true;
  }
}

async function uploadUnsynced(pages, pictures, refusedIds) {
  const stillRefused = [];
  for (const id of await PageStore.unsynced()) {
    const page = await PageStore.get(id);
    if (await isRefused(pages, pictures, page, refusedIds)) {
      stillRefused.push(id);
    }
  }
  return stillRefused;
}

export const PagesEngine = {
  name: "saved pages",
  collections: [PAGES, PICTURES],

  async hasPending() {
    const refusedIds = new Set(SyncSettings.storedJson(REFUSED_SETTING, []));
    const unsynced = await PageStore.unsynced();
    return unsynced.some(id => !refusedIds.has(id));
  },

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
    const refused = await uploadUnsynced(
      pages,
      pictures,
      new Set(SyncSettings.storedJson(REFUSED_SETTING, []))
    );
    SyncSettings.storeJson(REFUSED_SETTING, refused);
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
