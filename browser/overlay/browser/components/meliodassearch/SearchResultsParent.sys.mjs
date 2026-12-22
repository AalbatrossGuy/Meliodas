const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Interactions: "moz-src:///browser/components/places/Interactions.sys.mjs",
  SearchTuning:
    "moz-src:///browser/components/meliodassearch/SearchTuning.sys.mjs",
});

export class SearchResultsParent extends JSWindowActorParent {
  receiveMessage({ name, data }) {
    const { privateBrowsingId } = this.manager.documentPrincipal;
    const isPrivate = privateBrowsingId > 0;
    switch (name) {
      case "Search:Opened":
        return lazy.SearchTuning.opened(
          this.browsingContext.top.embedderElement,
          isPrivate
        );
      case "Search:Returned":
        lazy.Interactions.registerEndOfInteraction(
          this.browsingContext.top.embedderElement
        );
        break;
      case "Search:Clicked":
        if (!isPrivate) {
          lazy.SearchTuning.clicked(data, this.manager.documentURI.spec);
        }
    }
    return undefined;
  }
}
