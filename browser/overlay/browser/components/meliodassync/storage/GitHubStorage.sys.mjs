const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const DEFAULT_API = "https://api.github.com";
const API_VERSION = "2026-03-10";
const JSON_FORMAT = "application/vnd.github+json";
const RAW_FORMAT = "application/vnd.github.raw+json";
const REPOSITORY_NAME = /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/;
const FOLDER_NAME = "meliodas-sync";
const COMMIT_MESSAGE = "Update";
const FILE_MODE = "100644";
const NO_FILES = '{"tree":[]}';

const REQUEST_LIMIT_MS = 30 * 1000;
const TRANSFER_LIMIT_MS = 3 * 60 * 1000;
const WRITE_GAP_MS = 1000;
const MOST_ATTEMPTS = 8;
const LONGEST_RETRY_PAUSE_MS = 1500;
const OWN_CHANGES_KEPT_MS = 2 * 60 * 1000;
const SHORTEST_BREAK_MS = 60 * 1000;
const LONGEST_BREAK_MS = 60 * 60 * 1000;

const NOT_MODIFIED = 304;
const BAD_REQUEST = 400;
const FORBIDDEN = 403;
const NOT_FOUND = 404;
const CONFLICT = 409;
const REFUSED_CHANGE = 422;
const TOO_MANY_REQUESTS = 429;
const TRY_LATER = 503;
const CONFLICTS = new Set([CONFLICT, REFUSED_CHANGE]);
const NETWORK_PROBLEM = /NetworkError/i;

const REFUSALS = {
  401: () =>
    "GitHub doesn’t accept the token. It may have expired or been deleted; create a new one",
  403: repository =>
    `the GitHub token isn’t allowed to do this in “${repository}”. It needs the permission “Contents: Read and write”`,
  404: repository =>
    `GitHub can’t find the repository “${repository}”, or the token isn’t allowed to see it`,
  409: repository =>
    `the GitHub repository “${repository}” is busy with other changes. The next sync tries again`,
};

const knownRepositories = new Map();

function knownRepository(address) {
  if (!knownRepositories.has(address)) {
    knownRepositories.set(address, {
      branch: "",
      etag: "",
      entries: new Map(),
      isTooLargeToList: false,
      ownChanges: new Map(),
      breakUntil: 0,
      writeTurn: Promise.resolve(),
    });
  }
  return knownRepositories.get(address);
}

function pause(milliseconds) {
  return new Promise(resolve => lazy.setTimeout(resolve, milliseconds));
}

function problem(message, status) {
  return Object.assign(new Error(message), { status });
}

async function nullWhen(statuses, request) {
  try {
    return await request;
  } catch (error) {
    if (statuses.includes(error.status)) {
      return null;
    }
    throw error;
  }
}

function encodedPath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

function parentOf(path) {
  return path.split("/").slice(0, -1).join("/");
}

function insideOf(folder) {
  return folder ? `${folder}/` : "";
}

function reasonIn(content) {
  try {
    return JSON.parse(content).message ?? "";
  } catch {
    return "";
  }
}

function isRateLimit({ status, headers }, reason) {
  const isLimited =
    headers.has("retry-after") ||
    headers.get("x-ratelimit-remaining") === "0" ||
    /rate limit/i.test(reason);
  return status === TOO_MANY_REQUESTS || (status === FORBIDDEN && isLimited);
}

function breakLength(headers) {
  const isUsedUp = headers.get("x-ratelimit-remaining") === "0";
  const reset = Number(headers.get("x-ratelimit-reset")) * 1000;
  const asked = isUsedUp
    ? reset - Date.now()
    : Number(headers.get("retry-after")) * 1000;
  return Math.min(Math.max(asked, SHORTEST_BREAK_MS), LONGEST_BREAK_MS);
}

async function exchange(url, { readAs, limitMs, ...options }) {
  const limit = new AbortController();
  const timer = lazy.setTimeout(() => limit.abort(), limitMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal: limit.signal,
      credentials: "omit",
      cache: "no-store",
    });
    const content = await response[response.ok ? readAs : "text"]();
    return { response, content };
  } catch (error) {
    if (NETWORK_PROBLEM.test(error.message)) {
      throw error;
    }
    const reason = limit.signal.aborted
      ? "GitHub took too long to answer"
      : "the connection to GitHub broke off";
    throw new Error(`NetworkError: ${reason}`, { cause: error });
  } finally {
    lazy.clearTimeout(timer);
  }
}

export class GitHubStorage {
  constructor({ repository, secret, api = DEFAULT_API }) {
    this.repository = repository;
    this.secret = secret.trim();
    this.address = `${api}/repos/${repository}`;
    this.known = knownRepository(this.address.toLowerCase());
  }

  async connect() {
    await this.checkRepository();
    await nullWhen(
      [CONFLICT],
      this.requestJson("/git/blobs", { method: "POST", body: { content: "" } })
    );
  }

  async list(folder) {
    await this.refresh(folder);
    const inside = insideOf(folder);
    const names = [...this.known.entries.keys()]
      .filter(path => path.startsWith(inside))
      .map(path => path.slice(inside.length).split("/", 1)[0]);
    return [...new Set(names)];
  }

  async read(path) {
    if (!this.known.entries.has(path)) {
      await this.refresh(parentOf(path));
    }
    const sha = this.known.entries.get(path);
    if (!sha) {
      return null;
    }
    const answer = await nullWhen(
      [NOT_FOUND, CONFLICT],
      this.request(`/git/blobs/${sha}`, {
        accept: RAW_FORMAT,
        readAs: "bytes",
        limitMs: TRANSFER_LIMIT_MS,
      })
    );
    if (!answer) {
      await this.checkRepository();
    }
    return answer && answer.content;
  }

  async create(path, bytes) {
    const content = bytes.toBase64();
    await this.change(() => this.writeFile(path, content));
  }

  async remove(paths) {
    if (paths.length) {
      await this.change(() => this.removeFiles(paths));
    }
  }

  async request(
    path,
    {
      method = "GET",
      body,
      etag,
      accept = JSON_FORMAT,
      readAs = "text",
      limitMs = REQUEST_LIMIT_MS,
    } = {}
  ) {
    this.checkBreak();
    const { response, content } = await exchange(this.address + path, {
      method,
      headers: {
        Accept: accept,
        Authorization: `Bearer ${this.secret}`,
        "X-GitHub-Api-Version": API_VERSION,
        ...(etag && { "If-None-Match": etag }),
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body && JSON.stringify(body),
      readAs,
      limitMs,
    });
    if (response.ok || response.status === NOT_MODIFIED) {
      return { response, content };
    }
    throw this.refusal(response, reasonIn(content));
  }

  async requestJson(path, options) {
    const { content } = await this.request(path, options);
    return JSON.parse(content);
  }

  refusal(response, reason) {
    const { status, headers } = response;
    if (isRateLimit(response, reason)) {
      this.known.breakUntil = Date.now() + breakLength(headers);
      return this.breakProblem();
    }
    const message =
      REFUSALS[status]?.(this.repository) ??
      `GitHub couldn’t do what was asked (${status}${reason && `: ${reason}`})`;
    return problem(message, status);
  }

  checkBreak() {
    if (Date.now() < this.known.breakUntil) {
      throw this.breakProblem();
    }
  }

  breakProblem() {
    const time = new Date(this.known.breakUntil).toLocaleTimeString([], {
      timeStyle: "short",
    });
    return problem(
      `GitHub asks for a break after many requests. Sync can continue after ${time}`,
      TOO_MANY_REQUESTS
    );
  }

  async checkRepository() {
    if (!REPOSITORY_NAME.test(this.repository)) {
      throw problem(
        "write the GitHub repository as owner/name, for example anna/my-sync",
        BAD_REQUEST
      );
    }
    const details = await this.requestJson("");
    const flaw =
      (!details.private && "public. Make it private or choose another one") ||
      (details.archived && "archived, so nothing can be saved in it");
    if (flaw) {
      throw problem(
        `the GitHub repository “${this.repository}” is ${flaw}`,
        BAD_REQUEST
      );
    }
    this.known.branch = details.default_branch;
  }

  async refresh(folder) {
    if (!this.known.branch) {
      await this.checkRepository();
    }
    if (!this.known.isTooLargeToList) {
      await this.refreshEverything();
    }
    if (this.known.isTooLargeToList) {
      await this.refreshFolder(folder);
    }
  }

  async refreshEverything() {
    const answer = await this.requestTree(this.known.branch, {
      query: "?recursive=1",
      etag: this.known.etag,
    });
    if (answer?.response.status === NOT_MODIFIED) {
      return;
    }
    const { tree, truncated } = JSON.parse(answer?.content ?? NO_FILES);
    if (truncated) {
      this.known.isTooLargeToList = true;
      return;
    }
    const inside = insideOf(FOLDER_NAME);
    this.known.etag = answer?.response.headers.get("etag") ?? "";
    this.known.entries = new Map(
      tree
        .filter(({ path }) => path.startsWith(inside))
        .map(({ path, sha }) => [path.slice(inside.length), sha])
    );
    this.applyOwnChanges();
  }

  async refreshFolder(folder) {
    const inside = insideOf(folder);
    const children = await this.childrenOf(`${FOLDER_NAME}/${folder}`);
    const others = [...this.known.entries].filter(
      ([path]) => !path.startsWith(inside)
    );
    this.known.entries = new Map([
      ...others,
      ...children.map(({ path, sha }) => [inside + path, sha]),
    ]);
    this.applyOwnChanges();
  }

  async childrenOf(folder) {
    let children = await this.treeEntries(this.known.branch);
    for (const name of folder.split("/").filter(Boolean)) {
      const next = children.find(
        ({ path, type }) => path === name && type === "tree"
      );
      if (!next) {
        return [];
      }
      children = await this.treeEntries(next.sha);
    }
    return children;
  }

  async treeEntries(treeName) {
    const answer = await this.requestTree(treeName);
    const { tree, truncated } = JSON.parse(answer?.content ?? NO_FILES);
    if (truncated) {
      throw problem(
        "the GitHub repository holds too many files to list",
        BAD_REQUEST
      );
    }
    return tree;
  }

  async requestTree(treeName, { query = "", etag } = {}) {
    const path = `/git/trees/${encodeURIComponent(treeName)}${query}`;
    try {
      return await nullWhen(
        [CONFLICT],
        this.request(path, { etag, limitMs: TRANSFER_LIMIT_MS })
      );
    } catch (error) {
      if (error.status !== NOT_FOUND) {
        throw error;
      }
      await this.checkRepository();
      throw problem(
        `the branch “${treeName}” is missing from the GitHub repository`,
        NOT_FOUND
      );
    }
  }

  noteOwnChange(path, sha) {
    this.known.ownChanges.set(path, { sha, at: Date.now() });
    this.applyOwnChanges();
  }

  applyOwnChanges() {
    const { entries, ownChanges } = this.known;
    for (const [path, { sha, at }] of ownChanges) {
      if (Date.now() - at > OWN_CHANGES_KEPT_MS) {
        ownChanges.delete(path);
      } else if (sha) {
        entries.set(path, sha);
      } else {
        entries.delete(path);
      }
    }
  }

  waitForWriteTurn() {
    const turn = this.known.writeTurn;
    this.known.writeTurn = turn.then(() => pause(WRITE_GAP_MS));
    return turn;
  }

  async change(attemptChange) {
    for (let attempt = 1; ; attempt += 1) {
      await this.waitForWriteTurn();
      try {
        await attemptChange();
        return;
      } catch (error) {
        if (!CONFLICTS.has(error.status)) {
          throw error;
        }
        if (attempt === MOST_ATTEMPTS) {
          throw problem(error.message, TRY_LATER);
        }
      }
      await pause(Math.random() * LONGEST_RETRY_PAUSE_MS);
    }
  }

  async writeFile(path, content) {
    try {
      const written = await this.requestJson(
        `/contents/${encodedPath(`${FOLDER_NAME}/${path}`)}`,
        {
          method: "PUT",
          body: { message: COMMIT_MESSAGE, content },
          limitMs: TRANSFER_LIMIT_MS,
        }
      );
      this.noteOwnChange(path, written.content.sha);
    } catch (error) {
      if (!CONFLICTS.has(error.status)) {
        throw error;
      }
      await this.refresh(parentOf(path));
      if (!this.known.entries.has(path)) {
        throw error;
      }
    }
  }

  async headCommit() {
    if (!this.known.branch) {
      await this.checkRepository();
    }
    const reference = await nullWhen(
      [CONFLICT],
      this.requestJson(`/git/ref/heads/${encodedPath(this.known.branch)}`)
    );
    return (
      reference && this.requestJson(`/git/commits/${reference.object.sha}`)
    );
  }

  async presentPaths(paths) {
    for (const folder of new Set(paths.map(parentOf))) {
      await this.refresh(folder);
    }
    return paths.filter(path => this.known.entries.has(path));
  }

  async removeFiles(paths) {
    const head = await this.headCommit();
    const present = head ? await this.presentPaths(paths) : [];
    if (!present.length) {
      return;
    }
    const tree = await this.requestJson("/git/trees", {
      method: "POST",
      body: {
        base_tree: head.tree.sha,
        tree: present.map(path => ({
          path: `${FOLDER_NAME}/${path}`,
          mode: FILE_MODE,
          type: "blob",
          sha: null,
        })),
      },
    });
    const commit = await this.requestJson("/git/commits", {
      method: "POST",
      body: {
        message: COMMIT_MESSAGE,
        tree: tree.sha,
        parents: [head.sha],
      },
    });
    await this.requestJson(
      `/git/refs/heads/${encodedPath(this.known.branch)}`,
      { method: "PATCH", body: { sha: commit.sha, force: false } }
    );
    present.forEach(path => this.noteOwnChange(path, null));
  }
}
