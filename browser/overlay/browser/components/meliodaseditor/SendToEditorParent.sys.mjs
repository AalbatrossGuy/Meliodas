export class SendToEditorParent extends JSWindowActorParent {
  static latestOffer = { hasBlock: false, isRawFile: false, actor: null };

  receiveMessage({ data }) {
    SendToEditorParent.latestOffer = { ...data, actor: this };
  }
}
