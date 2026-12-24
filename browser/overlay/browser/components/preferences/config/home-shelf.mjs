import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { SHELF_CHANGED, ShelfStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasshelf/ShelfStore.sys.mjs"
);

const CONNECT_PAGE =
  "chrome://browser/content/meliodasshelf/connectService.html";
const LOGOS = "chrome://browser/content/meliodaslook/logos";
const SERVICES = [
  { id: "immich", name: "Immich" },
  { id: "stirling", name: "Stirling-PDF", logo: "stirling-pdf" },
];

window.MozXULElement.insertFTLIfNeeded("browser/meliodasShelf.ftl");

Preferences.addAll([{ id: "meliodas.shelf.enabled", type: "bool" }]);

Preferences.addSetting({ id: "shelfEnabled", pref: "meliodas.shelf.enabled" });

function actionButton(l10nId, action, value) {
  return {
    key: `${action}-${value}`,
    control: "moz-button",
    l10nId,
    controlAttrs: { slot: "actions", action, value },
  };
}

function serviceItem({ id, name, logo = id }) {
  const address = ShelfStore.connections[id]?.address;
  return {
    key: id,
    control: "moz-box-item",
    l10nId: address ? "shelf-connected-service" : "shelf-disconnected-service",
    l10nArgs: { name, address: address ?? "" },
    iconSrc: `${LOGOS}/${logo}.svg`,
    options: [
      address
        ? actionButton("shelf-disconnect-button", "disconnect", id)
        : actionButton("shelf-connect-button", "connect", id),
    ],
  };
}

function seafileItems() {
  const { address, libraries = [] } = ShelfStore.connections.seafile ?? {};
  const connected = libraries.map(({ id, name }) => ({
    key: id,
    control: "moz-box-item",
    l10nId: "shelf-library",
    l10nArgs: { name, address },
    iconSrc: `${LOGOS}/seafile.svg`,
    options: [actionButton("shelf-disconnect-button", "remove-library", id)],
  }));
  const addition = {
    key: "seafile",
    control: "moz-box-item",
    l10nId: "shelf-disconnected-service",
    l10nArgs: { name: "Seafile" },
    iconSrc: `${LOGOS}/seafile.svg`,
    options: [actionButton("shelf-connect-button", "connect", "seafile")],
  };
  const another = {
    ...addition,
    l10nId: "shelf-connected-service",
    l10nArgs: { name: "Seafile", address: address ?? "" },
    options: [actionButton("shelf-add-library-button", "connect", "seafile")],
  };
  return [...connected, libraries.length ? another : addition];
}

function paperlessItems() {
  return ShelfStore.paperless
    ? [
        {
          key: "paperless",
          control: "moz-box-item",
          l10nId: "shelf-paperless-connected",
          iconSrc: `${LOGOS}/paperless.svg`,
        },
      ]
    : [];
}

const ACTIONS = {
  connect: id => window.gSubDialog.open(`${CONNECT_PAGE}?service=${id}`),
  disconnect: id => ShelfStore.disconnect(id),
  "remove-library": id => ShelfStore.removeLibrary(id),
};

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "shelfServices";

    async getControlConfig() {
      await ShelfStore.init();
      return {
        options: [
          ...paperlessItems(),
          ...SERVICES.map(serviceItem),
          ...seafileItems(),
        ],
      };
    }

    onUserClick({ target }) {
      ACTIONS[target.getAttribute("action")]?.(target.getAttribute("value"));
    }

    setup() {
      Services.obs.addObserver(this.emitChange, SHELF_CHANGED);
      return () => Services.obs.removeObserver(this.emitChange, SHELF_CHANGED);
    }
  }
);

SettingGroupManager.registerGroups({
  homeShelf: {
    l10nId: "shelf-group",
    headingLevel: 2,
    items: [
      {
        id: "shelfEnabled",
        l10nId: "shelf-enabled",
        control: "moz-toggle",
      },
      {
        id: "shelfServices",
        control: "moz-box-group",
        controlAttrs: { type: "list" },
      },
    ],
  },
});
