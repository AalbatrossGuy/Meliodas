import { SyncAuth } from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const UPLOAD_BATCH_SIZE = 500;

export class StoreChanged extends Error {
  constructor(storeId) {
    super("the sync server holds a different set of records");
    this.storeId = storeId;
  }
}

function noticeStore(page, askedSince) {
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

async function sendOnce(path, method, body) {
  const token = await SyncAuth.validAccessToken();
  const headers = { Authorization: `Bearer ${token}` };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  return fetch(SyncSettings.serverUrl + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function send(path, { method = "GET", body } = {}) {
  let response = await sendOnce(path, method, body);
  if (response.status === 401) {
    SyncAuth.expireAccessToken();
    response = await sendOnce(path, method, body);
  }
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const error = new Error(`${method} ${path} failed: ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

export const SyncClient = {
  async fetchChanges(
    collection,
    since,
    { excludeOwn = false, pageSize = 0 } = {}
  ) {
    const records = [];
    let cursor = since;
    let more = true;
    const exclusion = excludeOwn
      ? `&exclude_device=${encodeURIComponent(SyncSettings.deviceId)}`
      : "";
    const limit = pageSize ? `&limit=${pageSize}` : "";
    while (more) {
      const page = await send(
        `/v1/collections/${collection}/records?since=${cursor}${exclusion}${limit}`
      );
      if (!page) {
        return null;
      }
      noticeStore(page, cursor);
      records.push(...page.records);
      cursor = page.cursor;
      more = page.more;
    }
    return { records, cursor };
  },

  fetchRecord(collection, recordId) {
    return send(
      `/v1/collections/${collection}/records/${encodeURIComponent(recordId)}`
    );
  },

  async upload(collection, records) {
    for (let start = 0; start < records.length; start += UPLOAD_BATCH_SIZE) {
      const device = encodeURIComponent(SyncSettings.deviceId);
      await send(`/v1/collections/${collection}/records?device=${device}`, {
        method: "POST",
        body: { records: records.slice(start, start + UPLOAD_BATCH_SIZE) },
      });
    }
  },

  fetchKeyBundle() {
    return send("/v1/keys");
  },

  storeKeyBundle(bundle, replace) {
    return send("/v1/keys", { method: "PUT", body: { ...bundle, replace } });
  },

  registerDevice() {
    return send(`/v1/devices/${SyncSettings.deviceId}`, {
      method: "PUT",
      body: { name: SyncSettings.deviceName, platform: Services.appinfo.OS },
    });
  },

  listDevices() {
    return send("/v1/devices");
  },

  removeDevice(deviceId) {
    return send(`/v1/devices/${deviceId}`, { method: "DELETE" });
  },
};
