const { EditorProblem } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorProblem.sys.mjs"
);
const { GiteaClient } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/GiteaClient.sys.mjs"
);

const DIRECTION_MARKS = /[\u2068\u2069]/g;
const NEW_BRANCH = "new";
const element = id => document.getElementById(id);

function withoutMarks(text) {
  return text.replaceAll(DIRECTION_MARKS, "");
}

function dateStamp() {
  const now = Temporal.Now.plainDateTimeISO();
  const parts = [now.month, now.day, now.hour, now.minute, now.second];
  return now.year + parts.map(part => String(part).padStart(2, "0")).join("");
}

export class GiteaPanel {
  constructor({ workspace, comparison }) {
    this.workspace = workspace;
    this.comparison = comparison;
    this.repositories = [];
    this.folder = "";
    this.latestListing = 0;
    element("gitea-connect-form").addEventListener("submit", event => {
      event.preventDefault();
      this.attempt(() => this.connect());
    });
    element("gitea-disconnect").addEventListener("click", () =>
      this.attempt(async () => {
        await GiteaClient.disconnect();
        this.render();
      })
    );
    element("gitea-search").addEventListener("input", () => this.renderNames());
    element("gitea-repository").addEventListener("change", () =>
      this.attempt(() => this.chooseRepository())
    );
    element("gitea-branch").addEventListener("change", () =>
      this.attempt(() => this.listFolder(""))
    );
  }

  async attempt(work) {
    element("gitea-problem").textContent = "";
    try {
      await work();
    } catch (error) {
      if (!error.reason) {
        console.error("Meliodas Editor: Gitea", error);
      }
      element("gitea-problem").textContent = await document.l10n.formatValue(
        `editor-problem-${error.reason ?? "unknown"}`,
        { name: "" }
      );
    }
  }

  async open() {
    await GiteaClient.init();
    element("gitea-address").value = GiteaClient.suggestedAddress;
    element("gitea").showModal();
    await this.attempt(() => this.load());
  }

  async connect() {
    await GiteaClient.connect(
      element("gitea-address").value,
      element("gitea-key").value
    );
    element("gitea-key").value = "";
    await this.load();
  }

  render() {
    const isConnected = Boolean(GiteaClient.connection);
    element("gitea-connect-form").hidden = isConnected;
    element("gitea-browser").hidden = !isConnected;
  }

  async load() {
    this.render();
    if (!GiteaClient.connection) {
      return;
    }
    this.repositories = await GiteaClient.repositories();
    const { repository } = this;
    await this.renderNames();
    if (repository && this.repository?.name === repository.name) {
      await this.chooseRepository({
        branch: element("gitea-branch").value,
        folder: this.folder,
      });
    }
  }

  async renderNames() {
    const wanted = element("gitea-search").value.trim().toLowerCase();
    const select = element("gitea-repository");
    const chosen = select.value;
    const matching = this.repositories.filter(({ name }) =>
      name.toLowerCase().includes(wanted)
    );
    const shared = await document.l10n.formatValue("editor-gitea-shared");
    select.replaceChildren(
      ...matching.map(
        ({ name, isShared }) =>
          new Option(isShared ? `${name} (${shared})` : name, name)
      )
    );
    if (matching.some(({ name }) => name === chosen)) {
      select.value = chosen;
      return;
    }
    await this.attempt(() => this.chooseRepository());
  }

  get repository() {
    const chosen = element("gitea-repository").value;
    return this.repositories.find(({ name }) => name === chosen);
  }

  async chooseRepository({ branch = "", folder = "" } = {}) {
    const { repository } = this;
    element("gitea-files").replaceChildren();
    element("gitea-branch").replaceChildren();
    if (!repository) {
      return;
    }
    const branches = await GiteaClient.branches(repository.name);
    if (repository !== this.repository) {
      return;
    }
    element("gitea-branch").replaceChildren(
      ...branches.map(name => new Option(name, name))
    );
    const isKnown = branches.includes(branch);
    element("gitea-branch").value = isKnown ? branch : repository.defaultBranch;
    await this.listFolder(isKnown ? folder : "");
  }

  async listFolder(path) {
    const listing = ++this.latestListing;
    const { name } = this.repository;
    const branch = element("gitea-branch").value;
    const entries = await GiteaClient.folder(name, branch, path);
    if (listing !== this.latestListing) {
      return;
    }
    this.folder = path;
    element("gitea-folder").textContent = `/${path}`;
    const parent = path.split("/").slice(0, -1).join("/");
    const rows = entries.map(entry => this.entryRow(entry));
    if (path) {
      rows.unshift(
        this.entryRow({ name: "..", path: parent, isFolder: true })
      );
    }
    element("gitea-files").replaceChildren(...rows);
  }

  entryRow({ name, path, isFolder }) {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "entry-name";
    button.textContent = isFolder ? `${name}/` : name;
    button.addEventListener("click", () =>
      this.attempt(() => (isFolder ? this.listFolder(path) : this.openFile(path)))
    );
    row.append(button);
    return row;
  }

  async openFile(path) {
    const { name: repository, canSave } = this.repository;
    const branch = element("gitea-branch").value;
    const { address } = GiteaClient.connection;
    const isSame = ({ gitea }) =>
      gitea?.repository === repository &&
      gitea.path === path &&
      gitea.branch === branch;
    const known = this.workspace.open.find(isSame);
    if (known) {
      this.workspace.activate(known);
    } else {
      const { sha, ...content } = await GiteaClient.file(
        repository,
        branch,
        path
      );
      await this.workspace.addText({
        ...content,
        isChanged: false,
        savedText: content.text,
        name: path.split("/").pop(),
        source: `${address}/${repository}/src/branch/${branch}/${path}`,
        gitea: { address, repository, branch, path, sha, canSave },
      });
    }
    element("gitea").close();
  }

  async commit(file) {
    await GiteaClient.init();
    const { address, branch, canSave } = file.gitea;
    if (GiteaClient.connection?.address !== address) {
      throw new EditorProblem("gitea-not-connected");
    }
    if (!canSave) {
      throw new EditorProblem("gitea-not-allowed");
    }
    const choice = await this.askCommit(file, branch);
    if (!choice) {
      return;
    }
    const doc = this.workspace.docOf(file);
    const text = this.workspace.textOf(file);
    const { hasByteOrderMark } = file;
    try {
      const sha = await GiteaClient.commit(file.gitea, {
        text,
        hasByteOrderMark,
        ...choice,
      });
      file.gitea = {
        ...file.gitea,
        sha,
        branch: choice.newBranch || branch,
      };
      file.savedDoc = doc;
      file.isChanged = !this.workspace.docOf(file).eq(doc);
      await this.workspace.saveDraft(file);
    } catch (error) {
      if (error.reason !== "gitea-changed") {
        throw error;
      }
      await this.showBoth(file);
      throw error;
    }
  }

  async askCommit(file, branch) {
    const dialog = element("commit");
    const message = element("commit-message");
    const [suggestion, sameBranch] = await Promise.all([
      document.l10n.formatValue("editor-commit-suggestion", {
        name: file.name,
      }),
      document.l10n.formatValue("editor-commit-same-branch", { branch }),
    ]);
    message.value = withoutMarks(suggestion);
    element("commit-branch-name").value = `edit-${dateStamp()}`;
    element("commit-same-branch").textContent = sameBranch;
    element("commit-new").checked = true;
    dialog.returnValue = "";
    dialog.showModal();
    message.select();
    const { promise, resolve } = Promise.withResolvers();
    dialog.addEventListener("close", resolve, { once: true });
    await promise;
    if (dialog.returnValue !== "commit") {
      return null;
    }
    const usesNewBranch =
      element("commit-form").elements.target.value === NEW_BRANCH;
    return {
      message: message.value.trim(),
      newBranch: usesNewBranch
        ? element("commit-branch-name").value.trim()
        : "",
    };
  }

  async showBoth(file) {
    const { repository, branch, path } = file.gitea;
    const { sha, ...latest } = await GiteaClient.file(repository, branch, path);
    file.gitea = { ...file.gitea, sha };
    await this.workspace.saveDraft(file);
    const name = await document.l10n.formatValue("editor-gitea-latest", {
      name: file.name,
    });
    const latestFile = this.workspace.add({
      ...latest,
      name: withoutMarks(name),
      language: file.language,
    });
    await this.workspace.saveDraft(latestFile);
    await this.comparison.open(latestFile.id);
  }
}
