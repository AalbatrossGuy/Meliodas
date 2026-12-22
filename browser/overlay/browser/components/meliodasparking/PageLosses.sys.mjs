const LIVE_ADDRESS = /^wss?:/;
const SENDING_METHODS = ["POST", "PUT", "PATCH"];
const EVENT_STREAM = "text/event-stream";
const LONG_NUMBER = /^\d(?:[ -]?\d){11,18}$/;
const PLAIN_INPUTS = "input, textarea";

function isEventStream(request) {
  try {
    return request.contentType === EVENT_STREAM;
  } catch {
    return false;
  }
}

function lossFromRequest(request) {
  if (LIVE_ADDRESS.test(request.name)) {
    return "live";
  }
  if (!(request instanceof Ci.nsIHttpChannel)) {
    return null;
  }
  if (isEventStream(request)) {
    return "live";
  }
  return SENDING_METHODS.includes(request.requestMethod) ? "upload" : null;
}

function isSecret(field) {
  return (
    field.type === "password" ||
    field.hasBeenTypePassword ||
    field.autocomplete.startsWith("cc-") ||
    LONG_NUMBER.test(field.value)
  );
}

function lossFromField(field) {
  if (field.type === "file") {
    return field.files.length ? "files" : null;
  }
  const isTyped =
    field.value !== field.defaultValue && field.checkVisibility();
  if (!isTyped) {
    return null;
  }
  if (isSecret(field)) {
    return "secrets";
  }
  const isGuarded =
    field.autocomplete === "off" ||
    (field.localName === "input" && field.form?.autocomplete === "off");
  return isGuarded ? "guarded" : null;
}

export function pageLosses(document) {
  const requests = document.documentLoadGroup?.requests ?? [];
  const losses = [
    ...Array.from(requests, lossFromRequest),
    ...Array.from(document.querySelectorAll(PLAIN_INPUTS), lossFromField),
  ];
  return [...new Set(losses.filter(Boolean))];
}
