const PASSKEY_ROUTE = /^#\/fido2\?(.*)$/;

export class BoarPasskeyChild extends JSWindowActorChild {
  handleEvent() {
    const route = PASSKEY_ROUTE.exec(this.contentWindow.location.hash);
    const address = new URLSearchParams(route?.[1]).get("senderUrl");
    if (address) {
      this.sendAsyncMessage("BoarPasskey:Closed", { address });
    }
  }
}
