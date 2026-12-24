import { NewTabFavourites } from "moz-src:///browser/components/meliodaslook/NewTabFavourites.sys.mjs";
import { NewTabPicture } from "moz-src:///browser/components/meliodaslook/NewTabPicture.sys.mjs";
import {
  NEW_TAB_BRANCH,
  NewTabSettings,
} from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";

async function readPage() {
  NewTabFavourites.bringPinnedSites();
  const [picture, icons] = await Promise.all([
    NewTabPicture.read(),
    NewTabFavourites.readIcons(),
  ]);
  return { ...NewTabSettings.page, picture, icons };
}

export class NewTabPageParent extends JSWindowActorParent {
  actorCreated() {
    this.follow = () => this.refresh().catch(console.error);
    Services.prefs.addObserver(NEW_TAB_BRANCH, this.follow);
  }

  didDestroy() {
    this.isGone = true;
    Services.prefs.removeObserver(NEW_TAB_BRANCH, this.follow);
  }

  async refresh() {
    const page = await readPage();
    if (!this.isGone) {
      this.sendAsyncMessage("NewTab:Show", page);
    }
  }

  receiveMessage({ name, data }) {
    switch (name) {
      case "NewTab:Read":
        return readPage();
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
