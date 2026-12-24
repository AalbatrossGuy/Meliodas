import json
from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow

LAYOUT = "meliodas.tabs.layout"
EDGES = """
const toolbar = document.getElementById("nav-bar");
const end = parseFloat(getComputedStyle(toolbar, "::after").right);
const page = document.getElementById("tabbrowser-tabbox")
  .getBoundingClientRect();
return [end, innerWidth - page.right];
"""
MENU_LABELS = """
return [...document.querySelectorAll("#appMenu-mainView .subviewbutton")]
  .filter(row => !row.hidden).map(row => row.getAttribute("label"));
"""
ARE_PROFILES_ON = """
const { SelectableProfileService } = ChromeUtils.importESModule(
  "resource:///modules/profiles/SelectableProfileService.sys.mjs");
return SelectableProfileService.isEnabled;
"""
ABOUT_TEXT = """
const about = document.querySelector(".about");
return about?.checkVisibility() ? about.textContent.trim() : "";
"""
SWITCH_FRAMES = """
const done = arguments[arguments.length - 1];
const toggle = [...document.querySelectorAll("moz-toggle")]
  .find(shown => !shown.disabled && shown.checkVisibility());
const button = toggle.shadowRoot.querySelector("button");
const colours = [];
const places = [];
const wasPressed = toggle.pressed;
const end = performance.now() + 600;
const look = () => {
  colours.push(getComputedStyle(button).backgroundColor);
  places.push(getComputedStyle(button, "::before").translate);
  if (performance.now() < end) {
    requestAnimationFrame(look);
    return;
  }
  const hasChanged = toggle.pressed !== wasPressed;
  button.click();
  done(JSON.stringify([new Set(colours).size, new Set(places).size,
    hasChanged]));
};
button.click();
look();
"""
SPELLING = """
const [language] = arguments;
const field = document.createElementNS(
  "http://www.w3.org/1999/xhtml", "textarea");
field.lang = language;
document.documentElement.append(field);
field.value = "colour";
const checker = field.editor.getInlineSpellChecker(true);
checker.enableRealTimeSpell = true;
const end = performance.now() + 5000;
let chosen = [];
while (!chosen.length && performance.now() < end) {
  await new Promise(resolve => setTimeout(resolve, 50));
  chosen = checker.spellChecker?.getCurrentDictionaries() ?? [];
}
const accepted = ["colour", "color"].map(
  word => !checker.spellChecker.CheckCurrentWord(word));
field.remove();
return [chosen, accepted];
"""
DICTIONARY_CHOICE = """
const choice = document.getElementById("spellingDictionary");
return choice && [choice.value, [...choice.querySelectorAll("moz-option")]
  .map(option => option.value)];
"""


FILTER_FRAMES = """
const done = arguments[arguments.length - 1];
const group = document.querySelector(".segmented");
const list = document.getElementById("results");
const places = [];
const heights = [];
const end = performance.now() + 600;
const look = () => {
  places.push(getComputedStyle(group, "::before").left);
  heights.push(Math.round(list.getBoundingClientRect().height));
  if (performance.now() < end) {
    requestAnimationFrame(look);
    return;
  }
  const chosen = group.querySelector("[aria-pressed='true']");
  done(JSON.stringify([new Set(places).size, new Set(heights).size,
    Math.abs(parseFloat(places.at(-1)) - chosen.offsetLeft)]));
};
document.getElementById(arguments[0]).click();
look();
"""
ADD_ACCOUNTS = """
const { Accounts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs");
await Accounts.init();
await Accounts.add(["one", "two", "three"].map(
  name => ({ site: `${name}.example`, lastVisit: Date.now() })));
"""
SUPPLY_HOME_CARD = """
const { AboutPreferences } = ChromeUtils.importESModule(
  "resource://newtab/lib/AboutPreferences.sys.mjs");
const { AboutNewTab } = ChromeUtils.importESModule(
  "resource:///modules/AboutNewTab.sys.mjs");
window.homeCard = new AboutPreferences();
window.homeCard.store = AboutNewTab.activityStream.store;
window.homeCard.init();
"""
SPONSOR_PREFS = """
const branch = "browser.newtabpage.activity-stream.";
Services.prefs.setBoolPref(branch + "showSponsoredTopSites", true);
Services.prefs.setBoolPref(branch + "showSponsored", true);
return [Services.prefs.getBoolPref(branch + "showSponsoredTopSites"),
  Services.prefs.getBoolPref(branch + "showSponsored"),
  Services.prefs.getStringPref(branch + "unifiedAds.endpoint")];
"""


@pytest.fixture(autouse=True)
def single_tab(browser: BrowserWindow) -> Iterator[None]:
    browser.close_other_tabs()
    browser.follow_selected_tab()
    yield
    browser.run(f"Services.prefs.clearUserPref('{LAYOUT}')")


@pytest.mark.parametrize("layout", ["row", "growing", "in-tab"])
def test_toolbar_ends_where_the_page_ends(
    browser: BrowserWindow, layout: str
) -> None:
    browser.set_preference_map({LAYOUT: layout})
    browser.wait_until(
        "return document.documentElement.getAttribute('meliodas-tabs')"
        " === arguments[0]",
        layout,
    )
    toolbar_gap, page_gap = browser.run(EDGES)
    assert toolbar_gap == page_gap


def test_menu_leaves_out_sidebar_and_profiles(browser: BrowserWindow) -> None:
    browser.run("PanelUI.show()")
    browser.wait_until(
        "return document.getElementById('appMenu-popup').state === 'open'"
    )
    labels = browser.run(MENU_LABELS)
    browser.run("PanelUI.hide()")

    assert "Sidebar" not in labels
    assert not [label for label in labels if label and "rofile" in label]
    assert "Tab House" in labels
    assert "Add to Tab House" in labels
    assert browser.run(ARE_PROFILES_ON) is False


@pytest.mark.parametrize("page", [
    "sync", "pages", "parked", "accounts", "audit",
])
def test_page_says_what_it_is_for(browser: BrowserWindow, page: str) -> None:
    browser.open(f"about:meliodas-{page}")
    about = browser.wait_until(lambda: browser.run_in_page(ABOUT_TEXT))
    assert len(about) > 100
    assert "—" not in about
    assert "Artwork" not in browser.run_in_page(
        "return document.body.textContent"
    )


def test_settings_switches_glide(browser: BrowserWindow) -> None:
    browser.open("about:preferences#downloads")
    browser.wait_until(lambda: browser.run_in_page(
        "return [...document.querySelectorAll('moz-toggle')].some(toggle =>"
        " toggle.checkVisibility()"
        " && toggle.shadowRoot?.querySelector('button'))"
    ))
    browser.marionette.set_context("content")
    try:
        outcome = browser.marionette.execute_async_script(SWITCH_FRAMES)
    finally:
        browser.marionette.set_context("chrome")
    colours, places, has_changed = json.loads(outcome)
    assert has_changed
    assert colours > 4
    assert places > 4


@pytest.mark.parametrize(
    ("language", "dictionary", "accepted"),
    [
        ("en", ["en-GB"], [True, False]),
        ("en-US", ["en-US"], [False, True]),
    ],
)
def test_british_spelling_is_the_default(
    browser: BrowserWindow,
    language: str,
    dictionary: list[str],
    accepted: list[bool],
) -> None:
    assert browser.run_async(SPELLING, language) == [dictionary, accepted]


def test_settings_offer_the_dictionaries(browser: BrowserWindow) -> None:
    browser.open("about:preferences#languages")
    value, offered = browser.wait_until(
        lambda: browser.run_in_page(DICTIONARY_CHOICE)
    )
    assert value == "en-GB"
    assert {"en-GB", "en-US"} <= set(offered)


def test_another_dictionary_stays_chosen(browser: BrowserWindow) -> None:
    browser.set_preference_map({"spellchecker.dictionary": "en-US"})
    browser.restart()
    chosen, _ = browser.run_async(SPELLING, "en")
    browser.set_preference_map({"spellchecker.dictionary": "en-GB"})
    assert chosen == ["en-US"]


def test_account_filter_glides(browser: BrowserWindow) -> None:
    browser.run_async(ADD_ACCOUNTS)
    browser.open("about:meliodas-accounts")
    browser.wait_until(lambda: browser.run_in_page(
        "return document.querySelectorAll('.account').length >= 3"
    ))
    for choice in ("show-unused", "show-all"):
        browser.marionette.set_context("content")
        try:
            outcome = browser.marionette.execute_async_script(
                FILTER_FRAMES, [choice]
            )
        finally:
            browser.marionette.set_context("chrome")
        places, heights, distance = json.loads(outcome)
        assert places > 4
        assert heights > 4
        assert distance <= 1


def test_deletion_guides_link_opens_a_tab(browser: BrowserWindow) -> None:
    browser.open("about:meliodas-accounts")
    link = "document.querySelector('footer a')"
    browser.wait_until(lambda: browser.run_in_page(
        f"return {link}.textContent === 'JustDeleteMe'"
    ))
    browser.run_in_page(f"{link}.click()")
    browser.wait_until("return gBrowser.tabs.length === 2")
    browser.wait_until(
        "return gBrowser.tabs[1].linkedBrowser.currentURI.spec"
        " === 'https://justdeleteme.xyz/'"
    )


def test_sponsored_content_cannot_be_turned_on(browser: BrowserWindow) -> None:
    assert browser.run(SPONSOR_PREFS) == [False, False, ""]
    browser.run(SUPPLY_HOME_CARD)
    browser.open("about:preferences#home")
    browser.wait_until(lambda: browser.run_in_page(
        "return Boolean(document.getElementById('recentActivity'))"
    ))
    browser.run("window.homeCard.uninit()")
    assert not browser.run_in_page(
        "return document.querySelector("
        "'#supportFirefox, #sponsoredShortcuts, #supportFirefoxPromo')"
    )
