import { ResultsPage } from "moz-src:///browser/components/meliodassearch/ResultsPage.sys.mjs";
import { searchText } from "moz-src:///browser/components/meliodassearch/SearchText.sys.mjs";

const PRIMARY_BUTTON = 0;
const MIDDLE_BUTTON = 1;

export class SearchResultsChild extends JSWindowActorChild {
  clickedSites = new Set();
  reportedSkips = new Set();

  handleEvent(event) {
    switch (event.type) {
      case "DOMContentLoaded":
        this.start().catch(console.error);
        break;
      case "pageshow":
        if (event.persisted) {
          this.sendAsyncMessage("Search:Returned");
        }
        break;
      case "click":
      case "auxclick":
        if (
          event.isTrusted &&
          [PRIMARY_BUTTON, MIDDLE_BUTTON].includes(event.button)
        ) {
          this.reportClick(event.target);
        }
        break;
    }
  }

  receiveMessage({ name, data }) {
    if (name === "Search:Levels") {
      this.arrange(data);
    }
  }

  async start() {
    if (!ResultsPage.isResultsPage(this.document)) {
      return;
    }
    this.page = new ResultsPage(this.document, count =>
      searchText("search-show-hidden", { count })
    );
    this.page.collect();
    this.observer = new this.contentWindow.MutationObserver(() =>
      this.resultsAdded()
    );
    this.levels = await this.sendQuery("Search:Opened");
    this.arrange(this.levels);
  }

  arrange(levels) {
    if (!this.page) {
      return;
    }
    this.levels = levels;
    this.observer.disconnect();
    this.page.arrange(levels);
    this.observer.observe(this.page.list, { childList: true });
  }

  resultsAdded() {
    if (this.page.collect()) {
      this.arrange(this.levels);
    }
  }

  reportClick(target) {
    const click = this.page?.clicked(target);
    if (!click) {
      return;
    }
    this.clickedSites.add(click.site);
    const skipped = click.skipped.filter(
      site => !this.clickedSites.has(site) && !this.reportedSkips.has(site)
    );
    skipped.forEach(site => this.reportedSkips.add(site));
    this.sendAsyncMessage("Search:Clicked", { ...click, skipped });
  }
}
