export const SEARCH_TEXTS = "browser/meliodasSearch.ftl";

let localization = null;

export function searchText(id, details = {}) {
  localization ??= new Localization([SEARCH_TEXTS], true);
  return localization.formatValueSync(id, details);
}
