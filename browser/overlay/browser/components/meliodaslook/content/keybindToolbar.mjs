import {
  formatText,
  keybindPage,
} from "chrome://browser/content/meliodaslook/keybindPage.mjs";

const { resetAllKeybinds } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/Keybinds.sys.mjs"
);

function createButton(l10nId, onPress) {
  const button = document.createElement("moz-button");
  document.l10n.setAttributes(button, l10nId);
  button.addEventListener("click", onPress);
  return button;
}

class KeybindToolbar extends HTMLElement {
  #search;
  #resetButton;
  #question;
  #questionText;
  #restoreButton;
  #status;

  #update = () => {
    const { changed, query, shown } = keybindPage;
    this.#resetButton.disabled = !changed.length;
    if (!changed.length) {
      this.#question.hidden = true;
    }
    this.toggleAttribute("without-results", Boolean(query) && !shown.length);
    this.#status.textContent = formatText(
      query ? "keybind-results" : "keybind-total",
      { count: shown.length, query }
    );
  };

  connectedCallback() {
    if (!this.#search) {
      this.#build();
    }
    keybindPage.addEventListener("change", this.#update);
    this.#update();
  }

  disconnectedCallback() {
    keybindPage.removeEventListener("change", this.#update);
  }

  #build() {
    this.#search = document.createElement("moz-input-search");
    this.#search.className = "keybind-search";
    this.#search.setAttribute("search-l10n-ids", "keybind-other-names");
    document.l10n.setAttributes(this.#search, "keybind-search");
    this.#search.addEventListener("input", () =>
      keybindPage.search(this.#search.value)
    );
    this.#resetButton = createButton("keybind-reset-all", () => this.#ask());
    const tools = document.createElement("div");
    tools.className = "keybind-toolbar";
    tools.append(this.#search, this.#resetButton);
    this.#status = document.createElement("p");
    this.#status.className = "keybind-status";
    this.#status.setAttribute("role", "status");
    this.append(tools, this.#createQuestion(), this.#status);
    new IntersectionObserver(([{ isIntersecting }], watcher) => {
      if (isIntersecting) {
        watcher.disconnect();
        keybindPage.start();
      }
    }).observe(this);
  }

  #createQuestion() {
    this.#question = document.createElement("div");
    this.#question.className = "keybind-reset-question";
    this.#question.hidden = true;
    this.#question.setAttribute("role", "group");
    this.#questionText = document.createElement("p");
    this.#question.ariaLabelledByElements = [this.#questionText];
    this.#restoreButton = createButton("keybind-reset-all-confirm", () =>
      this.#restore()
    );
    this.#restoreButton.type = "primary";
    this.#question.append(
      this.#questionText,
      this.#restoreButton,
      createButton("keybind-reset-all-cancel", () => this.#close())
    );
    this.#question.addEventListener("keydown", ({ key }) => {
      if (key === "Escape") {
        this.#close();
      }
    });
    return this.#question;
  }

  #ask() {
    document.l10n.setAttributes(
      this.#questionText,
      "keybind-reset-all-question",
      { count: keybindPage.changed.length }
    );
    this.#question.hidden = false;
    this.#restoreButton.focus();
  }

  #restore() {
    this.#search.focus();
    resetAllKeybinds(keybindPage.keybinds).catch(console.error);
  }

  #close() {
    this.#question.hidden = true;
    this.#resetButton.focus();
  }
}
customElements.define("keybind-toolbar", KeybindToolbar);
