import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const PALETTES = "chrome://browser/content/meliodaslook/palettes.css";
const PREF = /"(meliodas\.colors\.\w+)",\s*"([\w-]+)"/;
const SHOWN_COLORS = ["frame", "surface", "active-tab", "accent", "text"];

window.MozXULElement.insertFTLIfNeeded("browser/meliodasLook.ftl");

function importedSheets(sheet) {
  return [...sheet.cssRules]
    .filter(rule => rule instanceof CSSImportRule && rule.styleSheet)
    .flatMap(({ styleSheet }) => [styleSheet, ...importedSheets(styleSheet)]);
}

const paletteSheet = [...document.styleSheets]
  .flatMap(importedSheets)
  .find(({ href }) => href === PALETTES);
const palettes = [...paletteSheet.cssRules]
  .filter(rule => rule instanceof CSSMediaRule)
  .map(rule => {
    const [, pref, id] = PREF.exec(rule.conditionText);
    return { pref, id, values: rule.cssRules[0].style.cssText };
  });

class PalettePreview extends HTMLElement {
  static observedAttributes = ["palette"];

  attributeChangedCallback(_name, _before, chosen) {
    const palette = palettes.find(({ id }) => id === chosen);
    this.style.cssText = palette.values;
    const strip = document.createElement("span");
    strip.className = "palette-strip";
    for (const color of SHOWN_COLORS) {
      const part = document.createElement("span");
      part.style.backgroundColor = `var(--meliodas-${color})`;
      strip.append(part);
    }
    const name = document.createElement("span");
    document.l10n.setAttributes(name, `look-colors-${palette.id}`);
    this.replaceChildren(strip, name);
  }
}
customElements.define("palette-preview", PalettePreview);

const sidesInUseFirst = window.matchMedia("(prefers-color-scheme: dark)")
  .matches
  ? ["dark", "light"]
  : ["light", "dark"];

function chooser(side) {
  const pref = `meliodas.colors.${side}`;
  const id = `meliodasColors-${side}`;
  Preferences.addAll([{ id: pref, type: "string" }]);
  Preferences.addSetting({ id, pref });
  return {
    id,
    l10nId: `look-colors-${side}`,
    control: "moz-visual-picker",
    controlAttrs: { class: `palette-chooser ${side}` },
    options: palettes
      .filter(palette => palette.pref === pref)
      .map(palette => ({
        value: palette.id,
        options: [
          {
            control: "palette-preview",
            controlAttrs: { class: "palette-preview", palette: palette.id },
          },
        ],
      })),
  };
}

SettingGroupManager.registerGroups({
  colors: {
    l10nId: "look-colors",
    headingLevel: 2,
    items: sidesInUseFirst.map(chooser),
  },
});
