export const LEAK_GUARD_TEXTS = "browser/meliodasLeakGuard.ftl";

let localization = null;

export function leakGuardText(id, details = {}) {
  localization ??= new Localization([LEAK_GUARD_TEXTS], true);
  return localization.formatValueSync(id, details);
}

export function describeValue({ kind, scrambled }) {
  return leakGuardText("leak-guard-value", {
    kind,
    scrambled: String(scrambled),
  });
}
