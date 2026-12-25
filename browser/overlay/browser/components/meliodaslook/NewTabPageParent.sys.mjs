import {
  ADDRESS_KEYBIND_TOPIC,
  addressKeybind,
} from "moz-src:///browser/components/meliodaslook/AddressKeybind.sys.mjs";
import { NewTabFavourites } from "moz-src:///browser/components/meliodaslook/NewTabFavourites.sys.mjs";
import {
  NEW_TAB_BRANCH,
  NewTabSettings,
} from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";
import { SearchPlaces } from "moz-src:///browser/components/meliodaslook/SearchPlaces.sys.mjs";

async function readPage() {
  NewTabFavourites.bringPinnedSites();
  const icons = await NewTabFavourites.readIcons();
  return { ...NewTabSettings.page, icons };
}

export class NewTabPageParent extends JSWindowActorParent {
  actorCreated() {
    this.follow = () => this.refresh().catch(console.error);
    Services.prefs.addObserver(NEW_TAB_BRANCH, this.follow);
    this.followKeybind = changedWindow => this.showKeybind(changedWindow);
    Services.obs.addObserver(this.followKeybind, ADDRESS_KEYBIND_TOPIC);
  }

  didDestroy() {
    this.isGone = true;
    Services.prefs.removeObserver(NEW_TAB_BRANCH, this.follow);
    Services.obs.removeObserver(this.followKeybind, ADDRESS_KEYBIND_TOPIC);
  }

  showKeybind(changedWindow) {
    if (changedWindow === this.browsingContext?.topChromeWindow) {
      this.sendAsyncMessage("NewTab:Keybind", addressKeybind(changedWindow));
    }
  }

  async refresh() {
    const page = await readPage();
    if (!this.isGone) {
      this.sendAsyncMessage("NewTab:Show", page);
    }
  }

  receiveMessage({ name, data }) {
    const browser = this.browsingContext?.top.embedderElement;
    switch (name) {
      case "NewTab:Read":
        return readPage();
      case "NewTab:ReadKeybind":
        return browser ? addressKeybind(browser.documentGlobal) : null;
      case "NewTab:SearchPlace":
        if (browser) {
          SearchPlaces.keep(browser, data);
        }
        break;
      case "NewTab:Add":
        return NewTabFavourites.add(data);
      case "NewTab:Edit":
        return NewTabFavourites.edit(data);
      case "NewTab:Remove":
        return NewTabFavourites.remove(data);
      case "NewTab:Place":
        return NewTabFavourites.place(data);
    }
    return undefined;
  }
}
