import { TypedValues } from "moz-src:///browser/components/meliodasleakguard/TypedValues.sys.mjs";

const KINDS = ["email", "phone", "password", "card"];
const MAX_VALUE_LENGTH = 320;

export class LeakGuardParent extends JSWindowActorParent {
  get page() {
    const { cookieJarSettings, documentPrincipal } = this.manager;
    return {
      partitionKey: cookieJarSettings?.partitionKey ?? "",
      privateId: documentPrincipal.privateBrowsingId,
    };
  }

  get frameSite() {
    const { URI } = this.manager.documentPrincipal;
    return URI?.asciiHost ? Services.eTLD.getSchemelessSite(URI) : "";
  }

  fieldKey(fieldId, isTyped = true) {
    const key = `${this.manager.innerWindowId}:${fieldId}`;
    return isTyped ? key : `${key}:set`;
  }

  receiveMessage({ name, data }) {
    switch (name) {
      case "LeakGuard:Typed":
        this.typed(data);
        break;
      case "LeakGuard:Submitted":
        TypedValues.markSubmitted(
          this.page,
          data.fieldIds.flatMap(fieldId => [
            this.fieldKey(fieldId, true),
            this.fieldKey(fieldId, false),
          ])
        );
        break;
    }
  }

  typed({ fieldId, kind, value, isTyped }) {
    const fieldKey = this.fieldKey(fieldId, isTyped === true);
    const isKept =
      KINDS.includes(kind) &&
      typeof value === "string" &&
      value.length <= MAX_VALUE_LENGTH;
    if (!isKept) {
      TypedValues.remove(this.page, fieldKey);
      return;
    }
    TypedValues.set(this.page, fieldKey, {
      kind,
      value,
      frameSite: this.frameSite,
      isTyped: isTyped === true,
    });
  }
}
