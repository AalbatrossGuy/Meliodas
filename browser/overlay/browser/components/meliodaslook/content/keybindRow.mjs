import {
  formatText,
  keybindPage,
} from "chrome://browser/content/meliodaslook/keybindPage.mjs";

const { capsOf, hasSameKeys, KEY_SEPARATOR, meaningsOf, spokenKeys } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/meliodaslook/KeyCaps.sys.mjs"
  );
const { createKeyCaps } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/KeyCapElements.sys.mjs"
);
const { changeKeybind, clearKeybind, findConflict, resetKeybind } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/meliodaslook/Keybinds.sys.mjs"
  );
const { KeyRecorder } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/KeyRecorder.sys.mjs"
);

const IS_MAC = KEY_SEPARATOR === "";

function create(tag, className, l10nId, args) {
  const element = document.createElement(tag);
  element.className = className;
  if (l10nId) {
    document.l10n.setAttributes(element, l10nId, args);
  }
  return element;
}

function createButton(className, l10nId, args, onPress) {
  const button = create("button", className, l10nId, args);
  button.addEventListener("click", onPress);
  return button;
}

function createCaps(caps, l10nId = "keybind-keys") {
  const element = create("span", "keybind-caps", l10nId, {
    keys: spokenKeys(caps),
  });
  element.setAttribute("role", "img");
  element.append(...createKeyCaps(document, caps));
  return element;
}

export class KeybindRow extends HTMLElement {
  #recorder = null;

  show(keybind) {
    this.keybind = keybind;
    this.setAttribute("role", "listitem");
    this.dataset.keybind = keybind.id;
    this.toggleAttribute("changed", keybind.isChanged);
    this.#rest();
  }

  focusKeys() {
    this.querySelector(".keybind-keys").focus();
  }

  #rest() {
    this.#stopRecording();
    const { isFixed } = this.keybind;
    const keys = isFixed ? [this.#fixedKeys()] : [this.#tools(), this.#keys()];
    this.removeAttribute("state");
    this.replaceChildren(this.#label(), ...keys);
  }

  #label() {
    const { name, note, sharedWith } = this.keybind;
    const label = create("span", "keybind-label");
    const title = create("span", "keybind-name");
    title.textContent = name;
    label.append(title);
    if (note) {
      const detail = create("span", "keybind-note");
      detail.textContent = note;
      label.append(" ", detail);
    }
    if (sharedWith) {
      const shared = create("span", "keybind-shared", "keybind-shared", {
        other: sharedWith,
      });
      label.append(" ", shared);
    }
    return label;
  }

  #fixedKeys() {
    const { caps, otherCaps = [], isSystemSet } = this.keybind;
    const reason = isSystemSet ? "keybind-system-set" : "keybind-fixed";
    const keys = create("span", "keybind-fixed");
    keys.append(...[caps, ...otherCaps].map(set => createCaps(set, reason)));
    return keys;
  }

  #keys() {
    const { caps, name } = this.keybind;
    const isSet = caps.length > 0;
    const button = createButton(
      "keybind-keys",
      isSet ? "keybind-change" : "keybind-set",
      { name, keys: spokenKeys(caps) },
      () => this.#record()
    );
    const icon = create("img", "keybind-icon");
    icon.src = "chrome://browser/content/meliodaslook/icons/keybind-change.svg";
    icon.alt = "";
    const empty = create("span", "keybind-empty", "keybind-not-set");
    button.append(icon, isSet ? createCaps(caps) : empty);
    return button;
  }

  #tools() {
    const { caps, defaultCaps, isChanged, name } = this.keybind;
    const tools = create("span", "keybind-tools");
    if (caps.length) {
      tools.append(
        createButton("keybind-tool clear", "keybind-clear", { name }, () =>
          this.#save(clearKeybind(this.keybind))
        )
      );
    }
    if (isChanged) {
      const keys = defaultCaps.join(KEY_SEPARATOR);
      tools.append(
        createButton(
          "keybind-tool reset",
          keys ? "keybind-reset" : "keybind-reset-empty",
          { name, keys },
          () => this.#reset()
        )
      );
    }
    return tools;
  }

  #save(saving) {
    keybindPage.nextFocus = this.keybind.id;
    saving.catch(console.error);
  }

  #reset() {
    const { keybind } = this;
    const { keybinds } = keybindPage;
    const conflict = findConflict(keybinds, keybind, [keybind.defaultCaps]);
    if (conflict) {
      this.#askToReplace(keybind.defaultCaps, conflict, () =>
        this.#save(resetKeybind(keybind, conflict))
      );
    } else {
      this.#save(resetKeybind(keybind));
    }
  }

  #record() {
    const { name } = this.keybind;
    const hint = create("span", "keybind-note", "keybind-cancel-hint");
    const field = create("input", "keybind-recorder", "keybind-recorder", {
      name,
    });
    field.readOnly = true;
    field.addEventListener("blur", () => this.#recorder && this.#rest());
    this.setAttribute("state", "recording");
    this.replaceChildren(this.#label(), hint, field);
    this.#recorder = new KeyRecorder(keybindPage.browserWindow, {
      onHeld: caps => {
        field.value = caps.join(KEY_SEPARATOR);
      },
      onShortcut: (shortcut, problem) => this.#take(shortcut, problem),
      onCancel: () => this.#cancel(),
    });
    field.focus();
  }

  #stopRecording() {
    this.#recorder?.stop();
    this.#recorder = null;
  }

  #cancel() {
    this.#rest();
    this.focusKeys();
  }

  #take(shortcut, problem) {
    const { keybind } = this;
    const caps = capsOf(shortcut);
    if (hasSameKeys(caps, keybind.caps)) {
      this.#cancel();
      return;
    }
    const conflict = findConflict(
      keybindPage.keybinds,
      keybind,
      meaningsOf(caps)
    );
    if (conflict?.isFixed) {
      this.#explain("keybind-problem-fixed", caps, conflict);
    } else if (problem === "typing" && !IS_MAC) {
      this.#ask("keybind-types-characters", caps, null, "keybind-use-anyway", () =>
        this.#settle(shortcut, conflict)
      );
    } else if (problem) {
      this.#explain(`keybind-problem-${problem}`, caps);
    } else if (!keybind.accepts(shortcut)) {
      this.#explain("keybind-problem-extension", caps);
    } else {
      this.#settle(shortcut, conflict);
    }
  }

  #settle(shortcut, conflict) {
    if (conflict) {
      this.#askToReplace(capsOf(shortcut), conflict, () =>
        this.#change(shortcut, conflict)
      );
    } else {
      this.#change(shortcut);
    }
  }

  #change(shortcut, conflict) {
    this.#stopRecording();
    this.#save(
      changeKeybind(keybindPage.browserWindow, this.keybind, shortcut, conflict)
    );
  }

  #explain(l10nId, caps, other) {
    this.querySelector(".keybind-message")?.remove();
    this.append(this.#message(l10nId, caps, other));
    this.querySelector(".keybind-recorder").value = "";
  }

  #message(l10nId, caps, other) {
    const message = create("p", "keybind-message");
    message.textContent = formatText(l10nId, {
      keys: caps.join(KEY_SEPARATOR),
      other: other?.name ?? "",
    });
    message.setAttribute("role", "alert");
    return message;
  }

  #askToReplace(caps, conflict, onReplace) {
    this.#ask("keybind-conflict", caps, conflict, "keybind-replace", onReplace);
  }

  #ask(l10nId, caps, other, answerId, onAccept) {
    this.#stopRecording();
    const message = this.#message(l10nId, caps, other);
    const accept = createButton(
      "keybind-answer primary",
      answerId,
      null,
      onAccept
    );
    accept.ariaDescribedByElements = [message];
    const keep = createButton("keybind-answer", "keybind-keep", null, () =>
      this.#cancel()
    );
    const question = create("div", "keybind-question");
    question.append(message, accept, keep);
    question.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        event.preventDefault();
        this.#cancel();
      }
    });
    this.setAttribute("state", "asking");
    this.replaceChildren(this.#label(), createCaps(caps), question);
    accept.focus();
  }

  disconnectedCallback() {
    this.#stopRecording();
  }
}
customElements.define("keybind-row", KeybindRow);
