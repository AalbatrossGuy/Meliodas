import json
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any, TypeVar

from marionette_driver.marionette import Marionette

PRESS_KEY = """
const [key, modifiers, isHeld] = arguments;
const processor = Cc["@mozilla.org/text-input-processor;1"]
  .createInstance(Ci.nsITextInputProcessor);
processor.beginInputTransactionForTests(window);
const isMac = Services.appinfo.OS === "Darwin";
const KEYS = { Meta: isMac ? "Meta" : "Control", OS: "Meta" };
const names = modifiers.map(name => KEYS[name] ?? name);
const held = names.map(name =>
  new KeyboardEvent("", { key: name, code: `${name}Left` }));
held.forEach(modifier => processor.keydown(modifier));
const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
const pressed = new KeyboardEvent("", { key, code });
processor.keydown(pressed);
processor.keyup(pressed);
window.releaseHeldKeys = () =>
  held.reverse().forEach(modifier => processor.keyup(modifier));
if (!isHeld) {
  window.releaseHeldKeys();
}
"""

OPEN_PAGES = """
const triggeringPrincipal = Services.scriptSecurityManager.getSystemPrincipal();
const [first, ...others] = arguments[0];
gBrowser.selectedBrowser.fixupAndLoadURIString(first, { triggeringPrincipal });
others.forEach(address => gBrowser.addTab(address, { triggeringPrincipal }));
gBrowser.selectedBrowser.focus();
"""

ARE_PAGES_LOADED = """
return gBrowser.tabs.every(tab =>
  !tab.hasAttribute("busy") && !tab.hasAttribute("pending"));
"""


BAR = """
const [value, label] = arguments;
const bar = gBrowser.getNotificationBox().getNotificationWithValue(value);
if (!bar) {
  return null;
}
const buttons = [
  ...bar.buttonContainer.querySelectorAll("moz-button[label], menuitem"),
];
if (label) {
  buttons.find(button => button.label === label).click();
}
return {
  text: [bar.heading, bar.message].filter(Boolean).join(" "),
  buttons: buttons.map(button => button.label),
};
"""

DIALOG = """
const manager = gBrowser.getTabDialogBox(gBrowser.selectedBrowser)
  .getTabDialogManager();
const view = manager._dialogs[0]?._frame?.contentWindow;
if (view?.document.readyState !== "complete") {{
  return null;
}}
const inside = (view, document, given) => {{ {body} }};
return inside(view, view.document, [...arguments]);
"""

Outcome = TypeVar("Outcome")


class BrowserWindow:
    def __init__(self, marionette: Marionette) -> None:
        self.marionette = marionette

    def run(self, script: str, *arguments: Any) -> Any:
        self.marionette.set_context("chrome")
        return self.marionette.execute_script(script, list(arguments))

    def run_in_page(self, script: str, *arguments: Any) -> Any:
        self.marionette.set_context("content")
        try:
            return self.marionette.execute_script(
                script, list(arguments), sandbox=None
            )
        finally:
            self.marionette.set_context("chrome")

    def wait_until(
        self,
        condition: str | Callable[[], Any],
        *arguments: Any,
        seconds: float = 8,
    ) -> Any:
        deadline = time.monotonic() + seconds
        while True:
            outcome = (
                self.run(condition, *arguments)
                if isinstance(condition, str)
                else condition()
            )
            if outcome:
                return outcome
            if time.monotonic() > deadline:
                raise AssertionError(f"Never became true: {condition}")
            time.sleep(0.05)

    def open(self, *addresses: str) -> None:
        self.run(OPEN_PAGES, list(addresses))
        time.sleep(0.2)
        self.wait_until(ARE_PAGES_LOADED, seconds=20)
        self.wait_for_page_focus()

    def wait_for_page_focus(self) -> None:
        settled_checks = 0
        while settled_checks < 5:
            self.wait_until(
                """const { selectedBrowser } = gBrowser;
                selectedBrowser.focus();
                return document.activeElement === selectedBrowser;"""
            )
            time.sleep(0.04)
            settled_checks += 1

    def press(
        self, key: str, *modifiers: str, is_held: bool = False
    ) -> None:
        self.run(PRESS_KEY, key, list(modifiers), is_held)

    def release_held_keys(self) -> None:
        self.run("window.releaseHeldKeys()")

    def run_async(self, body: str, *arguments: Any) -> Any:
        return self.run(f"return (async () => {{ {body} }})();", *arguments)

    def text(
        self, resource: str, message_id: str, **details: str | int
    ) -> str:
        return self.run(
            """const [resource, id, details] = arguments;
            return new Localization([`browser/${resource}.ftl`], true)
              .formatValueSync(id, details);""",
            resource,
            message_id,
            details,
        )

    def bar(self, value: str) -> dict[str, Any] | None:
        return self.run(BAR, value, None)

    def press_bar(self, value: str, label: str) -> None:
        self.run(BAR, value, label)

    def in_dialog(self, body: str, *arguments: Any) -> Any:
        return self.run(DIALOG.format(body=body), *arguments)

    def type_in_page(self, element_id: str, text: str) -> None:
        self.marionette.set_context("content")
        try:
            field = self.marionette.find_element("id", element_id)
            field.clear()
            field.send_keys(text)
        finally:
            self.marionette.set_context("chrome")

    def click_in_page(self, element_id: str) -> None:
        self.marionette.set_context("content")
        try:
            self.marionette.find_element("id", element_id).click()
        finally:
            self.marionette.set_context("chrome")

    @contextmanager
    def private_window(self) -> Iterator[None]:
        self.marionette.set_context("chrome")
        first = self.marionette.current_chrome_window_handle
        known = set(self.marionette.chrome_window_handles)
        self.run("OpenBrowserWindow({ private: true })")
        handle = self.wait_until(
            lambda: set(self.marionette.chrome_window_handles) - known
        ).pop()
        self.marionette.switch_to_window(handle)
        self.wait_until(
            "return window.gBrowserInit?.delayedStartupFinished", seconds=20
        )
        try:
            yield
        finally:
            self.run("window.close()")
            self.marionette.switch_to_window(first)

    def follow_selected_tab(self) -> None:
        handle = self.run(
            """const { NavigableManager } = ChromeUtils.importESModule(
              "chrome://remote/content/shared/NavigableManager.sys.mjs");
            return NavigableManager.getIdForBrowser(gBrowser.selectedBrowser);
            """
        )
        self.marionette.switch_to_window(handle, focus=False)
        self.marionette.set_context("chrome")

    def profile_folder(self) -> Path:
        return Path(self.run("return PathUtils.profileDir"))

    def restart(
        self, while_closed: Callable[[Path], Outcome] | None = None
    ) -> Outcome | None:
        profile = self.profile_folder()
        self.marionette.quit(in_app=True, clean=False)
        outcome = while_closed(profile) if while_closed else None
        self.marionette.start_session()
        self.marionette.timeout.script = 30
        self.marionette.set_context("chrome")
        self.wait_until(
            "return window.gBrowserInit?.delayedStartupFinished", seconds=20
        )
        self.follow_selected_tab()
        return outcome

    def leave_and_return(self) -> None:
        self.run(
            """window.otherWindow = window.openDialog(
              "about:blank", "_blank", "chrome,width=300,height=200");"""
        )
        self.wait_until("return Services.focus.activeWindow === otherWindow")
        self.run("window.focus()")
        self.wait_until("return Services.focus.activeWindow === window")
        self.run("otherWindow.close()")

    def click(self, element_id: str) -> None:
        self.run("document.getElementById(arguments[0]).click()", element_id)

    def mouse_press(self, selector: str) -> None:
        self.run(MOUSE_PRESS, selector)

    def text_of(self, element_id: str) -> str:
        return self.run(
            "return document.getElementById(arguments[0]).textContent",
            element_id,
        )

    def is_shown(self, selector: str) -> bool:
        return self.run(
            """const element = document.querySelector(arguments[0]);
            return Boolean(element?.checkVisibility()
              && element.getBoundingClientRect().width);""",
            selector,
        )

    def set_preferences(self, **preferences: bool | int | str) -> None:
        named = {
            name.replace("__", "."): value
            for name, value in preferences.items()
        }
        self.set_preference_map(named)

    def set_preference_map(
        self, preferences: dict[str, bool | int | str]
    ) -> None:
        self.run(
            """for (const [name, value] of Object.entries(arguments[0])) {
              const kind = { boolean: "Bool", number: "Int", string: "String" };
              Services.prefs[`set${kind[typeof value]}Pref`](name, value);
            }""",
            preferences,
        )

    def close_other_tabs(self) -> None:
        self.run(
            """gBrowser.unpinTab(gBrowser.selectedTab);
            for (const tab of [...gBrowser.tabs]) {
              if (tab !== gBrowser.selectedTab) {
                gBrowser.removeTab(tab, { animate: false });
              }
            }"""
        )

    def own_errors(self) -> list[str]:
        return json.loads(self.run(OWN_ERRORS))


MOUSE_PRESS = """
const box = document.querySelector(arguments[0]).getBoundingClientRect();
const across = box.x + box.width / 2;
const down = box.y + box.height / 2;
for (const type of ["mousemove", "mousedown", "mouseup"]) {
  const clickCount = type === "mousemove" ? 0 : 1;
  window.synthesizeMouseEvent(type, across, down, { clickCount }, {});
}
"""

OWN_ERRORS = """
const isOurs = text => /meliodas/i.test(text) && !/UpdateChecker/.test(text);
const logged = Services.console.getMessageArray()
  .filter(message => message instanceof Ci.nsIScriptError
    && !(message.flags & Ci.nsIScriptError.warningFlag))
  .map(message => String(message));
const consoleLog = Cc["@mozilla.org/consoleAPI-storage;1"]
  .getService(Ci.nsIConsoleAPIStorage).getEvents()
  .filter(event => event.level === "error")
  .map(event => `${event.filename}: ${event.arguments.map(String)}`);
return JSON.stringify([...logged, ...consoleLog].filter(isOurs));
"""
