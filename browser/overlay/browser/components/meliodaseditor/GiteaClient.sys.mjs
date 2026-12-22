import { EditorProblem } from "moz-src:///browser/components/meliodaseditor/EditorProblem.sys.mjs";
import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";
import {
  bytesFrom,
  textFrom,
} from "moz-src:///browser/components/meliodaseditor/TextFiles.sys.mjs";
import {
  requestJson,
  ShelfError,
} from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";

const ADDRESS_PREF = "meliodas.editor.giteaURL";
const PAGE_SIZE = 50;
const MAX_FILE_BYTES = 5 * 1000 * 1000;
const MISSING = 404;
const connectionFile = new EncryptedFile("meliodas-gitea.json");

export const GITEA_CHANGED = "meliodas-gitea:changed";

function encodedPath(path) {
  return path.split("/").map(encodeURIComponent).join("/");
}

function problemFrom(error) {
  if (!(error instanceof ShelfError)) {
    return error;
  }
  return new EditorProblem(
    error.status === MISSING ? "gitea-missing" : `gitea-${error.reason}`
  );
}

async function refusalFrom(response) {
  const { message = "" } = await response.json().catch(() => ({}));
  if (message.includes("sha does not match")) {
    return new EditorProblem("gitea-changed");
  }
  if (message.includes("branch already exists")) {
    return new EditorProblem("gitea-branch-taken");
  }
  return new EditorProblem("gitea-refused-because", {
    message: message || response.status,
  });
}

export const GiteaClient = {
  connection: null,
  loading: null,

  get suggestedAddress() {
    return Services.prefs.getStringPref(ADDRESS_PREF, "");
  },

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    const { connection } = await connectionFile.read();
    this.connection = connection ? JSON.parse(connection) : null;
  },

  async connect(addressText, accessKey) {
    const address = URL.parse(addressText);
    if (address?.protocol !== "https:" && address?.hostname !== "127.0.0.1") {
      throw new EditorProblem("gitea-address");
    }
    const connection = {
      address: address.href.replace(/\/+$/, ""),
      accessKey: accessKey.trim(),
    };
    const { login } = await this.request("/user", { connection });
    this.connection = { ...connection, login };
    await connectionFile.write({
      connection: JSON.stringify(this.connection),
    });
    Services.obs.notifyObservers(null, GITEA_CHANGED);
  },

  async disconnect() {
    this.connection = null;
    await connectionFile.remove();
    Services.obs.notifyObservers(null, GITEA_CHANGED);
  },

  async request(path, { connection = this.connection } = {}) {
    try {
      return await requestJson(`${connection.address}/api/v1${path}`, {
        headers: { Authorization: `token ${connection.accessKey}` },
      });
    } catch (error) {
      throw problemFrom(error);
    }
  },

  async allPages(path) {
    const items = [];
    for (let page = 1; ; page++) {
      const batch = await this.request(`${path}?limit=${PAGE_SIZE}&page=${page}`);
      items.push(...batch);
      if (batch.length < PAGE_SIZE) {
        return items;
      }
    }
  },

  async repositories() {
    const repositories = await this.allPages("/user/repos");
    return repositories
      .filter(({ empty }) => !empty)
      .map(({ full_name, default_branch, owner, permissions }) => ({
        name: full_name,
        defaultBranch: default_branch,
        isShared: owner.login !== this.connection.login,
        canSave: permissions.push,
      }))
      .sort((first, second) => first.name.localeCompare(second.name));
  },

  async branches(repository) {
    const branches = await this.allPages(`/repos/${repository}/branches`);
    return branches.map(({ name }) => name);
  },

  async folder(repository, branch, path) {
    const entries = await this.request(
      `/repos/${repository}/contents/${encodedPath(path)}?ref=${encodeURIComponent(branch)}`
    );
    return entries
      .filter(({ type }) => type === "dir" || type === "file")
      .map(entry => ({
        name: entry.name,
        path: entry.path,
        isFolder: entry.type === "dir",
      }))
      .sort(
        (first, second) =>
          second.isFolder - first.isFolder ||
          first.name.localeCompare(second.name)
      );
  },

  async file(repository, branch, path) {
    const { sha, size, content } = await this.request(
      `/repos/${repository}/contents/${encodedPath(path)}?ref=${encodeURIComponent(branch)}`
    );
    if (size > MAX_FILE_BYTES || content === null) {
      throw new EditorProblem("gitea-too-large");
    }
    return { sha, ...textFrom(Uint8Array.fromBase64(content)) };
  },

  async commit({ repository, branch, path, sha }, { text, hasByteOrderMark, message, newBranch }) {
    const { address, accessKey } = this.connection;
    const url = `${address}/api/v1/repos/${repository}/contents/${encodedPath(path)}`;
    const response = await fetch(url, {
      method: "PUT",
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      headers: {
        Authorization: `token ${accessKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        branch,
        content: bytesFrom({ text, hasByteOrderMark }).toBase64(),
        message,
        sha,
        ...(newBranch && { new_branch: newBranch }),
      }),
    }).catch(() => {
      throw new EditorProblem("gitea-unreachable");
    });
    if (!response.ok) {
      throw await refusalFrom(response);
    }
    const { content } = await response.json();
    return content.sha;
  },
};
