import { showPlainPicture } from "chrome://browser/content/meliodasshelf/shelfPicture.mjs";

export class ShelfTray {
  #picked = new Map();

  constructor({ list, acceptsMany, pictures, onChange, finish }) {
    Object.assign(this, { list, acceptsMany, pictures, onChange, finish });
  }

  get entries() {
    return [...this.#picked.values()];
  }

  has({ key }) {
    return this.#picked.has(key);
  }

  add(entry) {
    if (!this.acceptsMany) {
      this.#picked.clear();
    }
    this.#picked.set(entry.key, entry);
    this.#show();
  }

  remove(entry) {
    this.#picked.delete(entry.key);
    this.#show();
  }

  toggle(entry) {
    if (this.has(entry)) {
      this.remove(entry);
    } else {
      this.add(entry);
    }
  }

  #show() {
    this.list.replaceChildren(...this.entries.map(entry => this.#chip(entry)));
    this.onChange();
  }

  #chip(entry) {
    const chip = document.createElement("li");
    const button = document.createElement("button");
    button.className = "chip picture";
    document.l10n.setAttributes(button, "shelf-remove", {
      name: entry.item.name,
    });
    showPlainPicture(button, entry.item);
    button.addEventListener("click", () => {
      this.remove(entry);
      this.list.querySelector(".chip")?.focus();
    });
    chip.append(button);
    entry.picture().then(picture => {
      if (picture && button.isConnected) {
        this.pictures.show(button, picture);
      }
    });
    return chip;
  }
}
