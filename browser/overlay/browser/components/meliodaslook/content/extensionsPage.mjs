import { addSettingsNavigation } from "chrome://browser/content/meliodaslook/extensionsNavigation.mjs";
import { iconAddress } from "chrome://browser/content/meliodaslook/settingsNavigation.mjs";
import "chrome://browser/content/meliodaslook/videoHelpers.mjs";
import {
  getOptionsType,
  hasPermission,
  isPending,
} from "chrome://mozapps/content/extensions/aboutaddons-utils.mjs";
import "chrome://mozapps/content/extensions/components/addon-list.mjs";
import "chrome://mozapps/content/extensions/components/addon-page-header.mjs";
import "chrome://mozapps/content/extensions/components/search-addons.mjs";

const OTHER_TYPES = new Set(["dictionary", "locale", "sitepermission", "mlmodel"]);

class FindExtensions extends customElements.get("search-addons") {
  connectedCallback() {
    super.connectedCallback();
    this.input.setAttribute("iconsrc", iconAddress("search"));
    document.l10n.setAttributes(this.input, "extensions-find");
    this.button.removeAttribute("iconsrc");
    this.button.setAttribute("type", "primary");
    document.l10n.setAttributes(this.button, "extensions-find-button");
  }
}
customElements.define("find-extensions", FindExtensions);

function textElement(tag, l10nId) {
  const element = document.createElement(tag);
  document.l10n.setAttributes(element, l10nId);
  return element;
}

function card(name, l10nId, ...contents) {
  const section = document.createElement("section");
  section.className = "meliodas-card";
  section.id = `extensions-${name}`;
  const header = document.createElement("header");
  header.append(textElement("h2", l10nId));
  section.append(header, ...contents);
  return section;
}

function describedCard(name, l10nId, content) {
  const section = card(name, l10nId, content);
  section
    .querySelector("header")
    .append(textElement("p", `${l10nId}-description`));
  return section;
}

function installedList(type, isListed) {
  const list = document.createElement("addon-list");
  list.type = type;
  list.setSections([
    {
      headingId: "extension-enabled-heading",
      filterFn: addon =>
        !addon.hidden && !isPending(addon, "uninstall") && isListed(addon),
    },
  ]);
  return list;
}

function noExtensionsYet() {
  const row = document.createElement("div");
  row.className = "meliodas-row meliodas-no-extensions";
  const picture = document.createElement("img");
  picture.src = iconAddress("settings-extensions");
  picture.alt = "";
  const text = document.createElement("div");
  text.append(
    textElement("h3", "extensions-none"),
    textElement("p", "extensions-none-description")
  );
  row.append(picture, text);
  return row;
}

export async function buildExtensionsView() {
  const extensions = installedList("extension", () => true);
  const others = installedList("all", ({ type }) => OTHER_TYPES.has(type));
  const view = document.createDocumentFragment();
  view.append(
    card("yours", "extensions-yours", extensions, noExtensionsYet()),
    card("others", "extensions-others", others),
    describedCard("add", "extensions-add", document.createElement("find-extensions")),
    describedCard("video", "extensions-video", document.createElement("video-helpers"))
  );
  await Promise.all([extensions.render(), others.render()]);
  return view;
}

function actionButton(action, l10nId) {
  const button = document.createElement("moz-button");
  button.setAttribute("action", action);
  document.l10n.setAttributes(button, l10nId);
  return button;
}

export function addDetailActions(addonCard) {
  const { addon } = addonCard;
  const actions = document.createElement("div");
  actions.className = "meliodas-actions";
  if (getOptionsType(addon) === "tab") {
    actions.append(actionButton("preferences", "extensions-options"));
  }
  if (hasPermission(addon, "uninstall")) {
    actions.append(actionButton("remove", "extensions-remove"));
  }
  addonCard.append(actions);
}

async function nameOffState() {
  const off = await document.l10n.formatValue("extensions-off");
  document.documentElement.style.setProperty("--extension-off", `"${off}"`);
}

function simplifyMoreMenu() {
  const button = document.querySelector("#page-header .more-options-button");
  button.setAttribute("iconsrc", iconAddress("menu-more"));
  document.l10n.setAttributes(button, "extensions-more");
  for (const line of document.querySelectorAll("#page-options hr")) {
    line.hidden = true;
  }
}

addSettingsNavigation();
simplifyMoreMenu();
nameOffState();
