import { NewTabPage } from "moz-src:///browser/components/meliodaslook/NewTabPage.sys.mjs";
import { NewTabSettings } from "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs";

export class NewTabPageChild extends JSWindowActorChild {
  page = null;

  handleEvent() {
    this.page = new NewTabPage(this.document, (name, details) =>
      this.sendQuery(`NewTab:${name}`, details)
    );
    this.page.show(NewTabSettings.page);
    this.sendQuery("NewTab:Read")
      .then(page => this.page.show(page))
      .catch(console.error);
  }

  receiveMessage({ data }) {
    this.page?.show(data);
  }
}
