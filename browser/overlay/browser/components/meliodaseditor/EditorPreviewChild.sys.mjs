const DIALOG_ANSWERS = {
  alert: undefined,
  confirm: false,
  print: undefined,
  prompt: null,
};
const MAX_TEXT_LENGTH = 4000;
const LEVELS = ["error", "warn", "info", "debug"];

function consoleStorage() {
  return Cc["@mozilla.org/consoleAPI-storage;1"].getService(
    Ci.nsIConsoleAPIStorage
  );
}

function describeError({ name, message, fileName = "", lineNumber = 0 }) {
  const file = URL.parse(fileName)?.pathname ?? "";
  const description = [name, message].filter(Boolean).join(": ");
  return `${description}${file ? ` (${file}:${lineNumber})` : ""}`;
}

function describe(value) {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "function") {
    return `function ${value.name}`;
  }
  if (typeof value !== "object" || value === null) {
    return String(value);
  }
  if (Error.isError(value)) {
    return describeError(value);
  }
  try {
    return value.outerHTML ?? JSON.stringify(value) ?? String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

export class EditorPreviewChild extends JSWindowActorChild {
  onLogged = message => this.logged(message);

  actorCreated() {
    consoleStorage().addLogEventListener(
      this.onLogged,
      Cc["@mozilla.org/systemprincipal;1"].createInstance(Ci.nsIPrincipal)
    );
  }

  didDestroy() {
    consoleStorage().removeLogEventListener(this.onLogged);
  }

  send(level, text) {
    this.sendAsyncMessage("EditorPreview:Output", {
      level,
      text: text.slice(0, MAX_TEXT_LENGTH),
    });
  }

  logged({ innerID, level, arguments: values }) {
    if (innerID === this.manager?.innerWindowId) {
      this.send(
        LEVELS.includes(level) ? level : "log",
        Array.from(values, describe).join(" ")
      );
    }
  }

  handleEvent(event) {
    switch (event.type) {
      case "DOMWindowCreated":
        this.replaceDialogs();
        break;
      case "error":
        this.failed(event);
        break;
      case "unhandledrejection":
        this.send("error", describe(event.reason));
        break;
      case "securitypolicyviolation":
        this.send("blocked", event.blockedURI);
        break;
    }
  }

  replaceDialogs() {
    for (const [name, answer] of Object.entries(DIALOG_ANSWERS)) {
      Cu.exportFunction(
        text => {
          this.send("dialog", `${name}: ${text}`);
          return answer;
        },
        this.contentWindow,
        { defineAs: name }
      );
    }
  }

  failed(event) {
    if (event.message === undefined) {
      const { src, href } = event.target;
      this.send("missing", src || href || "");
      return;
    }
    const file = URL.parse(event.filename)?.pathname ?? "";
    this.send("error", `${event.message} (${file}:${event.lineno})`);
  }
}
