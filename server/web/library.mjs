import { fetchFromSync } from "./session.mjs";

export class LibraryCollection {
  constructor(cipher) {
    this.cipher = cipher;
    this.cursor = 0;
    this.records = new Map();
    this.versions = new Map();
    this.unreadableIds = new Set();
    this.pendingPull = Promise.resolve();
  }

  pull() {
    this.pendingPull = this.pendingPull
      .catch(() => null)
      .then(() => this.pullPages());
    return this.pendingPull;
  }

  async pullPages() {
    let page;
    do {
      const path = `collections/${this.cipher.collection}/records?since=${this.cursor}`;
      page = await (await fetchFromSync(path)).json();
      await Promise.all(page.records.map(record => this.store(record)));
      this.cursor = page.cursor;
    } while (page.more);
  }

  async store({ id, payload }) {
    const content = await this.cipher.open(id, payload).catch(() => null);
    if (content === null || typeof content !== "object") {
      this.unreadableIds.add(id);
      return;
    }
    this.unreadableIds.delete(id);
    const { version = 0, ...fields } = content;
    if (version < (this.versions.get(id) ?? 0)) {
      return;
    }
    this.versions.set(id, version);
    if (fields.deleted) {
      this.records.delete(id);
    } else {
      this.records.set(id, fields);
    }
  }
}
