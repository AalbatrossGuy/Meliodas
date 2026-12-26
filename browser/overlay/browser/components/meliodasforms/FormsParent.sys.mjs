import {
  DraftStore,
  draftKey,
} from "moz-src:///browser/components/meliodasforms/DraftStore.sys.mjs";
import {
  formsText,
  pageOf,
  showNote,
  wasShown,
} from "moz-src:///browser/components/meliodasforms/FormsNotes.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  FormsMenu: "moz-src:///browser/components/meliodasforms/FormsMenu.sys.mjs",
});

const FIELD_TAGS = ["input", "textarea", "editable"];
const SHORTEST_DRAFT = 41;
const LONGEST_TEXT = 100000;
const LONGEST_NAME = 200;
const PASTE_OFFER_MS = 60 * 1000;
const LONGEST_SHOWN_NAME = 40;
const LARGEST_LENGTH = 10000000;
const UNWANTED_IN_NAME = /[^\p{L}\p{M}\p{N} .,:;'()?!&/_-]/gu;

function isCount(value, largest = LARGEST_LENGTH) {
  return Number.isInteger(value) && value >= 0 && value <= largest;
}

function isShortText(value) {
  return typeof value === "string" && value.length <= LONGEST_NAME;
}

function isField(field) {
  return (
    FIELD_TAGS.includes(field?.tag) &&
    isShortText(field.name) &&
    isShortText(field.id) &&
    isCount(field.position)
  );
}

function shownName(name) {
  const plain = name
    .replace(/\s+/g, " ")
    .replace(UNWANTED_IN_NAME, "")
    .trim();
  return [...plain].slice(0, LONGEST_SHOWN_NAME).join("").trim();
}

function whenTyped(savedAt) {
  const typed = new Date(savedAt);
  const daysAgo = Math.round(
    (new Date().setHours(0, 0, 0, 0) - new Date(savedAt).setHours(0, 0, 0, 0)) /
      86400000
  );
  const day = typed.toLocaleDateString("en-US", { weekday: "long" });
  const when = ["today", "yesterday"][daysAgo] ?? "day";
  return { when, day };
}

function clipboardText(windowGlobal) {
  const transferable = Cc[
    "@mozilla.org/widget/transferable;1"
  ].createInstance(Ci.nsITransferable);
  transferable.init(null);
  transferable.addDataFlavor("text/plain");
  Services.clipboard.getData(
    transferable,
    Services.clipboard.kGlobalClipboard,
    windowGlobal
  );
  const flavorData = {};
  transferable.getTransferData("text/plain", flavorData);
  return flavorData.value.QueryInterface(Ci.nsISupportsString).data;
}

function isOn(feature) {
  return Services.prefs.getBoolPref(`meliodas.forms.${feature}`, false);
}

export class MeliodasFormsParent extends JSWindowActorParent {
  receiveMessage({ name, data }) {
    switch (name) {
      case "MeliodasForms:Written":
        break;
      case "MeliodasForms:CutOff":
        this.explainCutOff(data);
        break;
      case "MeliodasForms:Hidden":
        this.explainHiddenField(data);
        break;
      case "MeliodasForms:Blocked":
        this.offerPaste(data);
        break;
      default:
        this.receiveDraftMessage(name, data).catch(console.error);
    }
  }

  placeOf(field) {
    const principal = this.manager.documentPrincipal;
    const isWebPage =
      principal.isContentPrincipal &&
      (principal.schemeIs("http") || principal.schemeIs("https"));
    const isPrivate =
      principal.privateBrowsingId > 0 || this.browsingContext.usePrivateBrowsing;
    if (!isWebPage || isPrivate || !isOn("draftNet") || !isField(field)) {
      return null;
    }
    const { tag, name, id, position } = field;
    return {
      origin: principal.originNoSuffix,
      originSuffix: principal.originSuffix,
      path: this.manager.documentURI.filePath,
      field: { tag, name, id, position },
    };
  }

  async receiveDraftMessage(name, { fieldId, field, text }) {
    const place = isCount(fieldId) ? this.placeOf(field) : null;
    if (name === "MeliodasForms:Context") {
      this.setMenuTarget(place, fieldId);
      return;
    }
    if (!place) {
      return;
    }
    switch (name) {
      case "MeliodasForms:Draft":
        await this.keepDraft(place, text);
        break;
      case "MeliodasForms:Erased":
        await DraftStore.remove(draftKey(place));
        break;
      case "MeliodasForms:Sent":
        await DraftStore.markSent(draftKey(place));
        break;
      case "MeliodasForms:Empty":
        await this.offerDraft(draftKey(place), fieldId);
        break;
    }
  }

  async keepDraft(place, text) {
    const isValid =
      typeof text === "string" &&
      text.length >= SHORTEST_DRAFT &&
      text.length <= LONGEST_TEXT;
    if (isValid) {
      await DraftStore.set(place, text);
    }
  }

  setMenuTarget(place, fieldId) {
    const browser = this.browsingContext.top.embedderElement;
    if (!browser) {
      return;
    }
    if (!place) {
      lazy.FormsMenu.setTarget(browser, null);
      return;
    }
    const key = draftKey(place);
    lazy.FormsMenu.setTarget(browser, {
      key,
      putBack: () => this.putBack(key, fieldId),
    });
    DraftStore.load();
  }

  putBack(key, fieldId) {
    const draft = DraftStore.peek(key);
    if (!draft) {
      return;
    }
    this.browsingContext.top.embedderElement?.focus();
    this.sendAsyncMessage("MeliodasForms:PutBack", {
      fieldId,
      text: draft.text,
    });
  }

  async offerDraft(key, fieldId) {
    const page = pageOf(this.browsingContext);
    if (wasShown(page, "draft")) {
      return;
    }
    const draft = await DraftStore.get(key);
    if (!draft || page !== pageOf(this.browsingContext)) {
      return;
    }
    await showNote(this.browsingContext, "draft", {
      textId: "forms-draft-question",
      details: { count: draft.text.length, ...whenTyped(draft.savedAt) },
      buttons: [
        {
          label: formsText("forms-put-back"),
          primary: true,
          callback: () => this.putBack(key, fieldId),
        },
        {
          label: formsText("forms-forget"),
          callback: () => {
            DraftStore.remove(key).catch(console.error);
          },
        },
      ],
    });
  }

  explainCutOff({ kept, total, isPassword }) {
    if (!isOn("cutOffWarning") || !isCount(kept) || !isCount(total)) {
      return;
    }
    if (kept >= total) {
      return;
    }
    const id = isPassword === true ? "forms-cut-password" : "forms-cut";
    showNote(this.browsingContext, "cut-off", {
      textId: id,
      details: { kept, total },
      isWarning: true,
      persistence: isPassword === true ? 1 : 0,
    }).catch(console.error);
  }

  explainHiddenField({ fieldId, name, isCaptcha }) {
    const isValid = isCount(fieldId) && isShortText(name);
    if (!isOn("whyWontSend") || !isValid) {
      return;
    }
    const plainName = shownName(name);
    const unnamed = plainName ? "forms-hidden-field" : "forms-hidden-unnamed";
    const id = isCaptcha === true ? "forms-robot-check" : unnamed;
    showNote(this.browsingContext, "hidden-field", {
      textId: id,
      details: { name: plainName },
      isWarning: true,
      buttons: [
        {
          label: formsText("forms-show-where"),
          callback: () => {
            this.sendAsyncMessage("MeliodasForms:ShowWhere", { fieldId });
          },
        },
      ],
    }).catch(console.error);
  }

  offerPaste({ fieldId }) {
    if (!isOn("pasteAnyway") || !isCount(fieldId)) {
      return;
    }
    showNote(this.browsingContext, "paste", {
      textId: "forms-paste-blocked",
      lifetimeMs: PASTE_OFFER_MS,
      buttons: [
        {
          label: formsText("forms-paste-anyway"),
          primary: true,
          callback: () => this.pasteAnyway(fieldId),
        },
      ],
    }).catch(console.error);
  }

  pasteAnyway(fieldId) {
    let text;
    try {
      text = clipboardText(this.manager).slice(0, LONGEST_TEXT);
    } catch (error) {
      console.error("Reading the clipboard for Meliodas forms failed", error);
      return;
    }
    this.browsingContext.top.embedderElement?.focus();
    this.sendAsyncMessage("MeliodasForms:Paste", { fieldId, text });
  }
}
