const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const CAPTCHA_ANSWER = /g-recaptcha-response|h-captcha-response|cf-turnstile/i;
const LONGEST_NAME = 200;
const OUTLINE_MS = 4000;

function anchorOf(element) {
  return element.isFormAssociatedCustomElement
    ? element.internals.validationAnchor || element
    : element;
}

function parentOf(element) {
  return element.parentElement ?? element.getRootNode().host;
}

function hasBox(element) {
  const { width, height } = element.getBoundingClientRect();
  const isVisible = element.checkVisibility({
    opacityProperty: true,
    visibilityProperty: true,
  });
  return isVisible && width > 0 && height > 0;
}

function nameOf(field) {
  const label = field.labels?.[0]?.textContent.trim();
  const name =
    label ||
    field.getAttribute("aria-label") ||
    field.getAttribute("placeholder") ||
    field.getAttribute("name") ||
    field.id;
  return (name ?? "").slice(0, LONGEST_NAME);
}

export class BlockedSubmit {
  explainedForms = new WeakSet();
  outlined = null;

  constructor(actor) {
    this.actor = actor;
  }

  refused(event) {
    const win = this.actor.contentWindow;
    const form = event.target;
    const fields = [...event.detail].filter(
      field => field.documentGlobal === win
    );
    const isUserSubmit = win.document.hasValidTransientUserGestureActivation;
    const isShown = field =>
      Services.focus.elementIsFocusable(anchorOf(field), 0);
    if (!isUserSubmit || !fields.length || fields.some(isShown)) {
      return;
    }
    if (this.explainedForms.has(form)) {
      return;
    }
    this.explainedForms.add(form);
    const captcha = fields.find(field =>
      CAPTCHA_ANSWER.test(`${field.name} ${field.id}`)
    );
    const field = captcha ?? fields[0];
    this.actor.sendAsyncMessage("MeliodasForms:Hidden", {
      fieldId: this.actor.idOf(field),
      name: nameOf(field),
      isCaptcha: Boolean(captcha),
    });
  }

  show(field) {
    let shown = parentOf(field);
    while (shown && !hasBox(shown)) {
      shown = parentOf(shown);
    }
    if (!shown) {
      return;
    }
    this.clearOutline();
    const { outline } = shown.style;
    shown.scrollIntoView({ block: "center", inline: "nearest" });
    shown.style.outline = "3px solid Highlight";
    this.outlined = {
      element: shown,
      outline,
      timer: lazy.setTimeout(() => this.clearOutline(), OUTLINE_MS),
    };
  }

  clearOutline() {
    if (!this.outlined) {
      return;
    }
    lazy.clearTimeout(this.outlined.timer);
    this.outlined.element.style.outline = this.outlined.outline;
    this.outlined = null;
  }
}
