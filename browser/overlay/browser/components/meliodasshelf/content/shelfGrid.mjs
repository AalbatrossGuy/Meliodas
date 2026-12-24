import {
  factsOf,
  showPlainPicture,
} from "chrome://browser/content/meliodasshelf/shelfPicture.mjs";

const STEPS = {
  ArrowRight: () => 1,
  ArrowLeft: () => -1,
  ArrowDown: columns => columns,
  ArrowUp: columns => -columns,
};

export class ShelfGrid {
  constructor({ list, template, rules, tray, pictures, onFolder, onFile }) {
    Object.assign(this, {
      list,
      template,
      rules,
      tray,
      pictures,
      onFolder,
      onFile,
    });
    this.shown = new Map();
    this.watcher = new IntersectionObserver(
      entries => entries.forEach(entry => this.reached(entry)),
      { root: list, rootMargin: "200px" }
    );
    list.addEventListener("keydown", event => this.moveFocus(event));
    list.addEventListener("focusin", ({ target }) => this.focused(target));
  }

  clear() {
    this.watcher.disconnect();
    this.shown.clear();
    this.list.replaceChildren();
  }

  append(entries) {
    this.list.append(...entries.map(entry => this.row(entry)));
    if (!this.list.querySelector('.item[tabindex="0"]')) {
      this.keepStop(this.list.querySelector(".item:enabled"));
    }
  }

  row(entry) {
    const { item } = entry;
    const row = this.template.content.firstElementChild.cloneNode(true);
    const button = row.querySelector(".item");
    row.querySelector(".name").textContent = item.label || item.name;
    row.querySelector(".facts").textContent = factsOf(item);
    showPlainPicture(row.querySelector(".picture"), item);
    button.title = item.name;
    button.tabIndex = -1;
    button.disabled = !this.rules.allows(item);
    button.addEventListener("click", () => this.clicked(entry));
    button.addEventListener("dblclick", () => this.doubleClicked(entry));
    this.shown.set(button, entry);
    if (!item.isFolder) {
      button.setAttribute("aria-pressed", this.tray.has(entry));
    }
    if (item.hasPreview) {
      this.watcher.observe(button);
    }
    return row;
  }

  clicked(entry) {
    if (entry.item.isFolder) {
      this.onFolder(entry.item);
      return;
    }
    this.tray.toggle(entry);
    this.onFile(entry);
  }

  doubleClicked(entry) {
    if (!entry.item.isFolder && !this.tray.acceptsMany) {
      this.tray.add(entry);
      this.tray.finish();
    }
  }

  showPicked() {
    for (const [button, entry] of this.shown) {
      if (!entry.item.isFolder) {
        button.setAttribute("aria-pressed", this.tray.has(entry));
      }
    }
  }

  focused(target) {
    this.keepStop(target);
    const entry = this.shown.get(target.closest(".item"));
    if (entry && !entry.item.isFolder) {
      this.onFile(entry);
    }
  }

  get firstFile() {
    return [...this.shown.values()].find(({ item }) => !item.isFolder);
  }

  keepStop(button) {
    const item = button?.closest(".item");
    if (item) {
      this.list
        .querySelectorAll('.item[tabindex="0"]')
        .forEach(other => (other.tabIndex = -1));
      item.tabIndex = 0;
    }
  }

  moveFocus(event) {
    const step = STEPS[event.key];
    const current = event.target.closest(".item");
    if (!step || !current) {
      return;
    }
    event.preventDefault();
    const columns = getComputedStyle(this.list).gridTemplateColumns.split(
      " "
    ).length;
    const buttons = [...this.list.querySelectorAll(".item")];
    const isSideways = ["ArrowRight", "ArrowLeft"].includes(event.key);
    const isReversed = isSideways && this.list.matches(":dir(rtl)");
    const distance = step(columns) * (isReversed ? -1 : 1);
    let index = buttons.indexOf(current) + distance;
    while (buttons[index]?.disabled) {
      index += Math.sign(distance);
    }
    const next = buttons[index];
    if (next) {
      next.focus();
      this.focused(next);
    }
  }

  async reached({ isIntersecting, target }) {
    if (!isIntersecting) {
      return;
    }
    this.watcher.unobserve(target);
    const picture = await this.shown.get(target)?.picture();
    if (picture && target.isConnected) {
      this.pictures.show(target.querySelector(".picture"), picture);
    }
  }
}
