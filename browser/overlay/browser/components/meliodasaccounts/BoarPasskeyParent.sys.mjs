import { SignInAttempts } from "moz-src:///browser/components/meliodasaccounts/SignInAttempts.sys.mjs";

const BOAR_ID = "{446900e4-71c2-419f-a6a7-df9c091e268b}";

export class BoarPasskeyParent extends JSWindowActorParent {
  receiveMessage({ data }) {
    const url = URL.parse(data.address);
    const isBoar = this.manager.documentPrincipal.addonId === BOAR_ID;
    if (isBoar && /^https?:$/.test(url?.protocol)) {
      SignInAttempts.passkeyConfirmed(
        Services.eTLD.getSchemelessSite(url.URI)
      );
    }
  }
}
