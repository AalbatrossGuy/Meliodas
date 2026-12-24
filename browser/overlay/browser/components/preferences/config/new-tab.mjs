import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { NewTabPicture } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/NewTabPicture.sys.mjs"
);
const { DESIGNS, LOGO_SIZES, NEW_TAB_BRANCH, SUBTITLE_LENGTH, TITLE_LENGTH } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs"
  );
const DRAGON = "chrome://browser/content/meliodaslook/logos/dragon.webp";
const PICTURE_SIDE = 1024;
const SAVED_SIDE = 480;

window.MozXULElement.insertFTLIfNeeded("browser/meliodasNewTab.ftl");

function addSetting(name, type) {
  const id = `newTab-${name}`;
  const pref = NEW_TAB_BRANCH + name;
  Preferences.addAll([{ id: pref, type }]);
  Preferences.addSetting({ id, pref });
  return id;
}

async function smallerPng(bitmap) {
  const canvas = new OffscreenCanvas(SAVED_SIDE, SAVED_SIDE);
  const pen = canvas.getContext("2d");
  pen.imageSmoothingQuality = "high";
  pen.drawImage(bitmap, 0, 0, SAVED_SIDE, SAVED_SIDE);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return new Uint8Array(await blob.arrayBuffer());
}

class NewTabPictureChooser extends HTMLElement {
  #preview = document.createElement("img");
  #problem = document.createElement("p");
  #input = document.createElement("input");
  #reset = this.#button("new-tab-use-dragon", () => NewTabPicture.remove());

  connectedCallback() {
    if (this.contains(this.#preview)) {
      return;
    }
    this.#preview.alt = "";
    this.#input.type = "file";
    this.#input.accept = "image/png,image/jpeg,image/webp";
    this.#input.hidden = true;
    this.#input.addEventListener("change", event => {
      event.stopPropagation();
      this.#use(this.#input.files[0]).catch(console.error);
    });
    this.#problem.className = "new-tab-picture-problem";
    this.#problem.setAttribute("role", "alert");
    const note = document.createElement("p");
    document.l10n.setAttributes(note, "new-tab-picture-rule", {
      side: PICTURE_SIDE,
    });
    const choose = this.#button("new-tab-choose-picture", () =>
      this.#input.click()
    );
    const buttons = document.createElement("div");
    buttons.append(choose, this.#reset);
    const texts = document.createElement("div");
    texts.append(buttons, note, this.#problem);
    this.append(this.#preview, texts, this.#input);
    this.#show().catch(console.error);
  }

  set value(_version) {
    this.#show().catch(console.error);
  }

  get value() {
    return null;
  }

  #button(l10nId, onClick) {
    const button = document.createElement("moz-button");
    document.l10n.setAttributes(button, l10nId);
    button.addEventListener("click", () => {
      this.#problem.textContent = "";
      onClick();
    });
    return button;
  }

  async #show() {
    const picture = await NewTabPicture.read();
    this.#preview.src = picture || DRAGON;
    this.#reset.hidden = !picture;
  }

  async #use(file) {
    this.#input.value = "";
    if (!file) {
      return;
    }
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) {
      document.l10n.setAttributes(this.#problem, "new-tab-not-a-picture");
      return;
    }
    const { width, height } = bitmap;
    if (width !== PICTURE_SIDE || height !== PICTURE_SIDE) {
      document.l10n.setAttributes(this.#problem, "new-tab-wrong-size", {
        width,
        height,
        side: PICTURE_SIDE,
      });
      return;
    }
    await NewTabPicture.save(await smallerPng(bitmap));
  }
}
customElements.define("new-tab-picture", NewTabPictureChooser);

function choice(name, values, l10nPrefix) {
  return {
    id: addSetting(name, "string"),
    l10nId: l10nPrefix,
    control: "moz-select",
    options: values.map(value => ({ value, l10nId: `${l10nPrefix}-${value}` })),
  };
}

function textWithSwitch(switchName, textName, maxLength) {
  const l10nName = textName.toLowerCase();
  return {
    id: addSetting(switchName, "bool"),
    l10nId: `new-tab-show-${l10nName}`,
    control: "moz-toggle",
    items: [
      {
        id: addSetting(textName, "string"),
        l10nId: `new-tab-${l10nName}`,
        control: "moz-input-text",
        controlAttrs: { ".maxLength": maxLength },
      },
    ],
  };
}

SettingGroupManager.registerGroups({
  newTabLogo: {
    l10nId: "new-tab-header-group",
    headingLevel: 2,
    items: [
      {
        id: addSetting("showLogo", "bool"),
        l10nId: "new-tab-show-logo",
        control: "moz-toggle",
        items: [
          {
            id: addSetting("pictureVersion", "int"),
            control: "new-tab-picture",
          },
          choice("logoSize", LOGO_SIZES, "new-tab-size"),
          textWithSwitch("showTitle", "title", TITLE_LENGTH),
          textWithSwitch("showSubtitle", "subtitle", SUBTITLE_LENGTH),
        ],
      },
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
