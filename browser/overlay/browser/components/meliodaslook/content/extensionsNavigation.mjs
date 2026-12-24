import "chrome://global/content/elements/moz-input-search.mjs";
import "chrome://global/content/elements/moz-page-nav.mjs";
import {
  navigationEntries,
  SETTINGS_PAGES,
  viewName,
} from "chrome://browser/content/meliodaslook/settingsNavigation.mjs";
import { gViewController } from "chrome://mozapps/content/extensions/view-controller.mjs";

const OWN_PAGE = "extensions";

function openSettings(place) {
  window.location.assign(`about:preferences#${place}`);
}

function pageOpeners() {
  const openers = Object.keys(SETTINGS_PAGES).map(id => [
    id,
    () => openSettings(id),
  ]);
  return {
    ...Object.fromEntries(openers),
    [OWN_PAGE]: () => gViewController.loadView("list/extension"),
  };
}

function searchField() {
  const field = document.createElement("moz-input-search");
  field.id = "searchInput";
  field.slot = "subheading";
  field.setAttribute("data-l10n-attrs", "placeholder");
  document.l10n.setAttributes(field, "search-input-box2");
  field.addEventListener("MozInputSearch:search", ({ detail }) => {
    const query = detail.query.trim();
    if (query) {
      openSettings(`find=${encodeURIComponent(query)}`);
    }
  });
  return field;
}

export function addSettingsNavigation() {
  const navigation = document.createElement("moz-page-nav");
  navigation.id = "categories";
  navigation.setAttribute("allownoselection", "true");
  navigation.setAttribute("alwaysexpanded", "");
  navigation.setAttribute("currentView", viewName(OWN_PAGE));
  document.l10n.setAttributes(navigation, "category-nav-heading");
  navigation.append(searchField(), ...navigationEntries(pageOpeners()));
  document.getElementById("sidebar").append(navigation);
}
