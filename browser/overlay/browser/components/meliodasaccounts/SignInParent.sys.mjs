import { SignInAttempts } from "moz-src:///browser/components/meliodasaccounts/SignInAttempts.sys.mjs";

const RECORDING_PREF = "meliodas.accounts.enabled";

export class SignInParent extends JSWindowActorParent {
  receiveMessage({ name, data }) {
    const { documentPrincipal } = this.manager;
    const isRecorded =
      name === "SignIn:Submitted" &&
      Services.prefs.getBoolPref(RECORDING_PREF, false) &&
      !documentPrincipal.privateBrowsingId;
    if (!isRecorded) {
      return;
    }
    const site = Services.eTLD.getSchemelessSite(documentPrincipal.URI);
    SignInAttempts.submitted(this.browsingContext.top, site, data);
  }
}
