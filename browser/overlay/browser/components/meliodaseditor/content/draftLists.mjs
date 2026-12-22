const element = id => document.getElementById(id);

export class DraftLists {
  constructor(workspace, run) {
    this.workspace = workspace;
    this.run = run;
  }

  row(draft, canForget) {
    const row = document.createElement("li");
    const name = document.createElement("span");
    name.className = "entry-name";
    name.textContent = draft.name || draft.text.trim().slice(0, 40);
    const reopen = document.createElement("button");
    document.l10n.setAttributes(reopen, "editor-reopen");
    reopen.addEventListener("click", () =>
      this.run(() => this.workspace.reopen(draft))
    );
    row.append(name, reopen);
    if (canForget) {
      row.append(this.forgetButton(draft, row));
    }
    return row;
  }

  forgetButton(draft, row) {
    const forget = document.createElement("button");
    forget.type = "button";
    document.l10n.setAttributes(forget, "editor-forget");
    forget.addEventListener("click", () =>
      this.run(async () => {
        await this.workspace.forget(draft);
        row.remove();
      })
    );
    return forget;
  }

  show() {
    const { closed, elsewhere } = this.workspace;
    const newestFirst = closed.toSorted(
      (first, second) => second.closedAt - first.closedAt
    );
    element("closed-list").replaceChildren(
      ...newestFirst.map(draft => this.row(draft, true))
    );
    const latestFirst = elsewhere.toSorted(
      (first, second) => second.updatedAt - first.updatedAt
    );
    element("elsewhere-list").replaceChildren(
      ...latestFirst.map(draft => this.row(draft, false))
    );
    element("elsewhere-drafts").hidden = !elsewhere.length;
    element("closed-files").showModal();
  }
}
