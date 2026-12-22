import { PreviewContainers } from "moz-src:///browser/components/meliodaseditor/PreviewContainers.sys.mjs";

export class EditorPreviewParent extends JSWindowActorParent {
  receiveMessage({ data }) {
    if (!PreviewContainers.isPreview(this.browsingContext)) {
      return;
    }
    const frame = this.browsingContext.top.embedderElement;
    const { CustomEvent } = frame.documentGlobal;
    frame.dispatchEvent(new CustomEvent("PreviewOutput", { detail: data }));
  }
}
