const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * KILOBYTE;

export function sizeText(bytes) {
  const [amount, unit] = [
    [bytes / MEGABYTE, "megabyte"],
    [bytes / KILOBYTE, "kilobyte"],
    [bytes, "byte"],
  ].find(([size]) => size >= 1) ?? [bytes, "byte"];
  return new Intl.NumberFormat(undefined, {
    style: "unit",
    unit,
    unitDisplay: unit === "byte" ? "long" : "short",
    maximumFractionDigits: 1,
  }).format(amount);
}

function dateText(date) {
  return date
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date)
    : "";
}

export class ShelfGrid {
  constructor({ list, template, rules, acceptsMany, onOpen, onSelect }) {
    Object.assign(this, {
      list,
      template,
      rules,
      acceptsMany,
      onOpen,
      onSelect,
    });
    this.selected = new Map();
    this.pictureAddresses = new Set();
    this.watcher = new IntersectionObserver(
      entries => entries.forEach(entry => this.showPicture(entry)),
      { root: list, rootMargin: "200px" }
    );
    this.pictureLoaders = new WeakMap();
  }

  clear() {
    this.selected.clear();
    this.watcher.disconnect();
    this.pictureAddresses.forEach(address => URL.revokeObjectURL(address));
    this.pictureAddresses.clear();
    this.list.replaceChildren();
    this.onSelect();
  }

  append(items, loadPicture) {
    this.list.append(...items.map(item => this.row(item, loadPicture)));
  }

  row(item, loadPicture) {
    const row = this.template.content.firstElementChild.cloneNode(true);
    const button = row.querySelector(".item");
    const isAllowed = this.rules.allows(item);
    row.querySelector(".name").textContent = item.label || item.name;
    row.querySelector(".details").textContent = [
      dateText(item.date),
      item.size ? sizeText(item.size) : "",
    ]
      .filter(Boolean)
      .join(" · ");
    button.title = item.name;
    button.classList.toggle("folder", Boolean(item.isFolder));
    button.disabled = !isAllowed;
    if (!item.isFolder) {
      button.setAttribute("aria-pressed", "false");
    }
    button.addEventListener("click", () => this.clicked(item, button));
    button.addEventListener("dblclick", () => this.doubleClicked(item, button));
    if (item.hasPreview) {
      this.pictureLoaders.set(button, () => loadPicture(item));
      this.watcher.observe(button);
    }
    return row;
  }

  doubleClicked(item, button) {
    if (!item.isFolder && !this.acceptsMany) {
      this.selected.set(item.id, { item, button });
      button.setAttribute("aria-pressed", "true");
      this.onSelect();
      this.onOpen(item);
    }
  }

  clicked(item, button) {
    if (item.isFolder) {
      this.onOpen(item);
      return;
    }
    const wasSelected = this.selected.has(item.id);
    if (!this.acceptsMany) {
      this.selected.forEach(({ button: other }) =>
        other.setAttribute("aria-pressed", "false")
      );
      this.selected.clear();
    }
    if (wasSelected) {
      this.selected.delete(item.id);
    } else {
      this.selected.set(item.id, { item, button });
    }
    button.setAttribute("aria-pressed", String(!wasSelected));
    this.onSelect();
  }

  get items() {
    return [...this.selected.values()].map(({ item }) => item);
  }

  async showPicture({ isIntersecting, target }) {
    if (!isIntersecting) {
      return;
    }
    this.watcher.unobserve(target);
    const picture = await this.pictureLoaders.get(target)().catch(() => null);
    if (!picture || !target.isConnected) {
      return;
    }
    const address = URL.createObjectURL(picture);
    this.pictureAddresses.add(address);
    const image = document.createElement("img");
    image.alt = "";
    image.src = address;
    target.querySelector(".picture").replaceChildren(image);
  }
}
