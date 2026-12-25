import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { DATE_PARTS, dateText } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/NewTabClock.sys.mjs"
);
const {
  CLOCK_HOURS,
  CLOCK_PLACES,
  DESIGNS,
  NAME_LENGTH,
  NEW_TAB_BRANCH,
  NewTabSettings,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs"
);

const DATE_BRANCH = `${NEW_TAB_BRANCH}date`;

window.MozXULElement.insertFTLIfNeeded("browser/meliodasNewTab.ftl");

function addSetting(name, type) {
  const id = `newTab-${name}`;
  const pref = NEW_TAB_BRANCH + name;
  Preferences.addAll([{ id: pref, type }]);
  Preferences.addSetting({ id, pref });
  return id;
}

function choice(name, values, l10nPrefix) {
  return {
    id: addSetting(name, "string"),
    l10nId: l10nPrefix,
    control: "moz-select",
    options: values.map(value => ({ value, l10nId: `${l10nPrefix}-${value}` })),
  };
}

class NewTabDatePreview extends HTMLElement {
  #show = () => {
    this.textContent = dateText(new Date(), NewTabSettings.date);
  };

  #stop = () => {
    window.removeEventListener("unload", this.#stop);
    Services.prefs.removeObserver(DATE_BRANCH, this.#show);
  };

  connectedCallback() {
    Services.prefs.addObserver(DATE_BRANCH, this.#show);
    window.addEventListener("unload", this.#stop);
    this.#show();
  }

  disconnectedCallback() {
    this.#stop();
  }
}
customElements.define("new-tab-date-preview", NewTabDatePreview);

Preferences.addSetting({ id: "newTab-datePreview" });

function resetButton(id, names) {
  Preferences.addSetting({
    id,
    onUserClick: () =>
      names.forEach(name =>
        Services.prefs.clearUserPref(NEW_TAB_BRANCH + name)
      ),
  });
  return {
    id,
    l10nId: "new-tab-reset",
    control: "moz-button",
    iconSrc: "chrome://global/skin/icons/arrow-counterclockwise-16.svg",
  };
}

function dateChoice([name, values]) {
  const part = name.replace("date", "").toLowerCase();
  return choice(name, values, `new-tab-date-${part}`);
}

SettingGroupManager.registerGroups({
  newTabGreeting: {
    l10nId: "new-tab-greeting-group",
    headingLevel: 2,
    items: [
      {
        id: addSetting("greetingName", "string"),
        l10nId: "new-tab-greeting-name",
        control: "moz-input-text",
        controlAttrs: { ".maxLength": NAME_LENGTH },
      },
      choice("clockPlace", CLOCK_PLACES, "new-tab-clock-place"),
      choice("clockHours", CLOCK_HOURS, "new-tab-clock-hours"),
      resetButton("newTab-resetGreeting", [
        "greetingName",
        "clockPlace",
        "clockHours",
      ]),
    ],
  },
  newTabDate: {
    l10nId: "new-tab-date-group",
    headingLevel: 2,
    items: [
      { id: "newTab-datePreview", control: "new-tab-date-preview" },
      ...Object.entries(DATE_PARTS).map(dateChoice),
      resetButton("newTab-resetDate", Object.keys(DATE_PARTS)),
    ],
  },
  newTabFavourites: {
    l10nId: "new-tab-favourites-group",
    headingLevel: 2,
    items: [
      {
        id: addSetting("showFavourites", "bool"),
        l10nId: "new-tab-show-favourites",
        control: "moz-toggle",
        items: [choice("design", DESIGNS, "new-tab-design")],
      },
    ],
  },
});
