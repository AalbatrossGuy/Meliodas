import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { OriginalPhotoSites } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasshelf/OriginalPhotoSites.sys.mjs"
);

window.MozXULElement.insertFTLIfNeeded("browser/meliodasPhotoLocation.ftl");

Preferences.addAll([{ id: "meliodas.photoLocation.enabled", type: "bool" }]);

Preferences.addSetting({
  id: "photoLocationEnabled",
  pref: "meliodas.photoLocation.enabled",
});

function siteItem(principal) {
  const { origin, host } = principal;
  return {
    key: origin,
    control: "moz-box-item",
    l10nId: "photo-location-original-site",
    l10nArgs: { site: host },
    options: [
      {
        key: `${origin}-remove`,
        control: "moz-button",
        iconSrc: "chrome://global/skin/icons/delete.svg",
        l10nId: "photo-location-remove-button",
        l10nArgs: { site: host },
        controlAttrs: { slot: "actions", value: origin },
      },
    ],
  };
}

const NO_SITES = {
  key: "none",
  control: "moz-box-item",
  l10nId: "photo-location-no-sites",
};

Preferences.addSetting(
  class extends Preferences.AsyncSetting {
    static id = "photoLocationSites";

    async getControlConfig() {
      const sites = OriginalPhotoSites.list().sort((first, second) =>
        first.host.localeCompare(second.host)
      );
      return { options: sites.length ? sites.map(siteItem) : [NO_SITES] };
    }

    onUserClick({ target }) {
      const origin = target.getAttribute("value");
      const chosen = OriginalPhotoSites.list().find(
        principal => principal.origin === origin
      );
      if (chosen) {
        OriginalPhotoSites.remove(chosen);
      }
    }

    setup() {
      Services.obs.addObserver(this.emitChange, "perm-changed");
      return () =>
        Services.obs.removeObserver(this.emitChange, "perm-changed");
    }
  }
);

SettingGroupManager.registerGroups({
  photoLocation: {
    l10nId: "photo-location-group",
    headingLevel: 2,
    items: [
      {
        id: "photoLocationEnabled",
        l10nId: "photo-location-enabled",
        control: "moz-toggle",
      },
      {
        id: "photoLocationSites",
        control: "moz-box-group",
        controlAttrs: { type: "list" },
      },
    ],
  },
});
