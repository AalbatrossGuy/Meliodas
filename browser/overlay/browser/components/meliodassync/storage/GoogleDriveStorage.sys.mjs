import {
  GoogleSignIn,
  askGoogle,
  googleSetting,
  isBusyStatus,
  jsonOf,
  signedOutError,
} from "moz-src:///browser/components/meliodassync/storage/GoogleSignIn.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const API_ADDRESS = "https://www.googleapis.com";
const OWN_FOLDER = "appDataFolder";
const FILE_TYPE = "application/octet-stream";
const PAGE_SIZE = 1000;
const IDS_AT_ONCE = 100;
const ATTEMPTS = 3;
const FIRST_PAUSE_MS = 1000;
const CONTENT_LIMIT_MS = 2 * 60 * 1000;
const LISTING_DELAY_MS = 10 * 60 * 1000;
const SECOND_LISTING_MS = 2 * 60 * 1000;
const FULL_LISTING_MS = 60 * 60 * 1000;
const NOT_SIGNED_IN = 401;
const NOT_FOUND = 404;
const ALREADY_THERE = 409;
const STORAGE_FULL = 413;
const TOO_MANY_REQUESTS = 429;
const RATE_LIMITS = new Set([
  "rateLimitExceeded",
  "userRateLimitExceeded",
  "dailyLimitExceeded",
]);

function pauseAfter(attempt) {
  const pauseMs = FIRST_PAUSE_MS * (2 ** (attempt - 1) + Math.random());
  return new Promise(resolve => lazy.setTimeout(resolve, pauseMs));
}

async function withRetries(action) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await action();
    } catch (error) {
      if (!error.isTemporary || attempt === ATTEMPTS) {
        throw error;
      }
    }
    await pauseAfter(attempt);
  }
}

function refusal(answer) {
  const { status } = answer;
  const reason = jsonOf(answer).error?.errors?.[0]?.reason;
  if (status === NOT_SIGNED_IN) {
    return Object.assign(signedOutError(), { isTemporary: true });
  }
  if (reason === "storageQuotaExceeded") {
    return Object.assign(new Error("your Google Drive is full"), {
      status: STORAGE_FULL,
    });
  }
  if (RATE_LIMITS.has(reason) || isBusyStatus(status)) {
    return Object.assign(new Error("Google Drive is busy, sync tries later"), {
      status: TOO_MANY_REQUESTS,
      isTemporary: true,
    });
  }
  return Object.assign(
    new Error(`Google Drive refused a request: ${reason ?? status}`),
    { status }
  );
}

class KnownFiles {
  paths = new Map();
  ids = new Map();

  add(id, path) {
    this.paths.set(id, path);
    if (!this.ids.has(path)) {
      this.ids.set(path, new Set());
    }
    this.ids.get(path).add(id);
  }

  drop(id) {
    const path = this.paths.get(id);
    const sameName = this.ids.get(path);
    this.paths.delete(id);
    sameName?.delete(id);
    if (sameName?.size === 0) {
      this.ids.delete(path);
    }
  }

  idsOf(path) {
    return [...(this.ids.get(path) ?? [])];
  }

  children(folder) {
    const prefix = folder ? `${folder}/` : "";
    const names = [...this.ids.keys()]
      .filter(path => path.startsWith(prefix))
      .map(path => path.slice(prefix.length).split("/", 1)[0]);
    return [...new Set(names)];
  }
}

class DriveFolder {
  known = new KnownFiles();
  arrivals = new Map();
  removed = new Set();
  spareIds = [];
  plannedIds = new Map();
  changeToken = "";
  fullListingAt = 0;
  refreshing = null;

  constructor(refreshToken) {
    this.refreshToken = refreshToken;
  }

  async sendOnce(address, { headers, accepted = [], ...options } = {}) {
    const accessToken = await GoogleSignIn.accessToken(this.refreshToken);
    const answer = await askGoogle(address, {
      ...options,
      headers: { ...headers, Authorization: `Bearer ${accessToken}` },
    });
    if (answer.isOk || accepted.includes(answer.status)) {
      return answer;
    }
    if (answer.status === NOT_SIGNED_IN) {
      GoogleSignIn.forgetAccess(this.refreshToken, accessToken);
    }
    throw refusal(answer);
  }

  addressOf(path, query = {}) {
    const root = googleSetting("api", API_ADDRESS);
    return `${root}${path}?${new URLSearchParams(query)}`;
  }

  send(path, query, options) {
    return withRetries(() =>
      this.sendOnce(this.addressOf(path, query), options)
    );
  }

  async sendForJson(path, query) {
    return jsonOf(await this.send(path, query));
  }

  refresh() {
    this.refreshing ??= this.update().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  async update() {
    if (!this.changeToken) {
      await this.start();
      return;
    }
    await this.followChanges();
    if (Date.now() >= this.fullListingAt) {
      await this.listEverything();
      this.fullListingAt = Date.now() + FULL_LISTING_MS;
    }
  }

  async start() {
    const { startPageToken } = await this.sendForJson(
      "/drive/v3/changes/startPageToken",
      { fields: "startPageToken" }
    );
    await this.listEverything();
    this.changeToken = startPageToken;
    this.fullListingAt = Date.now() + SECOND_LISTING_MS;
  }

  async pages(path, query, firstPageToken) {
    const pages = [];
    let pageToken = firstPageToken;
    do {
      const page = await this.sendForJson(path, {
        spaces: OWN_FOLDER,
        pageSize: PAGE_SIZE,
        ...query,
        ...(pageToken && { pageToken }),
      });
      pages.push(page);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return pages;
  }

  async listEverything() {
    const pages = await this.pages("/drive/v3/files", {
      fields: "nextPageToken,files(id,name)",
    });
    const listed = new KnownFiles();
    for (const { id, name } of pages.flatMap(({ files }) => files)) {
      if (!this.removed.has(id)) {
        listed.add(id, name);
      }
    }
    for (const [id, arrivedAt] of this.arrivals) {
      if (Date.now() - arrivedAt < LISTING_DELAY_MS) {
        listed.add(id, this.known.paths.get(id));
      } else {
        this.arrivals.delete(id);
      }
    }
    this.known = listed;
  }

  async followChanges() {
    const pages = await this.changePages();
    for (const change of pages.flatMap(({ changes }) => changes)) {
      if (change.removed) {
        this.noteRemoval(change.fileId);
      } else if (change.file) {
        this.noteArrival(change.fileId, change.file.name);
      }
    }
    this.changeToken = pages.at(-1).newStartPageToken;
  }

  async changePages() {
    const query = {
      includeRemoved: true,
      fields:
        "nextPageToken,newStartPageToken,changes(fileId,removed,file(name))",
    };
    try {
      return await this.pages("/drive/v3/changes", query, this.changeToken);
    } catch (error) {
      if (!error.isTemporary) {
        this.changeToken = "";
      }
      throw error;
    }
  }

  noteArrival(id, path) {
    if (this.removed.has(id) || this.known.paths.has(id)) {
      return;
    }
    this.known.add(id, path);
    this.arrivals.set(id, Date.now());
  }

  noteRemoval(id) {
    this.known.drop(id);
    this.arrivals.delete(id);
    this.removed.add(id);
  }

  async idsOf(path) {
    if (!this.known.ids.has(path)) {
      await this.refresh();
    }
    return this.known.idsOf(path);
  }

  async plannedId(path) {
    if (!this.plannedIds.has(path)) {
      if (!this.spareIds.length) {
        const { ids } = await this.sendForJson("/drive/v3/files/generateIds", {
          count: IDS_AT_ONCE,
          space: OWN_FOLDER,
        });
        this.spareIds = ids;
      }
      this.plannedIds.set(path, this.spareIds.pop());
    }
    return this.plannedIds.get(path);
  }

  async upload(id, path, bytes) {
    const opened = await this.sendOnce(
      this.addressOf("/upload/drive/v3/files", { uploadType: "resumable" }),
      {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=UTF-8" },
        body: JSON.stringify({
          id,
          name: path,
          mimeType: FILE_TYPE,
          parents: [OWN_FOLDER],
        }),
        accepted: [ALREADY_THERE],
      }
    );
    if (opened.status === ALREADY_THERE) {
      return;
    }
    await this.sendOnce(opened.headers.get("Location"), {
      method: "PUT",
      headers: { "Content-Type": FILE_TYPE },
      body: bytes,
      limitMs: CONTENT_LIMIT_MS,
      accepted: [ALREADY_THERE],
    });
  }

  async create(path, bytes) {
    if (!this.changeToken) {
      await this.refresh();
    }
    if (this.known.ids.has(path)) {
      return;
    }
    const id = await this.plannedId(path);
    await withRetries(() => this.upload(id, path, bytes));
    this.plannedIds.delete(path);
    this.noteArrival(id, path);
  }

  async contentOf(id) {
    const answer = await this.send(
      `/drive/v3/files/${id}`,
      { alt: "media" },
      { limitMs: CONTENT_LIMIT_MS, accepted: [NOT_FOUND] }
    );
    return answer.isOk ? answer.bytes : null;
  }

  async remove(path) {
    for (const id of await this.idsOf(path)) {
      await this.send(
        `/drive/v3/files/${id}`,
        {},
        { method: "DELETE", accepted: [NOT_FOUND] }
      );
      this.noteRemoval(id);
    }
  }
}

let openFolder = null;

function folderFor(refreshToken) {
  if (openFolder?.refreshToken !== refreshToken) {
    openFolder = new DriveFolder(refreshToken);
  }
  return openFolder;
}

export class GoogleDriveStorage {
  constructor({ secret }) {
    this.folder = folderFor(secret);
  }

  connect() {
    return this.folder.refresh();
  }

  async list(folder) {
    await this.folder.refresh();
    return this.folder.known.children(folder);
  }

  async read(path) {
    for (const id of await this.folder.idsOf(path)) {
      const bytes = await this.folder.contentOf(id);
      if (bytes) {
        return bytes;
      }
    }
    return null;
  }

  async create(path, bytes) {
    await this.folder.create(path, bytes);
  }

  async remove(paths) {
    for (const path of paths) {
      await this.folder.remove(path);
    }
  }
}
