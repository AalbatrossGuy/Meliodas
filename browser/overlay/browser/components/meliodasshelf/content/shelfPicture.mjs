const KILOBYTE = 1024;
const MEGABYTE = KILOBYTE * KILOBYTE;
const LONGEST_EXTENSION = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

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

function daysAgo(date) {
  const midnight = time => new Date(time).setHours(0, 0, 0, 0);
  return Math.round((midnight(Date.now()) - midnight(date)) / DAY_MS);
}

function dateText(date) {
  if (!date) {
    return "";
  }
  const days = daysAgo(date);
  if (days === 0 || days === 1) {
    const words = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
    const text = words.format(-days, "day");
    return text.charAt(0).toLocaleUpperCase() + text.slice(1);
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    date
  );
}

export function factsOf({ date, size }) {
  return [dateText(date), size ? sizeText(size) : ""]
    .filter(Boolean)
    .join(" · ");
}

function extensionOf(name) {
  const extension = name.includes(".") ? name.split(".").at(-1) : "";
  return extension.length <= LONGEST_EXTENSION ? extension.toUpperCase() : "";
}

export function showPlainPicture(box, item) {
  box.classList.toggle("folder", Boolean(item.isFolder));
  box.dataset.extension = item.isFolder ? "" : extensionOf(item.name);
  box.replaceChildren();
}

export class PictureAddresses {
  #addresses = new Map();

  addressOf(picture) {
    if (!this.#addresses.has(picture)) {
      this.#addresses.set(picture, URL.createObjectURL(picture));
    }
    return this.#addresses.get(picture);
  }

  release() {
    this.#addresses.forEach(address => URL.revokeObjectURL(address));
    this.#addresses.clear();
  }

  show(box, picture) {
    if (typeof picture === "string") {
      const text = document.createElement("span");
      text.className = "text-picture";
      text.textContent = picture;
      box.replaceChildren(text);
      return;
    }
    const image = document.createElement("img");
    image.alt = "";
    image.addEventListener("error", () => image.remove());
    image.src = this.addressOf(picture);
    box.replaceChildren(image);
  }
}
