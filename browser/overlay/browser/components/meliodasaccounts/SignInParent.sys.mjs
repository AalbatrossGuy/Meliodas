import { SignInAttempts } from "moz-src:///browser/components/meliodasaccounts/SignInAttempts.sys.mjs";

export class SignInParent extends JSWindowActorParent {
  receiveMessage({ name, data }) {
    const { documentPrincipal } = this.manager;
    if (name !== "SignIn:Submitted" || documentPrincipal.privateBrowsingId) {
      return;
    }
    const site = Services.eTLD.getSchemelessSite(documentPrincipal.URI);
    SignInAttempts.submitted(this.browsingContext.top, site, data);
  }
}
