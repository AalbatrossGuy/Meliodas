import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

export class StoreChanged extends Error {
  constructor(storeId) {
    super("the synced data is a different set than before");
    this.storeId = storeId;
  }
}

export function noticeStore(page, askedSince) {
  const knownStoreId = SyncSettings.storeId;
  const servedStoreId = page.store ?? "";
  const isOtherStore = Boolean(
    servedStoreId && knownStoreId && servedStoreId !== knownStoreId
  );
  if (isOtherStore || page.cursor < askedSince) {
    throw new StoreChanged(servedStoreId);
  }
  if (servedStoreId && !knownStoreId) {
    SyncSettings.storeId = servedStoreId;
  }
}
