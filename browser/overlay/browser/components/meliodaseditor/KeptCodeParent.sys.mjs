import { PreviewContainers } from "moz-src:///browser/components/meliodaseditor/PreviewContainers.sys.mjs";
import { SiteCode } from "moz-src:///browser/components/meliodaseditor/SiteCode.sys.mjs";

export class KeptCodeParent extends JSWindowActorParent {
  receiveMessage() {
    const { browsingContext, documentPrincipal } = this.manager;
    const isExcluded =
      browsingContext.usePrivateBrowsing ||
      PreviewContainers.isPreview(browsingContext);
    return isExcluded ? {} : SiteCode.codeFor(documentPrincipal.URI);
  }
}
