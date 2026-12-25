import {
  setNoticeButtons,
  setNoticeText,
  showNotice,
} from "moz-src:///browser/components/meliodaslook/Notices.sys.mjs";
import { siteFixerText } from "moz-src:///browser/components/meliodasfixer/SiteFixerText.sys.mjs";

const NOTIFICATION_VALUE = "meliodas-site-fixer";
const CLOSING_EVENTS = ["dismissed", "disconnected", "removed"];

export class SiteFixerBar {
  constructor(browser, onClosed) {
    this.box = browser.documentGlobal.gBrowser.getNotificationBox(browser);
    this.onClosed = onClosed;
    this.notification = null;
    this.closing = false;
  }

  buttons(choices, onChoice) {
    return choices.map(({ id, textId = id, primary, isRare }) => ({
      label: siteFixerText(`site-fixer-button-${textId}`),
      primary,
      isRare,
      callback: () => {
        onChoice(id);
        return true;
      },
    }));
  }

  async show(text, choices) {
    const { promise, resolve } = Promise.withResolvers();
    const buttons = this.buttons(choices, resolve);
    if (this.notification) {
      this.update(text, buttons);
    } else {
      await this.create(text, buttons);
    }
    return promise;
  }

  async create(text, buttons) {
    this.notification = await showNotice(this.box, {
      id: NOTIFICATION_VALUE,
      text,
      priority: this.box.PRIORITY_INFO_HIGH,
      buttons,
      isInstant: true,
      eventCallback: event => {
        if (CLOSING_EVENTS.includes(event) && !this.closing) {
          this.closing = true;
          this.onClosed();
        }
      },
    });
    this.notification.persistence = -1;
  }

  update(text, buttons) {
    const { buttonContainer } = this.notification;
    const hadFocus = buttonContainer.matches(":focus-within");
    setNoticeText(this.notification, text);
    setNoticeButtons(this.notification, buttons);
    if (hadFocus) {
      buttonContainer.firstElementChild?.focus();
    }
  }

  close() {
    if (this.notification && !this.closing) {
      this.closing = true;
      this.box.removeNotification(this.notification);
    }
  }
}
