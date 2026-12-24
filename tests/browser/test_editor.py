from collections.abc import Iterator
from pathlib import Path

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

DRAFT_MARKER = "plumcustardwednesday"
PRIVATE_MARKER = "secretgardenparty"
CODE = "#code .cm-content"
CHOOSE_PATH = """
const { EditorPickers } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/EditorPickers.sys.mjs");
const [path] = arguments;
EditorPickers.files = async () => [path];
"""
SHOW_EDITOR = """
const { MeliodasEditor } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaseditor/MeliodasEditor.sys.mjs");
MeliodasEditor.show(window);
"""

TOOLBAR_IN_SPLIT_VIEW = """
const widths = [...document.querySelectorAll(".island button")]
  .filter(button => button.checkVisibility())
  .map(button => Math.round(button.getBoundingClientRect().width));
const { right } = document.querySelector(".island").getBoundingClientRect();
return {
  buttonWidths: [...new Set(widths)],
  saveTooltip: document.getElementById("save").title,
  hasFolders: document.getElementById("folders").checkVisibility(),
  margin: Math.round(innerWidth - right),
};
"""
SPLIT_TABS = """
const ends = [...document.querySelectorAll(
  "tab-split-view-wrapper .tabbrowser-tab"
)].map(tab => tab.getBoundingClientRect().right);
const { left } = document.getElementById("tabs-newtab-button")
  .getBoundingClientRect();
return [Math.max(...ends), left];
"""


@pytest.fixture(autouse=True)
def one_tab(browser: BrowserWindow) -> None:
    browser.set_preference_map({
        "network.dns.localDomains": "outsider.test",
        "dom.security.https_first_schemeless": False,
    })
    browser.run("gBrowser.selectedTab = gBrowser.addTrustedTab('about:blank')")
    browser.close_other_tabs()


@pytest.fixture
def outsider() -> Iterator[LocalSite]:
    local_site = LocalSite()
    yield local_site
    local_site.close()


def open_editor(browser: BrowserWindow) -> None:
    browser.run(SHOW_EDITOR)
    browser.wait_until(
        "return gBrowser.currentURI.spec === 'about:meliodas-editor'"
    )
    browser.follow_selected_tab()
    browser.wait_until(lambda: browser.run_in_page(
        "return Boolean(document.querySelector(arguments[0]))", CODE
    ))


def text_shown(browser: BrowserWindow) -> str:
    return browser.run_in_page(
        "return document.querySelector(arguments[0]).textContent", CODE
    )


def press(browser: BrowserWindow, element_id: str) -> None:
    browser.run_in_page(
        "document.getElementById(arguments[0]).click()", element_id
    )


def also_treat_as_public(browser: BrowserWindow, port: int) -> None:
    browser.run(
        """const name = "network.lna.address_space.public.override";
        const previews = Services.prefs.getDefaultBranch("")
          .getStringPref(name);
        Services.prefs.setStringPref(name, `${previews},${arguments[0]}`);""",
        f"127.0.0.1:{port}",
    )


def preview_output(browser: BrowserWindow) -> str:
    return browser.run_in_page(
        "return document.getElementById('output').textContent"
    )


def type_code(browser: BrowserWindow, text: str) -> None:
    browser.marionette.set_context("content")
    try:
        browser.marionette.find_element("css selector", CODE).send_keys(text)
    finally:
        browser.marionette.set_context("chrome")


def open_file(browser: BrowserWindow, path: Path) -> None:
    browser.run(CHOOSE_PATH, str(path))
    press(browser, "menu-open-files")
    browser.wait_until(lambda: path.name in browser.run_in_page(
        "return document.getElementById('file-tabs').textContent"
    ))


def start_over(browser: BrowserWindow) -> None:
    press(browser, "new-file")
    browser.wait_until(lambda: text_shown(browser) == "")


def test_open_edit_and_save_a_file(
    browser: BrowserWindow, tmp_path: Path
) -> None:
    notes = tmp_path / "shopping.txt"
    notes.write_text("bread\n")
    open_editor(browser)
    open_file(browser, notes)

    type_code(browser, "milk ")
    assert notes.read_text() == "bread\n"
    press(browser, "save")

    browser.wait_until(lambda: "milk" in notes.read_text())


def test_private_window_keeps_nothing(browser: BrowserWindow) -> None:
    with browser.private_window():
        open_editor(browser)
        type_code(browser, PRIVATE_MARKER)
        assert PRIVATE_MARKER in text_shown(browser)

    open_editor(browser)
    browser.wait_until(lambda: browser.run_in_page(
        "return document.getElementById('file-tabs').childElementCount > 0"
    ))

    assert PRIVATE_MARKER not in text_shown(browser)


def test_draft_survives_restart_and_is_encrypted(
    browser: BrowserWindow,
) -> None:
    open_editor(browser)
    start_over(browser)
    type_code(browser, DRAFT_MARKER)
    drafts = browser.profile_folder() / "meliodas-editor"
    browser.wait_until(lambda: any(drafts.glob("*.draft")))

    readable = browser.restart(lambda profile: [
        path.name for path in profile.rglob("*")
        if path.is_file() and DRAFT_MARKER.encode() in path.read_bytes()
    ])
    open_editor(browser)

    assert readable == []
    browser.wait_until(lambda: DRAFT_MARKER in text_shown(browser))


def test_preview_reaches_the_internet_only_when_allowed(
    browser: BrowserWindow,
    outsider: LocalSite,
    site: LocalSite,
    tmp_path: Path,
) -> None:
    page = tmp_path / "page.html"
    page.write_text(
        f"<img src='http://outsider.test:{outsider.port}/beacon'>"
        f"<img src='http://127.0.0.1:{site.port}/this-computer'>"
        "<script>console.log('ran it')</script>"
    )
    open_editor(browser)
    open_file(browser, page)
    press(browser, "show-preview")
    browser.wait_until(lambda: "beacon" in preview_output(browser))
    browser.wait_until(lambda: "ran it" in preview_output(browser))
    assert outsider.requests == []
    assert site.requests == []

    press(browser, "internet")
    browser.wait_until(lambda: "ran it" in preview_output(browser))
    browser.wait_until(lambda: "this-computer" in preview_output(browser))
    assert site.requests == []

    also_treat_as_public(browser, outsider.port)
    type_code(browser, " ")

    browser.wait_until(lambda: "/beacon" in outsider.paths())
    assert site.requests == []
    browser.run(
        "Services.prefs.clearUserPref("
        "'network.lna.address_space.public.override')"
    )


def test_split_view_keeps_the_toolbar_tidy(
    browser: BrowserWindow, outsider: LocalSite
) -> None:
    outsider.pages["/"] = "<title>Orders</title>"
    earlier_width = browser.run("return window.outerWidth")
    browser.run("window.resizeTo(1400, window.outerHeight)")
    browser.open(f"http://127.0.0.1:{outsider.port}/")
    open_editor(browser)
    browser.wait_until(lambda: browser.run_in_page(
        "return document.documentElement.hasAttribute('data-split')"
    ))

    shown = browser.run_in_page(TOOLBAR_IN_SPLIT_VIEW)
    tabs_end, button_start = browser.run(SPLIT_TABS)
    browser.close_other_tabs()
    browser.run(
        "window.resizeTo(arguments[0], window.outerHeight)", earlier_width
    )

    assert shown["buttonWidths"] == [30]
    assert shown["saveTooltip"] == browser.run_in_page(
        "return document.querySelector('#save span').textContent"
    )
    assert shown["hasFolders"] is False
    assert shown["margin"] == 8
    assert tabs_end <= button_start
