import { UpdateCard } from "moz-src:///browser/components/meliodaslook/UpdateCard.sys.mjs";
import { OPEN_CARD } from "moz-src:///browser/components/meliodasupdate/UpdateMessages.sys.mjs";
import {
  UPDATE_NEWS,
  UpdateNews,
} from "moz-src:///browser/components/meliodasupdate/UpdateNews.sys.mjs";
import {
  createElement,
  createIcon,
  updateIcon,
  updateWords,
} from "moz-src:///browser/components/meliodasupdate/UpdateWords.sys.mjs";
import { SmoothWidth } from "moz-src:///browser/components/meliodaslook/SmoothWidth.sys.mjs";

const TOPICS = [UPDATE_NEWS, OPEN_CARD];
const TOOLS_GAP_PX = 4;

export class UpdateChip {
  #window;
  #button;
  #icon;
  #label;
  #card;

  constructor(window) {
    this.#window = window;
    window.MozXULElement.insertFTLIfNeeded("browser/meliodasUpdates.ftl");
    this.#build();
    this.#card = new UpdateCard(window, this.#button);
    TOPICS.forEach(topic => Services.obs.addObserver(this, topic));
    window.addEventListener(
      "unload",
      () => TOPICS.forEach(topic => Services.obs.removeObserver(this, topic)),
      { once: true }
    );
    this.#render();
  }

  observe(subject, topic) {
    if (topic === UPDATE_NEWS) {
      this.#render();
    } else if (subject === this.#window) {
      this.#card.open();
    }
  }

  #build() {
    const { document } = this.#window;
    this.#icon = createIcon(document, "ready");
    this.#label = createElement(document, "span", "");
    this.#button = createElement(
      document,
      "button",
      "meliodas-tool",
      this.#icon,
      this.#label
    );
    this.#button.id = "meliodas-update";
    this.#button.hidden = true;
    this.#button.setAttribute("skipintoolbarset", "true");
    this.#button.setAttribute("overflows", "false");
    this.#button.setAttribute("aria-haspopup", "dialog");
    this.#button.setAttribute("aria-expanded", "false");
    this.#button.addEventListener("click", () => this.#card.toggle());
    document.getElementById("urlbar-container").after(this.#button);
    new SmoothWidth(this.#button, {
      watched: new Map([
        [this.#button, { attributeFilter: ["meliodas-words"] }],
      ]),
      contentKey: () => this.#button.getAttribute("meliodas-words"),
    });
    new this.#window.ResizeObserver(() => this.#fit()).observe(
      document.getElementById("nav-bar-customization-target")
    );
  }

  #render() {
    const words = updateWords();
    this.#button.hidden = !words;
    if (!words) {
      this.#card.close();
      return;
    }
    const { document } = this.#window;
    const { icon, key, version, isSecurity } = words;
    const { isFolded } = UpdateNews;
    this.#icon.src = updateIcon(icon);
    document.l10n.setAttributes(this.#label, `update-chip-${key}`);
    document.l10n.setAttributes(this.#button, `update-chip-title-${key}`, {
      version,
    });
    this.#button.toggleAttribute("meliodas-folded", isFolded);
    this.#button.toggleAttribute("meliodas-security", isSecurity);
    this.#button.setAttribute("meliodas-words", isFolded ? "" : key);
    this.#card.render();
    this.#fit();
  }

  #fit() {
    if (this.#button.hidden) {
      return;
    }
    this.#button.removeAttribute("meliodas-tight");
    const chip = this.#button.getBoundingClientRect();
    const isCovering = [...this.#button.parentElement.children].some(tool => {
      const { left, right, top, width } = tool.getBoundingClientRect();
      return (
        tool !== this.#button &&
        width > 0 &&
        Math.abs(top - chip.top) < TOOLS_GAP_PX &&
        left < chip.right &&
        right + TOOLS_GAP_PX > chip.left
      );
    });
    this.#button.toggleAttribute("meliodas-tight", isCovering);
  }
}
