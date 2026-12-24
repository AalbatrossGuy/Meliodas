import json
from collections.abc import Iterator
from pathlib import Path

import pytest
from browser_window import BrowserWindow

BRANCH = "meliodas.newTab."
DESIGNS = ["tiles", "dock", "cards", "ring", "lists", "keys"]
FEEDS_PREF = (
    "browser.newtabpage.activity-stream.testing.shouldInitializeFeeds"
)
ARE_FEEDS_READY = """
const { AboutNewTab } = ChromeUtils.importESModule(
  "resource:///modules/AboutNewTab.sys.mjs");
return Boolean(AboutNewTab.activityStream?.store?.feeds
  ?.get("feeds.newtabinit"));
"""
VISIT_OFTEN = """
const visits = [];
for (let hour = 0; hour < 12; hour++) {
  visits.push({ date: new Date(Date.now() - hour * 3_600_000),
    transition: PlacesUtils.history.TRANSITIONS.TYPED });
}
await PlacesUtils.history.insert({
  url: "https://visited-often.example/", title: "Visited often", visits });
"""
FORGET = "await PlacesUtils.history.clear();"
NAMES = """
return [...document.querySelectorAll(".site:not(.add) .site-name")]
  .map(name => name.textContent);
"""
HEADER = """
return [...document.querySelectorAll(".logo-title, .logo-subtitle")]
  .map(line => line.textContent);
"""
ADD_SITE = """
document.querySelector("[data-add]").click();
const [address, name] = document.querySelectorAll(
  ".site-menu:not([inert]) input");
address.value = arguments[0];
name.value = arguments[1];
document.querySelector(".site-menu:not([inert]) .save").click();
"""
CHOOSE_FOR_FIRST = """
document.querySelector("[data-edit]").click();
document.querySelectorAll(
  ".site-menu:not([inert]) .choices button")[arguments[0]].click();
"""
PROBLEM = """
return document.querySelector(".site-menu:not([inert]) .problem")?.textContent;
"""
DRAG_LAST_TO_FIRST = """
const links = document.querySelectorAll(".site:not(.add) .site-link");
const drag = (link, type) => link.dispatchEvent(
  new DragEvent(type, { bubbles: true, cancelable: true }));
drag(links[links.length - 1], "dragstart");
drag(links[0], "dragover");
drag(links[0], "drop");
"""
IS_IN_PLACE = """
const box = selector =>
  document.querySelector(selector)?.getBoundingClientRect();
const logo = box(".logo-picture");
const search = box(".search-wrapper");
const add = box(".site.add");
const sites = [...document.querySelectorAll(".site-link")]
  .map(site => site.getBoundingClientRect());
return Boolean(logo && search && add) && logo.width > 100 &&
  logo.top >= 0 && logo.bottom < search.top &&
  sites.every(({ width, height, left, right }) => width >= 24 &&
    height >= 24 && left >= 0 && right <= innerWidth) &&
  document.documentElement.scrollWidth <= innerWidth;
"""
PRESS_OPTION_TWO = """
window.dispatchEvent(new KeyboardEvent("keydown", {
  code: "Digit2", key: "2", altKey: true,
  ctrlKey: Services.appinfo.OS !== "Darwin",
  bubbles: true, cancelable: true }));
"""
USE_PICTURE = """
return (async (width, height) => {
const canvas = new OffscreenCanvas(width, height);
canvas.getContext("2d").fillRect(0, 0, width, height);
const files = new DataTransfer();
files.items.add(new File([await canvas.convertToBlob()], "own.png",
  { type: "image/png" }));
const chooser = document.querySelector("new-tab-picture");
const input = chooser.querySelector("input");
input.files = files.files;
input.dispatchEvent(new Event("change", { bubbles: true }));
})(...arguments);
"""
PICTURE_PROBLEM = """
return document.querySelector(".new-tab-picture-problem").textContent;
"""
HAS_OWN_PICTURE = """
const logo = document.querySelector(".logo-picture");
return logo.classList.contains("own") &&
  logo.style.backgroundImage.startsWith('url("data:image/png');
"""


def allow_new_tab_page(profile: Path) -> None:
    with (profile / "user.js").open("a") as settings:
        settings.write(f'\nuser_pref("{FEEDS_PREF}", true);\n')


def site_list(*names: str) -> str:
    return json.dumps(
        [
            {
                "id": name,
                "url": f"https://{name}.example/",
                "name": name,
                "group": "",
            }
            for name in names
        ]
    )


@pytest.fixture(scope="module", autouse=True)
def new_tab_page_running(browser: BrowserWindow) -> None:
    browser.restart(while_closed=allow_new_tab_page)
    browser.wait_until(ARE_FEEDS_READY, seconds=20)


@pytest.fixture(autouse=True)
def fresh_page(browser: BrowserWindow) -> Iterator[None]:
    browser.close_other_tabs()
    browser.follow_selected_tab()
    yield
    browser.run(
        "for (const name of Services.prefs.getChildList(arguments[0]))"
        " Services.prefs.clearUserPref(name);",
        BRANCH,
    )
    browser.run_async(FORGET)


def open_with(browser: BrowserWindow, *names: str, **settings: str) -> None:
    chosen = {BRANCH + name: value for name, value in settings.items()}
    browser.set_preference_map(
        {BRANCH + "favourites": site_list(*names), **chosen}
    )
    browser.open("about:newtab")
    browser.wait_until(
        lambda: browser.run_in_page(
            "return Boolean(document.querySelector('.site.add'))"
        )
    )


def wait_for_names(browser: BrowserWindow, *names: str) -> None:
    browser.wait_until(lambda: browser.run_in_page(NAMES) == list(names))


def test_only_chosen_sites_are_shown(browser: BrowserWindow) -> None:
    browser.run_async(VISIT_OFTEN)
    open_with(browser, "garden", "library")
    assert browser.run_in_page(NAMES) == ["garden", "library"]
    assert browser.run_in_page(
        "return !document.querySelector('section.top-sites')"
        "?.checkVisibility()"
    )


@pytest.mark.parametrize("design", DESIGNS)
def test_every_design_fits_below_the_logo(
    browser: BrowserWindow, design: str
) -> None:
    open_with(browser, *[f"site{n}" for n in range(8)], design=design)
    browser.wait_until(lambda: browser.run_in_page(IS_IN_PLACE))
    assert len(browser.run_in_page(NAMES)) == 8


def test_sites_can_be_added_moved_and_removed(browser: BrowserWindow) -> None:
    open_with(browser, "garden")
    browser.run_in_page(ADD_SITE, "library.example/books", "")
    wait_for_names(browser, "garden", "Library")
    browser.run_in_page(CHOOSE_FOR_FIRST, 2)
    wait_for_names(browser, "Library", "garden")
    browser.run_in_page(CHOOSE_FOR_FIRST, 3)
    wait_for_names(browser, "garden")


def test_sites_can_be_dragged(browser: BrowserWindow) -> None:
    open_with(browser, "garden", "library", "bakery")
    browser.run_in_page(DRAG_LAST_TO_FIRST)
    wait_for_names(browser, "bakery", "garden", "library")


def test_clicking_a_site_opens_it(browser: BrowserWindow) -> None:
    open_with(browser, "garden")
    browser.run_in_page("document.querySelector('.site-link').click()")
    browser.wait_until(
        "return gBrowser.currentURI.spec === 'https://garden.example/'"
    )


@pytest.mark.parametrize("address", ["", "javascript:alert(1)", "file:///etc"])
def test_only_web_addresses_can_be_added(
    browser: BrowserWindow, address: str
) -> None:
    open_with(browser, "garden")
    browser.run_in_page(ADD_SITE, address, "Odd")
    browser.wait_until(lambda: browser.run_in_page(PROBLEM))
    assert browser.run_in_page(NAMES) == ["garden"]


def test_logo_texts_follow_the_settings(browser: BrowserWindow) -> None:
    open_with(browser, "garden")
    assert browser.run_in_page(HEADER) == ["Meliodas", "Dragon’s Sin of Wrath"]
    browser.set_preference_map({BRANCH + "title": "Mine"})
    browser.set_preference_map({BRANCH + "showSubtitle": False})
    browser.wait_until(lambda: browser.run_in_page(HEADER) == ["Mine"])
    browser.set_preference_map({BRANCH + "showLogo": False})
    browser.wait_until(lambda: browser.run_in_page(HEADER) == [])


def test_option_and_number_open_a_site(browser: BrowserWindow) -> None:
    open_with(browser, "garden", "library", design="keys")
    browser.run("window.openTrustedLinkIn = url => { window.opened = url; };")
    browser.run(PRESS_OPTION_TWO)
    assert browser.run("return window.opened") == "https://library.example/"
    browser.run("delete window.openTrustedLinkIn; delete window.opened;")


def test_own_picture_needs_the_exact_size(browser: BrowserWindow) -> None:
    browser.open("about:preferences#home")
    browser.wait_until(
        lambda: browser.run_in_page(
            "return Boolean(document.querySelector('new-tab-picture input'))"
        )
    )
    browser.run_in_page(USE_PICTURE, 1024, 1000)
    browser.wait_until(
        lambda: "1024 × 1000"
        in browser.run_in_page(PICTURE_PROBLEM).translate(
            {0x2068: None, 0x2069: None}
        )
    )
    browser.run_in_page(USE_PICTURE, 1024, 1024)
    version = f"return Services.prefs.getIntPref('{BRANCH}pictureVersion', 0)"
    browser.wait_until(lambda: browser.run(version) == 1)
    open_with(browser, "garden")
    browser.wait_until(lambda: browser.run_in_page(HAS_OWN_PICTURE))
