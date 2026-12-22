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

  fieldKey(fieldId) {
    return `${this.manager.innerWindowId}:${fieldId}`;
  }

  receiveMessage({ name, data }) {
    switch (name) {
      case "LeakGuard:Typed":
        this.typed(data);
        break;
      case "LeakGuard:Submitted":
        TypedValues.markSubmitted(
          this.page,
          data.fieldIds.map(fieldId => this.fieldKey(fieldId))
        );
        break;
    }
  }

  typed({ fieldId, kind, value }) {
    const fieldKey = this.fieldKey(fieldId);
    if (!KINDS.includes(kind) || value.length > MAX_VALUE_LENGTH) {
      TypedValues.remove(this.page, fieldKey);
      return;
    }
    TypedValues.set(this.page, fieldKey, {
      kind,
      value,
      frameSite: this.frameSite,
    });
  }
}
