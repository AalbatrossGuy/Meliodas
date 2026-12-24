const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const FOLDER_NAME = "meliodas-sync";
const DAV = "DAV:";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);
const TRANSFERS = new Set(["GET", "PUT"]);
const TRANSFER_LIMIT_MS = 5 * 60 * 1000;
const ANSWER_LIMIT_MS = 60 * 1000;
const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 30 * 1000;
const RETRIES = 3;
const MULTI_STATUS = 207;
const ALREADY_EXISTS = 405;
const BUSY = new Set([423, 429, 502, 503, 504]);
const NOT_READABLE_YET = new Set([404, 409, 425]);
const MISSING_PARENT = new Set([404, 409]);
const GONE = new Set([404, 410]);
const LIST_HEADERS = {
  Depth: "1",
  "Content-Type": "application/xml; charset=utf-8",
};
const LIST_REQUEST =
  '<?xml version="1.0" encoding="utf-8"?>' +
  '<propfind xmlns="DAV:"><prop><resourcetype/></prop></propfind>';
const NOT_WEBDAV = "this address doesn’t lead to WebDAV storage";
const REFUSALS = {
  401: "the WebDAV address or app password was refused",
  403: "the WebDAV storage doesn’t allow this folder to be used",
  404: "the WebDAV address wasn’t found",
  405: NOT_WEBDAV,
  413: "the WebDAV storage doesn’t accept files this large",
  423: "a synced file is locked in the WebDAV storage",
  429: "the WebDAV storage got too many requests or wrong passwords; wait a while and check the app password",
  501: NOT_WEBDAV,
  503: "the WebDAV storage is busy or being updated",
  507: "the WebDAV storage is full",
};

function isSuccess(status) {
  return status >= 200 && status < 300;
}

function refusal(status) {
  const fallback = isSuccess(status)
    ? NOT_WEBDAV
    : `the WebDAV storage answered with error ${status}`;
  return new Error(REFUSALS[status] ?? fallback);
}

function baseAddress(address) {
  const url = URL.parse(address.trim());
  const isAllowed =
    url?.protocol === "https:" ||
    (url?.protocol === "http:" && LOCAL_HOSTS.has(url.hostname));
  if (!isAllowed) {
    throw new Error("the WebDAV address must start with https://");
  }
  if (url.username || url.password) {
    throw new Error("the WebDAV address can’t contain a name or password");
  }
  return url.origin + url.pathname.replace(/\/*$/, "/");
}

function basicSignIn(username, secret) {
  const bytes = new TextEncoder().encode(`${username}:${secret}`);
  return `Basic ${bytes.toBase64()}`;
}

function segmentsOf(path) {
  return [FOLDER_NAME, ...path.split("/").filter(Boolean)];
}

function foldersDownTo(folder) {
  return folder.map((name, index) => folder.slice(0, index + 1));
}

function waitBeforeRetry({ headers }, attempt) {
  const asked = headers.get("Retry-After");
  const seconds = Number(asked);
  const askedMs = Number.isNaN(seconds)
    ? Date.parse(asked) - Date.now()
    : seconds * 1000;
  return askedMs > 0 ? askedMs : FIRST_WAIT_MS * 2 ** attempt;
}

async function answerTo(url, request) {
  const limitMs = TRANSFERS.has(request.method)
    ? TRANSFER_LIMIT_MS
    : ANSWER_LIMIT_MS;
  const limit = new AbortController();
  const timer = lazy.setTimeout(() => limit.abort(), limitMs);
  try {
    const response = await fetch(url, {
      ...request,
      credentials: "omit",
      cache: "no-store",
      redirect: "manual",
      signal: limit.signal,
    });
    const { status, type, headers } = response;
    return { status, type, headers, bytes: await response.bytes() };
  } catch (cause) {
    const problem = limit.signal.aborted
      ? "took too long to answer"
      : "can’t be reached";
    throw new Error(`NetworkError: the WebDAV storage ${problem}`, { cause });
  } finally {
    lazy.clearTimeout(timer);
  }
}

function listedAddresses(bytes) {
  const text = new TextDecoder().decode(bytes);
  const answer = new DOMParser().parseFromString(text, "text/xml");
  const { namespaceURI, localName } = answer.documentElement;
  if (namespaceURI !== DAV || localName !== "multistatus") {
    throw new Error("the WebDAV storage sent an unreadable list of files");
  }
  return [...answer.getElementsByTagNameNS(DAV, "response")].map(
    entry => entry.getElementsByTagNameNS(DAV, "href")[0]?.textContent ?? ""
  );
}

function decodedSegments(segments) {
  try {
    return segments.map(decodeURIComponent);
  } catch {
    return [];
  }
}

function childName(address, folderUrl, folder) {
  const segments =
    URL.parse(address, folderUrl)?.pathname.split("/").filter(Boolean) ?? [];
  const lastSegments = decodedSegments(segments.slice(-folder.length - 1));
  const name = lastSegments.pop() ?? "";
  const isChild = lastSegments.join("/") === folder.join("/");
  const isFolderItself = name === folder.at(-1);
  return isChild && !isFolderItself && !name.includes("/") ? name : "";
}

export class WebDavStorage {
  constructor({ address, username, secret }) {
    this.address = baseAddress(address);
    this.signIn = basicSignIn(username, secret);
    this.knownFolders = new Set();
  }

  urlOf(segments) {
    return this.address + segments.map(encodeURIComponent).join("/");
  }

  folderUrlOf(folder) {
    return `${this.urlOf(folder)}/`;
  }

  async send(method, url, { headers, body } = {}) {
    const request = {
      method,
      body,
      headers: { ...headers, Authorization: this.signIn },
    };
    for (let attempt = 0; ; attempt += 1) {
      const answer = await answerTo(url, request);
      if (answer.type === "opaqueredirect") {
        throw new Error(
          "the WebDAV address leads to another address; enter that one instead"
        );
      }
      const waitMs = waitBeforeRetry(answer, attempt);
      const canRetry = attempt < RETRIES && waitMs <= LONGEST_WAIT_MS;
      if (!BUSY.has(answer.status) || !canRetry) {
        return answer;
      }
      await new Promise(resolve => lazy.setTimeout(resolve, waitMs));
    }
  }

  async childrenOf(folder) {
    const url = this.folderUrlOf(folder);
    const { status, bytes } = await this.send("PROPFIND", url, {
      headers: LIST_HEADERS,
      body: LIST_REQUEST,
    });
    if (status === 404) {
      return null;
    }
    if (status !== MULTI_STATUS) {
      throw refusal(status);
    }
    const names = listedAddresses(bytes).map(address =>
      childName(address, url, folder)
    );
    foldersDownTo(folder).forEach(known =>
      this.knownFolders.add(this.folderUrlOf(known))
    );
    return [...new Set(names.filter(Boolean))];
  }

  async makeFolder(folder) {
    const url = this.folderUrlOf(folder);
    if (this.knownFolders.has(url)) {
      return null;
    }
    const { status } = await this.send("MKCOL", url);
    const isThere =
      isSuccess(status) ||
      status === ALREADY_EXISTS ||
      (await this.childrenOf(folder));
    if (!isThere) {
      return status;
    }
    this.knownFolders.add(url);
    return null;
  }

  async put(path, bytes) {
    const segments = segmentsOf(path);
    for (const folder of foldersDownTo(segments.slice(0, -1))) {
      const refusedStatus = await this.makeFolder(folder);
      if (refusedStatus) {
        return refusedStatus;
      }
    }
    const { status } = await this.send("PUT", this.urlOf(segments), {
      headers: { "Content-Type": "application/octet-stream" },
      body: bytes,
    });
    return status;
  }

  async connect() {
    const root = segmentsOf("");
    if (await this.childrenOf(root)) {
      return;
    }
    const refusedStatus = await this.makeFolder(root);
    if (refusedStatus) {
      throw refusal(MISSING_PARENT.has(refusedStatus) ? 404 : refusedStatus);
    }
    if (!(await this.childrenOf(root))) {
      throw new Error(NOT_WEBDAV);
    }
  }

  async list(folder) {
    return (await this.childrenOf(segmentsOf(folder))) ?? [];
  }

  async read(path) {
    const { status, bytes } = await this.send(
      "GET",
      this.urlOf(segmentsOf(path))
    );
    if (NOT_READABLE_YET.has(status)) {
      return null;
    }
    if (!isSuccess(status)) {
      throw refusal(status);
    }
    return bytes;
  }

  async create(path, bytes) {
    let status = await this.put(path, bytes);
    if (MISSING_PARENT.has(status)) {
      this.knownFolders.clear();
      status = await this.put(path, bytes);
    }
    if (!isSuccess(status)) {
      throw refusal(status);
    }
  }

  async remove(paths) {
    for (const path of paths) {
      const { status } = await this.send(
        "DELETE",
        this.urlOf(segmentsOf(path))
      );
      if (!isSuccess(status) && !GONE.has(status)) {
        throw refusal(status);
      }
    }
  }
}
