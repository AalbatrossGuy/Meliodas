import json
import re
import time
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
const greeting = box(".greeting");
const search = box(".search-wrapper");
const add = box(".site.add");
const sites = [...document.querySelectorAll(".site-link")]
  .map(site => site.getBoundingClientRect());
return Boolean(greeting && search && add) && greeting.width > 100 &&
  greeting.top >= 0 && greeting.bottom < search.top &&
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
GREETING = """
return (document.querySelector(".greeting")?.textContent ?? "")
  .replace(/[\\u2068\\u2069]/g, "");
"""
CLOCK = """
const { place } = document.querySelector(".clock").dataset;
const [time, date] = [...document.querySelector(".clock").children]
  .map(part => part.textContent);
return { place, time, date };
"""
SEARCH_MIDDLE = """
const { top, height } =
  document.querySelector("content-search-handoff-ui").getBoundingClientRect();
return (top + height / 2) / innerHeight;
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
def test_every_design_fits_below_the_greeting(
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


def test_greeting_uses_the_chosen_name(browser: BrowserWindow) -> None:
    open_with(browser)
    assert re.fullmatch(
        r"Good (Morning|Afternoon|Evening), Human",
        browser.run_in_page(GREETING),
    )
    browser.set_preference_map({BRANCH + "greetingName": "Sam"})
    browser.wait_until(lambda: browser.run_in_page(GREETING).endswith(", Sam"))
    browser.set_preference_map({BRANCH + "greetingName": "  "})
    browser.wait_until(
        lambda: browser.run_in_page(GREETING).endswith(", Human")
    )


@pytest.mark.parametrize(
    ("hours", "shape"),
    [("12", r"\d{1,2}:\d\d [ap]m"), ("24", r"\d\d:\d\d")],
)
def test_clock_follows_the_settings(
    browser: BrowserWindow, hours: str, shape: str
) -> None:
    open_with(browser, clockPlace="bottom-left", clockHours=hours)
    clock = browser.run_in_page(CLOCK)
    assert clock["place"] == "bottom-left"
    assert re.fullmatch(shape, clock["time"])


PARTS_OF_A_DAY = """
const { partOfDay } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/NewTabClock.sys.mjs");
return Array.from({ length: 24 }, (_, hour) =>
  partOfDay(new Date(2026, 11, 25, hour, 13)));
"""


def test_greeting_changes_through_the_day(browser: BrowserWindow) -> None:
    assert browser.run(PARTS_OF_A_DAY) == (
        ["morning"] * 12 + ["afternoon"] * 5 + ["evening"] * 7
    )


DATE_TEXT = """
const { dateText } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/NewTabClock.sys.mjs");
const { NewTabSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/NewTabSettings.sys.mjs");
return dateText(new Date(2026, 11, arguments[0]), NewTabSettings.date);
"""


@pytest.mark.parametrize(
    ("day", "choices", "text"),
    [
        (24, {}, "Thursday, 24 December"),
        (3, {"dateDay": "ordinal", "dateYear": "full"},
         "Thursday, 3rd December 2026"),
        (3, {"dateWeekday": "short", "dateMonth": "short"}, "Thu, 3 Dec"),
        (24, {"dateOrder": "month-day-year", "dateYear": "full"},
         "Thursday, December 24, 2026"),
        (3, {"dateWeekday": "hidden", "dateDay": "padded",
             "dateMonth": "number", "dateYear": "short",
             "dateSeparator": "slash"}, "03/12/26"),
        (3, {"dateWeekday": "hidden", "dateOrder": "year-month-day",
             "dateDay": "padded", "dateMonth": "number",
             "dateYear": "full", "dateSeparator": "dash"}, "2026-12-03"),
        (24, {"dateDay": "hidden", "dateMonth": "hidden"}, "Thursday"),
    ],
)
def test_every_part_of_the_date_has_its_own_setting(
    browser: BrowserWindow, day: int, choices: dict[str, str], text: str
) -> None:
    browser.set_preference_map(
        {BRANCH + name: value for name, value in choices.items()}
    )
    assert browser.run(DATE_TEXT, day) == text


def test_search_box_sits_just_above_the_middle(browser: BrowserWindow) -> None:
    open_with(browser)
    assert 0.44 < browser.run_in_page(SEARCH_MIDDLE) < 0.48


def test_option_and_number_open_a_site(browser: BrowserWindow) -> None:
    open_with(browser, "garden", "library", design="keys")
    browser.run("window.openTrustedLinkIn = url => { window.opened = url; };")
    browser.run(PRESS_OPTION_TWO)
    assert browser.run("return window.opened") == "https://library.example/"
    browser.run("delete window.openTrustedLinkIn; delete window.opened;")


def test_private_tabs_show_the_greeting_and_no_logo(
    browser: BrowserWindow,
) -> None:
    with browser.private_window():
        browser.wait_until(
            lambda: (browser.run_in_page(GREETING) or "").startswith("Good ")
        )
        assert not browser.run_in_page(
            "return document.querySelector('.logo-picture')"
        )


CURSOR_AND_TEXT = """
const box = document.querySelector("content-search-handoff-ui");
document.documentElement.style.fontFamily = arguments[0];
const inside = box.shadowRoot;
const cursor = inside.querySelector(".fake-caret");
const text = inside.querySelector(".fake-textbox");
cursor.style.cssText = "display: block; animation: none";
return [cursor, text].map(part => {
  const { top, height } = part.getBoundingClientRect();
  return [top, height];
});
"""


@pytest.mark.parametrize("font", ["system-ui", "monospace", "serif"])
def test_the_search_cursor_is_as_tall_as_the_text(
    browser: BrowserWindow, font: str
) -> None:
    open_with(browser)
    cursor, text = browser.run_in_page(CURSOR_AND_TEXT, font)
    assert text[1] > 17
    assert abs(cursor[1] - text[1]) <= 1
    assert abs(cursor[0] - text[0]) <= 1


BOX_STATE = """
const box = document.querySelector("content-search-handoff-ui");
return ["disabled", "fakefocus"].filter(name => box.hasAttribute(name));
"""


def wait_for_page_box(browser: BrowserWindow, *state: str) -> None:
    browser.wait_until(lambda: browser.run_in_page(BOX_STATE) == list(state))


def test_only_one_search_box_shows_after_coming_back(
    browser: BrowserWindow,
) -> None:
    is_box_open = "return gURLBar.hasAttribute('focused')"
    open_with(browser)
    browser.click("meliodas-site-open")
    browser.press("z")
    browser.wait_until(is_box_open)
    browser.leave_and_return()
    wait_for_page_box(browser, "disabled")
    assert browser.run(is_box_open)

    browser.press("Backspace")
    browser.wait_until("return gURLBar.value === ''")
    browser.leave_and_return()
    wait_for_page_box(browser, "fakefocus")
    assert not browser.run(is_box_open)


CURSOR_AT_WORK = """
const box = document.querySelector("content-search-handoff-ui");
const cursor = box.shadowRoot.querySelector(".fake-caret");
return [
  box.hasAttribute("fakefocus"),
  getComputedStyle(cursor).visibility,
  document.getAnimations({ subtree: true }).length,
];
"""


def test_the_cursor_blinks_without_a_running_animation(
    browser: BrowserWindow,
) -> None:
    open_with(browser)
    browser.run("gURLBar.select()")
    browser.wait_until(lambda: browser.run_in_page(CURSOR_AT_WORK)[0])
    does_blink = browser.run("return Services.appinfo.caretBlinkTime > 0")
    seen = set()
    for _ in range(15):
        is_focused, visibility, animations = browser.run_in_page(
            CURSOR_AT_WORK
        )
        assert is_focused
        assert animations == 0
        seen.add(visibility)
        time.sleep(0.15)
    assert seen == ({"visible", "hidden"} if does_blink else {"visible"})


FOCUSED_SITE = """
const item = document.activeElement.closest("[data-site]");
return item && [
  item.querySelector(".site-name").textContent,
  document.activeElement.className,
];
"""
CHOOSE = """
const item = [...document.querySelectorAll("[data-site]")]
  .find(({ textContent }) => textContent.includes(arguments[0]));
item.querySelector(".site-edit").click();
document.querySelectorAll(".choices button")[arguments[1]].click();
"""


def test_focus_stays_with_the_site(browser: BrowserWindow) -> None:
    open_with(browser, "garden", "library", "bakery")
    browser.run("gBrowser.selectedBrowser.focus()")
    browser.run_in_page(CHOOSE, "library", 1)
    wait_for_names(browser, "library", "garden", "bakery")
    browser.wait_until(
        lambda: browser.run_in_page(FOCUSED_SITE) == ["library", "site-edit"]
    )
    browser.run_in_page(CHOOSE, "library", 3)
    wait_for_names(browser, "garden", "bakery")
    browser.wait_until(
        lambda: browser.run_in_page(FOCUSED_SITE) == ["garden", "site-edit"]
    )
