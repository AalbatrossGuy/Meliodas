import json
from typing import Any

from browser_window import BrowserWindow
from local_sites import LocalSite
from marionette_driver.by import By

STORE = """const { DraftStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasforms/DraftStore.sys.mjs");
"""

NOTE_TEXT = """
const note = gBrowser.getNotificationBox()
  .getNotificationWithValue(`meliodas-forms-${arguments[0]}`);
return note ? (note.messageText?.textContent || String(note.label ?? "")
  || note.textContent) : null;
"""

PRESS_NOTE_BUTTON = """
const [feature, label] = arguments;
const note = gBrowser.getNotificationBox()
  .getNotificationWithValue(`meliodas-forms-${feature}`);
[...note.buttonContainer.children]
  .find(button => (button.label || button.textContent) === label)
  .click();
"""

COPY = """
Cc["@mozilla.org/widget/clipboardhelper;1"]
  .getService(Ci.nsIClipboardHelper).copyString(arguments[0]);
"""


class FormsPage:
    def __init__(self, browser: BrowserWindow, site: LocalSite) -> None:
        self.browser = browser
        self.site = site

    def wait_until_ready(self) -> None:
        self.browser.wait_until(
            "return Services.prefs.getPrefType('meliodas.forms.draftNet') != 0",
            seconds=30,
        )

    def reset(self) -> None:
        self.wait_until_ready()
        self.browser.close_other_tabs()
        self.browser.run(STORE + "return DraftStore.clear();")

    def open(self, body: str, path: str = "/form") -> None:
        served = path.split("?")[0]
        self.site.pages[served] = (
            f"<!doctype html><meta charset=utf-8><body>{body}"
        )
        self.browser.open("about:blank")
        self.visit(path)

    def visit(self, path: str) -> None:
        address = f"http://127.0.0.1:{self.site.port}{path}"
        self.browser.open(address)
        self.browser.wait_until(
            """const { currentURI, webProgress } = gBrowser.selectedBrowser;
            return currentURI.spec === arguments[0]
              && !webProgress.isLoadingDocument;""",
            address,
        )
        self.browser.wait_until(
            lambda: self.browser.run_in_page(
                "return document.readyState === 'complete'"
            )
        )

    def element(self, element_id: str) -> Any:
        self.browser.marionette.set_context("content")
        return self.browser.marionette.find_element(By.ID, element_id)

    def type_into(self, element_id: str, text: str) -> None:
        try:
            self.element(element_id).send_keys(text)
        finally:
            self.browser.marionette.set_context("chrome")

    def click(self, element_id: str) -> None:
        try:
            self.element(element_id).click()
        finally:
            self.browser.marionette.set_context("chrome")

    def paste_into(self, element_id: str, text: str) -> None:
        self.browser.run(COPY, text)
        self.click(element_id)
        self.browser.run("goDoCommand('cmd_paste')")

    def value_of(self, element_id: str) -> str:
        return self.browser.run_in_page(
            """const field = document.getElementById(arguments[0]);
            return field.value ?? field.innerText;""",
            element_id,
        )

    def drafts(self) -> list[str]:
        script = STORE + """return JSON.stringify(
          [...DraftStore.drafts.values()].map(draft => draft.text));"""
        return json.loads(self.browser.run(script))

    def wait_for_draft(self, text: str) -> None:
        self.browser.wait_until(lambda: text in self.drafts())

    def note(self, feature: str) -> str | None:
        return self.browser.run(NOTE_TEXT, feature)

    def wait_for_note(self, feature: str) -> str:
        return self.browser.wait_until(lambda: self.note(feature))

    def press_note_button(self, feature: str, label: str) -> None:
        self.browser.run(PRESS_NOTE_BUTTON, feature, label)
