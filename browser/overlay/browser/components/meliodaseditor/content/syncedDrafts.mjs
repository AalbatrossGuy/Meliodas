export class SyncedDrafts {
  constructor(workspace, onConflict) {
    this.workspace = workspace;
    this.onConflict = onConflict;
  }

  liveDrafts() {
    const { workspace } = this;
    const drafts = workspace.open.filter(({ path }) => !path);
    return {
      drafts: drafts
        .filter(({ isLarge }) => !isLarge)
        .map(file => workspace.draftOf(file)),
      skippedIds: drafts
        .filter(({ isLarge }) => isLarge)
        .map(({ id }) => id),
    };
  }

  openFile(id) {
    return this.workspace.open.find(file => file.id === id);
  }

  draftStored(draft) {
    const { workspace } = this;
    const isSame = ({ id }) => id === draft.id;
    for (const list of ["closed", "elsewhere"]) {
      workspace[list] = workspace[list].filter(known => !isSame(known));
    }
    workspace[draft.isElsewhere ? "elsewhere" : "closed"].push(draft);
  }

  draftRemoved(id) {
    const { workspace } = this;
    for (const list of ["closed", "elsewhere"]) {
      workspace[list] = workspace[list].filter(draft => draft.id !== id);
    }
  }

  draftRefused(id) {
    const file = this.openFile(id);
    if (file) {
      file.isRefused = true;
      this.workspace.onUpdate();
    }
  }

  replaceDraft(expected, remote) {
    const { workspace } = this;
    const file = this.openFile(expected.id);
    if (!file || workspace.textOf(file) !== expected.text) {
      return false;
    }
    const { name, language, source, gitea } = remote;
    Object.assign(file, { name, language, source, gitea });
    if (file === workspace.active) {
      workspace.codeView.replaceText(remote.text);
      workspace.applyLanguage(file);
    } else {
      file.state = workspace.add({ ...remote, id: file.id }).state;
      workspace.open.pop();
    }
    workspace.saveDraft(file);
    return true;
  }

  keepBothDrafts(own, remote, openId) {
    const { workspace } = this;
    const file = this.openFile(openId);
    Object.assign(file, { id: own.id, name: own.name });
    const other = workspace.add(remote);
    workspace.open.pop();
    workspace.open.splice(workspace.open.indexOf(file) + 1, 0, other);
    workspace.saveDraft(file);
    workspace.saveDraft(other);
    workspace.saveSession();
    workspace.onUpdate();
    this.onConflict(own.name);
    return workspace.draftOf(file);
  }
}
