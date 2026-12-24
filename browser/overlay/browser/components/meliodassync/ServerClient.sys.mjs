import { SyncAuth } from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import { noticeStore } from "moz-src:///browser/components/meliodassync/StoreIdentity.sys.mjs";

const UPLOAD_PART_RECORDS = 500;
const UPLOAD_PART_BYTES = 8 * 1024 * 1024;
const MAX_ANSWER_BYTES = 16 * 1024 * 1024;
const MAX_PULL_BYTES = 512 * 1024 * 1024;
const MAX_PULL_PAGES = 2000;
const STALE_SIGN_IN = new Set([401, 403]);
const REFUSALS = {
  403: () => {
    const { accountName } = SyncAuth;
    const account = accountName ? `The account “${accountName}”` : "Your account";
    return `${account} isn’t allowed to sync yet. It needs the sync role in Keycloak`;
  },
  413: () => "the sync storage for this account is full",
};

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

function requestError(method, path, status) {
  const message =
    REFUSALS[status]?.() ??
    `${method} ${path.replace(/\?.*/, "")} failed: ${status}`;
  return Object.assign(new Error(message), { status });
}

async function readJson(response, allowance) {
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of response.body) {
    allowance.bytes -= chunk.length;
    if (allowance.bytes < 0) {
      throw new Error("the sync server sent too much at once");
    }
    text += decoder.decode(chunk, { stream: true });
  }
  return JSON.parse(text + decoder.decode());
}

async function send(
  path,
  { method = "GET", body, allowance = { bytes: MAX_ANSWER_BYTES } } = {}
) {
  let response = await sendOnce(path, method, body);
  if (STALE_SIGN_IN.has(response.status)) {
    SyncAuth.expireAccessToken();
    response = await sendOnce(path, method, body);
  }
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw requestError(method, path, response.status);
  }
  return response.status === 204 ? null : readJson(response, allowance);
}

function uploadParts(records) {
  const parts = [];
  let partBytes = Infinity;
  for (const record of records) {
    const isFull =
      partBytes + record.payload.length > UPLOAD_PART_BYTES ||
      parts.at(-1).length >= UPLOAD_PART_RECORDS;
    if (isFull) {
      parts.push([]);
      partBytes = 0;
    }
    parts.at(-1).push(record);
    partBytes += record.payload.length;
  }
  return parts;
}

function uploadQuery({ seenCursor, batch, isLast, total }) {
  const query = new URLSearchParams({ device: SyncSettings.deviceId });
  if (seenCursor !== null) {
    query.set("if_cursor", seenCursor);
  }
  if (batch) {
    query.set("batch", batch);
    query.set("commit", isLast);
    query.set("total", total);
  }
  return query;
}

export const ServerClient = {
  async fetchChanges(
    collection,
    since,
    { excludeOwn = false, pageSize = 0 } = {}
  ) {
    const records = [];
    const allowance = { bytes: MAX_PULL_BYTES };
    const query = new URLSearchParams({
      ...(excludeOwn && { exclude_device: SyncSettings.deviceId }),
      ...(pageSize && { limit: pageSize }),
    });
    let cursor = since;
    for (let pageCount = 0; pageCount < MAX_PULL_PAGES; pageCount += 1) {
      query.set("since", cursor);
      const page = await send(`/v1/collections/${collection}/records?${query}`, {
        allowance,
      });
      if (!page) {
        return null;
      }
      noticeStore(page, cursor);
      page.records.forEach(record => records.push(record));
      const isStuck = page.more && page.cursor <= cursor;
      cursor = page.cursor;
      if (!page.more) {
        return { records, cursor, time: page.time };
      }
      if (isStuck) {
        break;
      }
    }
    throw new Error("the sync server never finished its answer");
  },

  fetchRecord(collection, recordId) {
    return send(
      `/v1/collections/${collection}/records/${encodeURIComponent(recordId)}`
    );
  },

  async upload(collection, records, { seenCursor = null } = {}) {
    const parts = uploadParts(records);
    const batch = parts.length > 1 ? crypto.randomUUID() : "";
    const total = new Set(records.map(({ id }) => id)).size;
    let answer = null;
    for (const part of parts) {
      const isLast = part === parts.at(-1);
      const query = uploadQuery({ seenCursor, batch, isLast, total });
      answer = await send(`/v1/collections/${collection}/records?${query}`, {
        method: "POST",
        body: { records: part },
      });
    }
    return answer;
  },

  async fetchKeyBundles() {
    const bundle = await send("/v1/keys");
    return bundle ? [bundle] : [];
  },

  async useKeyBundle() {},

  storeKeyBundle(bundle, replace) {
    return send("/v1/keys", { method: "PUT", body: { ...bundle, replace } });
  },

  registerDevice(sealedDetails) {
    return send(`/v1/devices/${SyncSettings.deviceId}`, {
      method: "PUT",
      body: { name: sealedDetails, platform: "" },
    });
  },

  listDevices() {
    return send("/v1/devices");
  },

  removeDevice(deviceId) {
    return send(`/v1/devices/${deviceId}`, { method: "DELETE" });
  },
};
