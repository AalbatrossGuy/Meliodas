import {
  createFile,
  draftFrom,
  newFileId,
  textFrom,
} from "chrome://browser/content/meliodaseditor/fileModel.mjs";
import { languageForFile } from "chrome://browser/content/meliodaseditor/codeView.mjs";

const { DraftStore, ForgetfulStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/DraftStore.sys.mjs"
);
const { EditorProblem } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorProblem.sys.mjs"
);
const { TextFiles } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/TextFiles.sys.mjs"
);

const SAVE_DELAY_MS = 500;
const LARGE_SAVE_DELAY_MS = 4000;
export class Workspace {
  constructor({
    codeView,
    isPrivate,
    onUpdate,
    onEdit,
    onActivate,
    onSaved,
    onProblem,
  }) {
    this.codeView = codeView;
    this.isPrivate = isPrivate;
    this.store = isPrivate ? ForgetfulStore : DraftStore;
    this.onUpdate = onUpdate;
    this.onEdit = onEdit;
    this.onActivate = onActivate;
    this.onSaved = onSaved;
    this.onProblem = onProblem;
    this.open = [];
    this.closed = [];
    this.elsewhere = [];
    this.folders = [];
    this.onlineProjects = [];
    this.active = null;
    this.timers = new Map();
  }

  async restore() {
    const [session, { drafts, unreadable }] = await Promise.all([
      this.store.loadSession(),
      this.store.loadDrafts(),
    ]);
    this.folders = session.folders;
    this.onlineProjects = session.onlineProjects;
    this.elsewhere = drafts.filter(({ isElsewhere }) => isElsewhere);
    this.closed = drafts.filter(
      ({ closedAt, isElsewhere }) => closedAt && !isElsewhere
    );
    const isWaiting = ({ id, closedAt, isElsewhere }) =>
      !closedAt && !isElsewhere && !session.openIds.includes(id);
    const ordered = [
      ...session.openIds
        .map(id => drafts.find(draft => draft.id === id && !draft.closedAt))
        .filter(Boolean),
      ...drafts.filter(isWaiting),
    ];
    for (const draft of ordered) {
      await this.restoreFile(draft);
    }
    if (unreadable) {
      this.onProblem(new EditorProblem("unreadable-drafts", { unreadable }));
    }
    const active = this.open.find(({ id }) => id === session.activeId);
    this.activate(active ?? this.open[0] ?? this.add({}));
  }

  async restoreFile(draft) {
    if (!draft.path) {
      this.add(draft);
      return;
    }
    const content = await TextFiles.read(draft.path).catch(error => error);
    if (draft.isChanged) {
      const isMissing = content instanceof Error;
      this.add({
        ...draft,
        savedText: content.digest === draft.digest ? content.text : null,
        isOutdated: !isMissing && content.digest !== draft.digest,
      });
      return;
    }
    if (content instanceof Error) {
      this.onProblem(content, draft.name);
      this.store.removeDraft(draft.id).catch(console.error);
      return;
    }
    this.add({ ...draft, ...content, savedText: content.text });
  }

  add(draft) {
    const file = createFile(this.codeView, draft);
    this.open.push(file);
    return file;
  }

  activate(file) {
    this.onActivate();
    if (this.active && this.open.includes(this.active)) {
      this.active.state = this.codeView.state;
    }
    this.active = file;
    this.codeView.show(file);
    this.applyLanguage(file);
    this.codeView.focus();
    this.saveSession();
    this.onUpdate();
  }

  applyLanguage(file) {
    if (!file.isLarge) {
      this.codeView.setLanguage(file.language).catch(console.error);
    }
  }

  chooseLanguage(name) {
    this.active.language = name;
    this.applyLanguage(this.active);
    this.saveDraft(this.active);
    this.onUpdate();
  }

  docOf(file) {
    return (file === this.active ? this.codeView.state : file.state).doc;
  }

  textOf(file) {
    return textFrom(this.docOf(file), file.lineBreak);
  }

  edited() {
    const file = this.active;
    const { doc } = this.codeView.state;
    file.isChanged = file.savedDoc ? !doc.eq(file.savedDoc) : true;
    file.isStored = false;
    file.isRefused = false;
    clearTimeout(this.timers.get(file.id));
    this.timers.set(
      file.id,
      setTimeout(
        () => this.saveDraft(file),
        file.isLarge ? LARGE_SAVE_DELAY_MS : SAVE_DELAY_MS
      )
    );
    this.onEdit(file);
    this.onUpdate();
  }

  draftOf(file) {
    return draftFrom(file, this.textOf(file));
  }

  async saveDraft(file) {
    clearTimeout(this.timers.get(file.id));
    this.timers.delete(file.id);
    try {
      await this.store.saveDraft(this.draftOf(file));
      file.isStored = !this.timers.has(file.id);
      this.onSaved();
    } catch (error) {
      console.error("Saving a draft failed", error);
      this.onProblem(new EditorProblem("draft-not-saved"), file.name);
    }
    this.onUpdate();
  }

  saveSession() {
    this.store
      .saveSession({
        openIds: this.open.map(({ id }) => id),
        activeId: this.active?.id ?? "",
        folders: this.folders,
        onlineProjects: this.onlineProjects,
      })
      .catch(console.error);
  }

  savePending() {
    for (const file of this.open.filter(({ id }) => this.timers.has(id))) {
      this.saveDraft(file);
    }
  }

  async openPath(path) {
    const known = this.open.find(file => file.path === path);
    if (known) {
      this.activate(known);
      return;
    }
    const kept = this.closed.find(file => file.path === path);
    if (kept) {
      await this.reopen(kept);
      return;
    }
    const content = await TextFiles.read(path);
    const file = this.add({
      ...content,
      path,
      name: PathUtils.filename(path),
      savedText: content.text,
    });
    this.replaceBlank();
    this.activate(file);
    await this.saveDraft(file);
  }

  replaceBlank() {
    const [first] = this.open;
    const isBlank =
      !first.path && !first.isChanged && !this.textOf(first).length;
    if (this.open.length === 2 && isBlank) {
      this.open.shift();
      this.store.removeDraft(first.id).catch(console.error);
    }
  }

  separateFromDraft(file) {
    this.store.removeDraft(file.id).catch(console.error);
    file.id = newFileId();
  }

  async write(file, { path = file.path, expectedDigest = null } = {}) {
    const text = this.textOf(file);
    const doc = this.docOf(file);
    file.digest = await TextFiles.write(path, {
      text,
      hasByteOrderMark: file.hasByteOrderMark,
      expectedDigest,
    });
    const isMoved = path !== file.path;
    if (!file.path) {
      this.separateFromDraft(file);
    }
    file.path = path;
    file.name = PathUtils.filename(path);
    file.savedDoc = doc;
    file.isOutdated = false;
    file.isChanged = !this.docOf(file).eq(doc);
    if (isMoved) {
      file.language = languageForFile(file.name) || file.language;
      if (file === this.active) {
        this.applyLanguage(file);
      }
      this.saveSession();
    }
    await this.saveDraft(file);
  }

  async reload(file) {
    const content = await TextFiles.read(file.path);
    const index = this.open.indexOf(file);
    const { id, path, name, language } = file;
    const fresh = this.add({
      ...content,
      id,
      path,
      name,
      language,
      savedText: content.text,
    });
    this.open.pop();
    this.open.splice(index, 1, fresh);
    if (this.active === file) {
      this.active = null;
      this.activate(fresh);
    }
    await this.saveDraft(fresh);
  }

  async checkOutside() {
    for (const file of this.open.filter(({ path }) => path)) {
      const digest = await TextFiles.digest(file.path).catch(() => null);
      if (!digest || digest === file.digest || !this.open.includes(file)) {
        continue;
      }
      if (file.isChanged) {
        file.isOutdated = true;
      } else {
        await this.reload(file).catch(error => this.onProblem(error, file.name));
      }
    }
    this.onUpdate();
  }

  async close(file) {
    if (file === this.active) {
      file.state = this.codeView.state;
    }
    const index = this.open.indexOf(file);
    this.open.splice(index, 1);
    const isWorthKeeping = file.path
      ? file.isChanged
      : file.state.doc.length > 0;
    file.closedAt = Date.now();
    const draft = this.draftOf(file);
    clearTimeout(this.timers.get(file.id));
    this.timers.delete(file.id);
    if (isWorthKeeping && !this.isPrivate) {
      this.closed.push(draft);
      await this.store.saveDraft(draft);
    } else {
      await this.store.removeDraft(file.id);
    }
    this.onSaved();
    if (file === this.active) {
      this.active = null;
      this.activate(this.open[index] ?? this.open.at(-1) ?? this.add({}));
    } else {
      this.saveSession();
      this.onUpdate();
    }
  }

  async reopen(draft) {
    this.closed = this.closed.filter(closed => closed !== draft);
    this.elsewhere = this.elsewhere.filter(other => other !== draft);
    await this.restoreFile({ ...draft, closedAt: 0 });
    const file = this.open.find(({ id }) => id === draft.id);
    this.replaceBlank();
    this.activate(file ?? this.open[0]);
    if (file) {
      await this.saveDraft(file);
    }
  }

  async forget(draft) {
    this.closed = this.closed.filter(closed => closed !== draft);
    await this.store.removeDraft(draft.id);
  }

  moved(oldPath, newPath) {
    for (const file of this.open) {
      if (file.path === oldPath || file.path.startsWith(`${oldPath}/`)) {
        file.path = newPath + file.path.slice(oldPath.length);
        file.name = PathUtils.filename(file.path);
        this.saveDraft(file);
      }
    }
  }

  binned(path) {
    for (const file of [...this.open]) {
      if (file.path !== path && !file.path.startsWith(`${path}/`)) {
        continue;
      }
      if (file.isChanged) {
        Object.assign(file, { path: "", digest: null, isOutdated: false });
        this.saveDraft(file);
      } else {
        this.close(file).catch(console.error);
      }
    }
  }

  isOnline(project) {
    return this.onlineProjects.includes(project);
  }

  setOnline(project, isOnline) {
    this.onlineProjects = this.onlineProjects.filter(key => key !== project);
    if (isOnline) {
      this.onlineProjects.push(project);
    }
    this.saveSession();
  }

  async addText(text) {
    const file = this.add({ isChanged: true, ...text });
    this.replaceBlank();
    this.activate(file);
    await this.saveDraft(file);
  }

  addFolder(path) {
    if (!this.folders.includes(path)) {
      this.folders.push(path);
      this.saveSession();
    }
  }

  removeFolder(path) {
    this.folders = this.folders.filter(folder => folder !== path);
    this.saveSession();
  }

  get hasUnsaved() {
    return this.open.some(file =>
      file.path ? file.isChanged : this.textOf(file).length > 0
    );
  }
}
