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
    return choices.map(({ id, primary }) => ({
      label: siteFixerText(`site-fixer-button-${id}`),
      primary,
      callback: () => {
        onChoice(id);
        return true;
      },
    }));
  }

  async show(message, choices) {
    const { promise, resolve } = Promise.withResolvers();
    const buttons = this.buttons(choices, resolve);
    if (this.notification) {
      this.update(message, buttons);
    } else {
      await this.create(message, buttons);
    }
    return promise;
  }

  async create(message, buttons) {
    this.notification = await this.box.appendNotification(
      NOTIFICATION_VALUE,
      {
        label: message,
        priority: this.box.PRIORITY_INFO_HIGH,
        eventCallback: event => {
          if (CLOSING_EVENTS.includes(event) && !this.closing) {
            this.closing = true;
            this.onClosed();
          }
        },
      },
      buttons,
      true
    );
    this.notification.persistence = -1;
  }

  update(message, buttons) {
    const { buttonContainer } = this.notification;
    const hadFocus = buttonContainer.matches(":focus-within");
    this.notification.label = message;
    buttonContainer.replaceChildren();
    this.notification.setButtons(buttons);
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
