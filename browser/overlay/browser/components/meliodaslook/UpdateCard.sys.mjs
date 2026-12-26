import { UpdateNews } from "moz-src:///browser/components/meliodasupdate/UpdateNews.sys.mjs";
import {
  createElement,
  createIcon,
  createText,
  TIMES,
  timeRows,
  updateWords,
} from "moz-src:///browser/components/meliodasupdate/UpdateWords.sys.mjs";

export class UpdateCard {
  #window;
  #chip;
  #panel;
  #content;

  constructor(window, chip) {
    this.#window = window;
    this.#chip = chip;
  }

  #build() {
    const { document } = this.#window;
    this.#content = createElement(document, "div", "update-card");
    this.#panel = document.createXULElement("panel");
    this.#panel.id = "meliodas-update-card";
    this.#panel.className = "panel-no-padding";
    this.#panel.setAttribute("type", "arrow");
    this.#panel.setAttribute("role", "dialog");
    this.#panel.append(this.#content);
    this.#panel.addEventListener("popupshown", () => this.#onToggle(true));
    this.#panel.addEventListener("popuphidden", () => this.#onToggle(false));
    document.getElementById("mainPopupSet").append(this.#panel);
  }

  #onToggle(isOpen) {
    this.#chip.setAttribute("aria-expanded", String(isOpen));
    if (isOpen) {
      this.#content.querySelector("button, moz-button")?.focus();
    }
  }

  toggle() {
    if (this.#panel?.state === "open") {
      this.close();
    } else {
      this.open();
    }
  }

  open() {
    if (this.#chip.hidden) {
      return;
    }
    if (!this.#panel) {
      this.#build();
    }
    this.render();
    this.#panel.openPopup(this.#chip, "bottomright topright", 0, 0, false, false);
  }

  close() {
    this.#panel?.hidePopup();
  }

  render() {
    const words = updateWords();
    if (!words || !this.#panel) {
      return;
    }
    const { document } = this.#window;
    const { key, version, isSecurity } = words;
    const details = { version };
    const title = createText(document, "strong", "", `update-${key}`, details);
    title.id = "meliodas-update-card-title";
    this.#panel.setAttribute("aria-labelledby", title.id);
    this.#content.toggleAttribute("meliodas-security", isSecurity);
    this.#content.replaceChildren(
      ...this.#choices(words),
      this.#closeButton()
    );
    this.#content.prepend(
      createElement(
        document,
        "header",
        "",
        title,
        createText(document, "p", "", `update-${key}-details`, details)
      )
    );
  }

  #closeButton() {
    const { document } = this.#window;
    const button = createElement(
      document,
      "button",
      "update-card-close",
      createIcon(document, "close")
    );
    button.type = "button";
    document.l10n.setAttributes(button, "update-not-now");
    button.addEventListener("click", () => {
      this.close();
      UpdateNews.fold();
    });
    return button;
  }

  #choices({ action }) {
    const { document } = this.#window;
    const { update, plan } = UpdateNews;
    if (update.phase === "ready" && !plan) {
      return [timeRows(document, TIMES, time => this.#pick(time))];
    }
    const buttons = plan
      ? [
          this.#button("restart", "primary", () => this.#pick("now")),
          this.#button("change", "default", () => UpdateNews.setPlan("")),
        ]
      : [];
    if (action) {
      buttons.push(
        this.#button(action, "primary", () => {
          this.close();
          this.#act(action);
        })
      );
    }
    return [createElement(document, "div", "update-card-buttons", ...buttons)];
  }

  #act(action) {
    if (action === "download") {
      UpdateNews.download(this.#window);
    } else {
      UpdateNews.showFile();
    }
  }

  #button(name, type, onClick) {
    const { document } = this.#window;
    const button = document.createElement("moz-button");
    button.type = type;
    document.l10n.setAttributes(button, `update-button-${name}`);
    button.addEventListener("click", onClick);
    return button;
  }

  #pick(time) {
    this.close();
    UpdateNews.pick(time, this.#window);
  }
}
