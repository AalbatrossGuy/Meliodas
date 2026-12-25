import time
from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

PAGE = """<!doctype html><title>Two stops</title>
<input id="first"><a id="last" href="#end">Last link</a>"""
FOCUSED = """
const focused = Services.focus.focusedElement;
return focused ? focused.id || focused.localName : "";
"""
IS_FOCUS_IN_TOOLBARS = """
return gNavToolbox.contains(Services.focus.focusedElement);
"""
LAYOUT = "[meliodas-tabs=%s]"
HAS_FOCUS_RING = """
const { outlineStyle, outlineWidth } =
  getComputedStyle(document.activeElement);
return document.activeElement.matches(":focus-visible")
  && (outlineStyle !== "none" && outlineWidth !== "0px"
    || document.activeElement.localName !== "button");
"""
VISIBLE_BUTTONS = """
return [...document.querySelectorAll(
  "#navigator-toolbox button, #nav-bar toolbarbutton")]
  .filter(button => !button.disabled && button.id
    && button.checkVisibility(
      { opacityProperty: true, visibilityProperty: true })
    && button.getBoundingClientRect().width > 1)
  .map(button => button.id);
"""
OPEN_IN_NEW_TAB = """
const triggeringPrincipal = Services.scriptSecurityManager.getSystemPrincipal();
const previous = gBrowser.selectedTab;
gBrowser.selectedTab = gBrowser.addTab(arguments[0], { triggeringPrincipal });
gBrowser.removeTab(previous, { animate: false });
"""
IS_LOADED = """
return gBrowser.currentURI.spec === arguments[0]
  && !gBrowser.selectedTab.hasAttribute("busy");
"""
MENU_STATE = "return document.getElementById('appMenu-popup').state"
MENU_FILTER = """
return document.getElementById("meliodas-menu-search-input").value;
"""
IS_LIST_OPEN = """
return document.getElementById("meliodas-tab-list").matches(":popover-open");
"""
SITE_INFO_STATE = "return document.getElementById('trustpanel-popup')?.state"
ALLOW_LOCATION = """
const { contentPrincipal } = gBrowser.selectedBrowser;
Services.perms.addFromPrincipal(
  contentPrincipal, "geo", Services.perms.ALLOW_ACTION);
"""
LOCATION_CHOICE = """
return Services.perms.testPermissionFromPrincipal(
  gBrowser.selectedBrowser.contentPrincipal, "geo");
"""
FOCUSED_ROW_NAME = """
const row = document.activeElement;
if (!row.classList.contains("meliodas-permission")) {
  return "";
}
return row.getAttribute("aria-labelledby").split(" ")
  .map(id => document.getElementById(id).textContent).join(" ");
"""


@pytest.fixture(autouse=True)
def fresh_page(browser: BrowserWindow, site: LocalSite) -> Iterator[str]:
    site.pages["/"] = PAGE
    address = f"http://stops.test:{site.port}/"
    browser.set_preference_map({"network.dns.localDomains": "stops.test"})
    browser.close_other_tabs()
    browser.run(OPEN_IN_NEW_TAB, address)
    browser.wait_until(IS_LOADED, address, seconds=20)
    browser.follow_selected_tab()
    browser.wait_for_page_focus()
    yield address
    browser.run("PanelUI.hide()")
    browser.run("document.getElementById('trustpanel-popup')?.hidePopup()")
    browser.run("document.getElementById('meliodas-tab-list').hidePopover()")
    browser.set_preference_map({"meliodas.tabs.layout": "row"})


def stops_until(browser: BrowserWindow, wanted: str) -> list[str]:
    stops: list[str] = []
    while wanted not in stops and len(stops) < 20:
        browser.press("Tab")
        browser.run_in_page("return document.readyState")
        time.sleep(0.1)
        stops.append(browser.run(FOCUSED))
    return stops


def open_menu(browser: BrowserWindow) -> None:
    browser.run("PanelUI.show()")
    browser.wait_until(f"{MENU_STATE} === 'open'")


def test_tab_leaves_the_page_in_list_layout(browser: BrowserWindow) -> None:
    browser.set_preferences(meliodas__tabs__layout="list")
    browser.run_in_page("document.getElementById('last').focus()")
    browser.press("Tab")
    browser.wait_until(IS_FOCUS_IN_TOOLBARS)


def buttons_after(browser: BrowserWindow, stop: str) -> list[str]:
    buttons = [stop]
    while len(buttons) < 20:
        browser.press("ArrowRight")
        focused = browser.run(FOCUSED)
        if focused == buttons[-1]:
            break
        buttons.append(focused)
    return buttons


def test_tab_skips_the_hidden_page_buttons(browser: BrowserWindow) -> None:
    stops = stops_until(browser, "meliodas-site-open")
    assert "meliodas-site-open" in stops
    assert "star-button-box" not in stops
    assert "PanelUI-menu-button" in buttons_after(
        browser, "meliodas-site-open"
    )


@pytest.mark.parametrize(
    "layout",
    ["row", "list", "in-tab", "growing", "two-lines", "classic", "side"],
)
def test_every_button_of_the_bar_is_reached_without_a_mouse(
    browser: BrowserWindow, layout: str
) -> None:
    is_side = layout == "side"
    browser.set_preferences(
        sidebar__verticalTabs=is_side,
        meliodas__tabs__layout="row" if is_side else layout,
    )
    wanted = f"return document.documentElement.matches('{LAYOUT}')"
    browser.wait_until(wanted % layout)
    browser.run("gBrowser.selectedBrowser.focus()")
    reached: set[str] = set()
    for _ in range(12):
        browser.press("Tab")
        browser.run_in_page("return document.readyState")
        time.sleep(0.05)
        stop = browser.run(FOCUSED)
        if browser.run(IS_FOCUS_IN_TOOLBARS):
            assert browser.run(HAS_FOCUS_RING), stop
            reached.update(buttons_after(browser, stop))
    visible = set(browser.run(VISIBLE_BUTTONS))
    browser.set_preferences(sidebar__verticalTabs=False)
    assert visible
    assert visible <= reached


def test_enter_presses_a_button_of_the_bar_once(
    browser: BrowserWindow,
) -> None:
    browser.set_preferences(meliodas__tabs__layout="list")
    stops_until(browser, "meliodas-site-open")
    while browser.run(FOCUSED) != "meliodas-new-tab":
        browser.press("ArrowRight")
    count = browser.run("return gBrowser.tabs.length")
    browser.press("Enter")
    browser.wait_until("return gBrowser.tabs.length > arguments[0]", count)
    time.sleep(0.3)
    assert browser.run("return gBrowser.tabs.length") == count + 1


def test_escape_works_from_a_filtered_menu_row(browser: BrowserWindow) -> None:
    open_menu(browser)
    for letter in "new":
        browser.press(letter)
    browser.wait_until(f"{MENU_FILTER.strip().rstrip(';')} === 'new'")
    browser.press("ArrowDown")
    browser.wait_until(lambda: browser.run(FOCUSED).startswith("appMenu-new"))

    browser.press("Escape")
    assert browser.run(MENU_FILTER) == ""
    assert browser.run(FOCUSED) == "meliodas-menu-search-input"
    browser.press("Escape")
    browser.wait_until(f"{MENU_STATE} === 'closed'")


def test_more_page_of_the_menu_takes_focus(browser: BrowserWindow) -> None:
    open_menu(browser)
    browser.click("appMenu-meliodas-more")
    assert browser.run(FOCUSED) == "appMenu-meliodas-back"
    browser.click("appMenu-meliodas-back")
    assert browser.run(FOCUSED) == "appMenu-meliodas-more"


def test_closing_the_tab_list_returns_focus(browser: BrowserWindow) -> None:
    browser.set_preferences(meliodas__tabs__layout="list")
    browser.click("meliodas-tabs")
    browser.wait_until(IS_LIST_OPEN)
    browser.press("Escape")
    browser.wait_until(lambda: browser.run(FOCUSED) == "meliodas-tabs")

    browser.click("meliodas-tabs")
    browser.wait_until(IS_LIST_OPEN)
    browser.press("Enter")
    browser.wait_until(lambda: browser.run(FOCUSED) == "browser")


def test_second_press_on_the_tabs_button_closes_the_list(
    browser: BrowserWindow,
) -> None:
    browser.set_preferences(meliodas__tabs__layout="list")
    browser.wait_until(lambda: browser.is_shown("#meliodas-tabs"))
    browser.mouse_press("#meliodas-tabs")
    browser.wait_until(IS_LIST_OPEN)
    browser.mouse_press("#meliodas-tabs")
    browser.wait_until(f"{IS_LIST_OPEN.strip().rstrip(';')} === false")
    browser.mouse_press("#meliodas-tabs")
    browser.wait_until(IS_LIST_OPEN)


def test_forgetting_a_site_choice_keeps_focus_on_its_row(
    browser: BrowserWindow,
) -> None:
    browser.run(ALLOW_LOCATION)
    browser.mouse_press("#trust-icon-container")
    browser.wait_until(f"{SITE_INFO_STATE} === 'open'")
    browser.run("document.querySelector('button.meliodas-permission').focus()")
    browser.wait_until(
        lambda: browser.run(FOCUSED_ROW_NAME) == "Location Allowed"
    )

    browser.press("Enter")
    browser.wait_until(f"{LOCATION_CHOICE.strip().rstrip(';')} === 0")
    browser.wait_until(lambda: browser.run(FOCUSED_ROW_NAME) == "Location Ask")
