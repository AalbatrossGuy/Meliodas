import {
  factsOf,
  showPlainPicture,
} from "chrome://browser/content/meliodasshelf/shelfPicture.mjs";

const element = id => document.getElementById(id);

export class ShelfDetails {
  #current = null;

  constructor(pictures) {
    this.pictures = pictures;
    this.box = document.querySelector("#details .picture");
  }

  clear() {
    this.#current = null;
    element("details-hint").hidden = false;
    element("details-file").hidden = true;
  }

  async show(entry) {
    if (this.#current === entry) {
      return;
    }
    const { item } = entry;
    this.#current = entry;
    element("details-hint").hidden = true;
    element("details-file").hidden = false;
    element("details-name").textContent = item.label || item.name;
    element("details-facts").textContent = factsOf(item);
    showPlainPicture(this.box, item);
    for (const load of [entry.picture, entry.largePicture]) {
      const picture = await load();
      if (this.#current !== entry) {
        return;
      }
      if (picture) {
        this.pictures.show(this.box, picture);
      }
    }
  }
}
