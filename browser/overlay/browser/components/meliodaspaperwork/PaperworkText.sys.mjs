export const PAPERWORK_TEXTS = "browser/meliodasPaperwork.ftl";

let localization = null;

export function paperworkText(id, details = {}) {
  localization ??= new Localization([PAPERWORK_TEXTS], true);
  return localization.formatValueSync(id, details);
}
