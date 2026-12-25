const OWN_FIELD = ".urlbar-input-box";

export class AddressDrop {
  #address;

  constructor({ document, gURLBar }) {
    this.#address = gURLBar;
    const island = document.getElementById("urlbar-container");
    island.addEventListener("dragover", this);
    island.addEventListener("drop", this);
  }

  handleEvent(event) {
    const { dataTransfer, target, type } = event;
    if (
      target.closest?.(OWN_FIELD) ||
      !Services.droppedLinkHandler.canDropLink(event, true)
    ) {
      return;
    }
    event.preventDefault();
    if (type === "drop") {
      this.#address.handleEvent(event);
    } else if (dataTransfer.dropEffect === "move") {
      dataTransfer.dropEffect = "copy";
    }
  }
}
