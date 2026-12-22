const RESOURCE = "browser/meliodasPaperwork.ftl";

let localization = null;

export function paperworkText(id, details = {}) {
  localization ??= new Localization([RESOURCE], true);
  return localization.formatValueSync(id, details);
}
