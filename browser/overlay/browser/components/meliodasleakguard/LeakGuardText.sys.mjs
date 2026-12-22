const RESOURCE = "browser/meliodasLeakGuard.ftl";

let localization = null;

export function leakGuardText(id, details = {}) {
  localization ??= new Localization([RESOURCE], true);
  return localization.formatValueSync(id, details);
}

export function describeValue({ kind, scrambled }) {
  return leakGuardText("leak-guard-value", {
    kind,
    scrambled: String(scrambled),
  });
}
