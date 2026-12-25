import time
from collections.abc import Iterator
from operator import ne

import pytest
from bar_scripts import COVERED_PARTS, DRAG_AREAS, SITE_ICON_OFFSET
from browser_window import BrowserWindow
from local_sites import LocalSite


@pytest.fixture(autouse=True)
def usual_sidebar_afterwards(browser: BrowserWindow) -> Iterator[None]:
    browser.close_other_tabs()
    browser.open("about:license", "about:support")
    yield
    browser.set_preference_map(
        {
            "sidebar.verticalTabs": False,
            "meliodas.sidebar.shows": "always",
            "meliodas.sidebar.opens": "beside",
            "meliodas.sidebar.peekButton": "strip",
        }
    )


IS_BAR = "return document.querySelector(':root[meliodas-sidebar-state={}]')"
IS_BAR_OPEN = IS_BAR.format("open")
IS_BAR_CLOSED = IS_BAR.format("closed")
SEND_POINTER = """
const [type, across, down, buttons] = arguments;
window.synthesizeMouseEvent(type, across, down, { buttons }, {});
"""
LONGER_THAN_GRACE_SECONDS = 0.9
OVER_BAR, OVER_PAGE = (120, 300), (700, 400)


def send_pointer(
    browser: BrowserWindow, kind: str, place: tuple[int, int], buttons: int = 0
) -> None:
    browser.run(SEND_POINTER, kind, *place, buttons)


SHOWS_SEARCH_BOX = """
return gURLBar.focused && gURLBar.getBoundingClientRect().width > 500;
"""


def show_side_tabs(browser: BrowserWindow, **choices: str) -> None:
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.wait_until("return SidebarController._state.launcherExpanded")
    browser.set_preference_map(
        {f"meliodas.sidebar.{name}": value for name, value in choices.items()}
    )
    browser.wait_until(IS_BAR_CLOSED)
    browser.wait_until(
        "return !document.getElementById('tabbrowser-tabbox')"
        ".getAnimations().length"
    )


def open_hidden_bar(browser: BrowserWindow) -> None:
    show_side_tabs(browser, shows="hidden")
    send_pointer(browser, "mousemove", OVER_PAGE)
    send_pointer(browser, "mousemove", (12, 300))
    browser.wait_until(IS_BAR_OPEN)


def add_sidebar_button(browser: BrowserWindow) -> None:
    browser.run(
        "CustomizableUI.addWidgetToArea('sidebar-button', 'nav-bar', 0)"
    )


def test_sidebar_button_stays_out_of_the_way(browser: BrowserWindow) -> None:
    add_sidebar_button(browser)
    assert not browser.is_shown("#sidebar-button")
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.wait_until("return SidebarController._state.launcherExpanded")
    browser.run_async("await SidebarController.handleToolbarButtonClick()")
    browser.wait_until("return gBrowser.tabContainer.hasAttribute('expanded')")
    browser.run("CustomizableUI.removeWidgetFromArea('sidebar-button')")


def test_side_menu_opens_inside_the_window(browser: BrowserWindow) -> None:
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.wait_until("return SidebarController._state.launcherExpanded")
    browser.run("PanelUI.show()")
    browser.wait_until("return PanelUI.panel.state === 'open'")
    left, bottom, button_top = browser.run(
        """const { left, bottom } = PanelUI.panel.getOuterScreenRect();
        const button = document.getElementById("PanelUI-menu-button");
        const { top } = button.getBoundingClientRect();
        return [left - mozInnerScreenX, bottom - mozInnerScreenY, top];"""
    )
    browser.run("PanelUI.hide()")
    assert left >= 0
    assert bottom <= button_top + 1


def test_hidden_bar_stays_until_the_pointer_is_gone(
    browser: BrowserWindow,
) -> None:
    open_hidden_bar(browser)
    send_pointer(browser, "mousemove", OVER_BAR)
    browser.run("gBrowser.selectedBrowser.focus()")
    browser.press("ArrowDown")
    send_pointer(browser, "mousecancel", OVER_BAR)
    time.sleep(LONGER_THAN_GRACE_SECONDS)
    assert browser.run(IS_BAR_OPEN)
    send_pointer(browser, "mousemove", OVER_PAGE)
    time.sleep(0.15)
    send_pointer(browser, "mousemove", OVER_BAR)
    time.sleep(LONGER_THAN_GRACE_SECONDS)
    assert browser.run(IS_BAR_OPEN)
    send_pointer(browser, "mousemove", OVER_PAGE)
    time.sleep(0.15)
    assert browser.run(IS_BAR_OPEN)
    browser.wait_until(IS_BAR_CLOSED)


def test_hidden_bar_returns_at_the_edge(browser: BrowserWindow) -> None:
    show_side_tabs(browser, shows="hidden")
    send_pointer(browser, "mousemove", OVER_PAGE)
    for _ in range(2):
        send_pointer(browser, "mousecancel", (-3, 300))
        browser.wait_until(IS_BAR_OPEN)
        send_pointer(browser, "mousemove", OVER_PAGE)
        browser.wait_until(IS_BAR_CLOSED)


def test_address_in_hidden_bar_is_clickable(browser: BrowserWindow) -> None:
    open_hidden_bar(browser)
    browser.mouse_press("#meliodas-site-open")
    browser.wait_until(SHOWS_SEARCH_BOX)
    send_pointer(browser, "mousemove", OVER_PAGE)
    time.sleep(LONGER_THAN_GRACE_SECONDS)
    assert browser.run(IS_BAR_OPEN)
    browser.press("Escape")
    browser.press("Escape")
    browser.wait_until(IS_BAR_CLOSED)


def test_menus_and_held_buttons_keep_the_bar(browser: BrowserWindow) -> None:
    open_hidden_bar(browser)
    send_pointer(browser, "mousemove", OVER_BAR)
    browser.run("PanelUI.show()")
    browser.wait_until("return PanelUI.panel.state === 'open'")
    send_pointer(browser, "mousemove", OVER_PAGE)
    time.sleep(LONGER_THAN_GRACE_SECONDS)
    assert browser.run(IS_BAR_OPEN)
    browser.run("PanelUI.hide()")
    browser.wait_until(IS_BAR_CLOSED)
    open_hidden_bar(browser)
    send_pointer(browser, "mousemove", OVER_PAGE, buttons=1)
    time.sleep(LONGER_THAN_GRACE_SECONDS)
    assert browser.run(IS_BAR_OPEN)
    send_pointer(browser, "mousemove", OVER_PAGE)
    browser.wait_until(IS_BAR_CLOSED)


def test_hidden_bar_works_after_a_restart(browser: BrowserWindow) -> None:
    browser.set_preference_map(
        {
            "browser.startup.page": 3,
            "meliodas.sidebar.autoHide": True,
            "sidebar.verticalTabs": True,
        }
    )
    for _ in range(2):
        browser.restart()
        browser.wait_until(IS_BAR_CLOSED)
        open_hidden_bar(browser)
    assert not browser.run(
        "return Services.prefs.prefHasUserValue('meliodas.sidebar.autoHide')"
    )
    browser.set_preferences(browser__startup__page=1)


def test_shortcut_opens_and_closes_the_bar(browser: BrowserWindow) -> None:
    is_mac = browser.run("return Services.appinfo.OS === 'Darwin'")
    modifiers = ("Control",) if is_mac else ("Control", "Alt")
    for shows in ("hidden", "peek"):
        show_side_tabs(browser, shows=shows)
        for expected in (IS_BAR_OPEN, IS_BAR_CLOSED):
            browser.press("z", *modifiers)
            browser.wait_until(expected)
            time.sleep(LONGER_THAN_GRACE_SECONDS)
            assert browser.run(expected)


SAMPLE_PEEK = """
const [turnAfter, done] = [arguments[0], arguments[arguments.length - 1]];
const button = document.getElementById("meliodas-peek");
const box = id => document.getElementById(id).getBoundingClientRect();
const frames = [];
const start = performance.now();
let isTurned = !turnAfter;
button.click();
const sample = () => {
  const time = performance.now() - start;
  const page = box("tabbrowser-tabbox");
  frames.push({
    gap: page.left - box("sidebar-container").right,
    left: page.left,
    right: page.right,
    width: gBrowser.selectedBrowser.clientWidth,
  });
  if (!isTurned && time > turnAfter) {
    isTurned = true;
    button.click();
  }
  if (time < 700) {
    requestAnimationFrame(sample);
  } else {
    done(frames);
  }
};
requestAnimationFrame(sample);
"""


SET_SLIDE = """
document.documentElement.style.setProperty("--meliodas-slide", arguments[0]);
"""


def sample_peek(
    browser: BrowserWindow, turn_after: int = 0
) -> list[dict[str, float]]:
    return browser.marionette.execute_async_script(SAMPLE_PEEK, [turn_after])


@pytest.mark.parametrize("button", ("strip", "round", "corner", "icons"))
def test_page_moves_with_the_bar_and_resizes_once(
    browser: BrowserWindow, button: str
) -> None:
    browser.set_preferences(ui__prefersReducedMotion=0)
    show_side_tabs(browser, shows="peek", peekButton=button)
    window_width = browser.run("return innerWidth")
    for _ in ("opening", "closing"):
        frames = sample_peek(browser)
        places = {round(frame["left"]) for frame in frames}
        widths = [frame["width"] for frame in frames]
        assert sum(map(ne, widths, widths[1:])) <= 1
        assert len(places) > 4
        assert max(abs(frame["gap"]) for frame in frames) < 15
        assert min(frame["right"] for frame in frames) >= window_width - 9
    browser.run(SET_SLIDE, "600ms")
    turned = sample_peek(browser, turn_after=80)
    browser.run(SET_SLIDE, "")
    assert len({frame["width"] for frame in turned}) == 1
    assert browser.run(IS_BAR_CLOSED)


def test_bar_over_the_page_moves_nothing(browser: BrowserWindow) -> None:
    browser.set_preferences(ui__prefersReducedMotion=0)
    show_side_tabs(browser, shows="peek", opens="over")
    frames = sample_peek(browser)
    assert len({(frame["left"], frame["width"]) for frame in frames}) == 1
    send_pointer(browser, "mousemove", OVER_BAR)
    send_pointer(browser, "mousemove", OVER_PAGE)
    time.sleep(LONGER_THAN_GRACE_SECONDS)
    assert browser.run(IS_BAR_OPEN)


def test_peek_button_can_be_pressed(browser: BrowserWindow) -> None:
    add_sidebar_button(browser)
    show_side_tabs(browser, shows="peek")
    assert browser.is_shown("#meliodas-peek[aria-expanded=false]")
    for button in ("strip", "edge", "round", "grip", "corner", "icons"):
        browser.set_preferences(meliodas__sidebar__peekButton=button)
        browser.mouse_press("#meliodas-peek")
        browser.wait_until(IS_BAR_OPEN)
        assert browser.is_shown("#meliodas-peek[aria-expanded=true]")
        assert browser.is_shown("#sidebar-button")
        browser.mouse_press("#meliodas-peek")
        browser.wait_until(IS_BAR_CLOSED)
    browser.run("CustomizableUI.removeWidgetFromArea('sidebar-button')")


def test_closed_bar_shows_search_and_menus(browser: BrowserWindow) -> None:
    show_side_tabs(browser, shows="peek")
    browser.press("l", "Meta")
    browser.wait_until("return gURLBar.focused")
    browser.wait_until(
        """const { left, width } = gURLBar.getBoundingClientRect();
        return Math.abs(left + width / 2 - innerWidth / 2) < 2;"""
    )
    browser.press("Escape")
    browser.press("Escape")
    browser.run("PanelUI.show()")
    browser.wait_until("return PanelUI.panel.state === 'open'")
    browser.wait_until(
        """const { left, right, top, bottom } =
          PanelUI.panel.getOuterScreenRect();
        return left >= mozInnerScreenX && top >= mozInnerScreenY
          && right <= mozInnerScreenX + innerWidth
          && bottom <= mozInnerScreenY + innerHeight;"""
    )
    browser.run("PanelUI.hide()")


def test_new_windows_start_closed(browser: BrowserWindow) -> None:
    show_side_tabs(browser, shows="peek")
    browser.click("meliodas-peek")
    browser.wait_until(IS_BAR_OPEN)
    with browser.private_window():
        browser.wait_until(IS_BAR_CLOSED)


def test_choosing_a_style_turns_peek_on(browser: BrowserWindow) -> None:
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.open("about:preferences#tabLayout")
    first_style = (
        "gBrowser.contentDocument"
        ".querySelector('#meliodasPeekButton moz-visual-picker-item')"
    )
    browser.wait_until(f"return {first_style}?.checkVisibility()")
    browser.run(f"{first_style}.click()")
    browser.wait_until(IS_BAR_CLOSED)


UNDER_POINTER = """
const { left, top, width, height } = document
  .getElementById("meliodas-site-open").getBoundingClientRect();
return document.elementFromPoint(left + width / 2, top + height / 2)
  .closest("#meliodas-site") !== null;
"""


def test_message_leaves_the_side_address_clickable(
    browser: BrowserWindow,
) -> None:
    open_hidden_bar(browser)
    show_message(browser)
    assert browser.run(UNDER_POINTER)
    browser.run("gNotificationBox.removeAllNotifications(true)")


PEEK_BUTTONS = ("strip", "edge", "round", "grip", "corner", "icons")
SIDE_CHOICES = [
    ("always", "beside", "strip"),
    ("hidden", "beside", "strip"),
    *(
        ("peek", opens, button)
        for button in PEEK_BUTTONS
        for opens in ("beside", "over")
    ),
]


def show_choice(browser: BrowserWindow, choice: tuple[str, str, str]) -> None:
    names = ("shows", "opens", "peekButton")
    browser.set_preferences(sidebar__verticalTabs=True)
    browser.set_preference_map(
        {
            f"meliodas.sidebar.{name}": value
            for name, value in zip(names, choice, strict=True)
        }
    )
    browser.wait_until("return SidebarController._state.launcherExpanded")
    wait_for_rest(browser)


def wait_for_rest(browser: BrowserWindow) -> None:
    browser.wait_until(
        """const state = document.documentElement
          .getAttribute("meliodas-sidebar-state");
        const page = document.getElementById("tabbrowser-tabbox");
        return (!state || ["open", "closed"].includes(state))
          && !page.getAnimations().length;"""
    )


def show_message(browser: BrowserWindow) -> None:
    browser.run_async(
        """await gNotificationBox.appendNotification("side-message", {
          label: "Hello",
          priority: gNotificationBox.PRIORITY_INFO_LOW,
        });"""
    )
    browser.wait_until(
        "return gNotificationBox.stack.getBoundingClientRect().height > 30"
    )


def show_bookmarks(browser: BrowserWindow, is_shown: bool) -> None:
    browser.run(
        """setToolbarVisibility(
          document.getElementById("PersonalToolbar"), arguments[0]);""",
        is_shown,
    )


@pytest.mark.parametrize("has_message", (False, True))
def test_nothing_lies_over_the_bar(
    browser: BrowserWindow, has_message: bool
) -> None:
    show_choice(browser, SIDE_CHOICES[0])
    show_bookmarks(browser, True)
    if has_message:
        show_message(browser)
    for choice in SIDE_CHOICES:
        show_choice(browser, choice)
        if choice[0] == "hidden":
            open_hidden_bar(browser)
        for turn in range(2 if choice[0] == "peek" else 1):
            if turn:
                browser.click("meliodas-peek")
                wait_for_rest(browser)
            parts = browser.run(COVERED_PARTS)
            assert not parts["covered"], (choice, turn)
            is_closed = choice[0] == "peek" and browser.run(IS_BAR_CLOSED)
            assert is_closed or parts["count"] > 6, (choice, turn)
    browser.run("gNotificationBox.removeAllNotifications(true)")
    show_bookmarks(browser, False)


def test_message_leaves_an_open_bar_free_in_a_narrow_window(
    browser: BrowserWindow,
) -> None:
    show_choice(browser, ("hidden", "beside", "strip"))
    browser.run("window.resizeTo(620, 800)")
    open_hidden_bar(browser)
    show_message(browser)
    parts = browser.run(COVERED_PARTS)
    browser.run("gNotificationBox.removeAllNotifications(true)")
    browser.run("window.resizeTo(1280, 800)")
    assert parts["count"] > 6
    assert not parts["covered"]


def test_window_is_dragged_by_the_top_row_only(browser: BrowserWindow) -> None:
    for choice in SIDE_CHOICES:
        show_choice(browser, choice)
        for turn in range(2 if choice[0] == "peek" else 1):
            if turn:
                browser.click("meliodas-peek")
                wait_for_rest(browser)
            areas = browser.run(DRAG_AREAS)
            assert not areas["controls"], (choice, turn)
            assert 0 < areas["lowest"] <= 42, (choice, turn)


def test_bar_comes_to_rest_without_its_animation(
    browser: BrowserWindow,
) -> None:
    browser.set_preferences(ui__prefersReducedMotion=0)
    show_side_tabs(browser, shows="peek", peekButton="strip")
    for expected in (IS_BAR_OPEN, IS_BAR_CLOSED):
        browser.click("meliodas-peek")
        browser.run(
            """document.getElementById("sidebar-container").getAnimations()
              .forEach(animation => animation.pause());"""
        )
        browser.wait_until(expected, seconds=3)


def test_lost_mouse_release_lets_the_bar_close(
    browser: BrowserWindow,
) -> None:
    open_hidden_bar(browser)
    send_pointer(browser, "mousemove", OVER_PAGE, buttons=1)
    time.sleep(LONGER_THAN_GRACE_SECONDS)
    assert browser.run(IS_BAR_OPEN)
    browser.run("window.dispatchEvent(new CustomEvent('deactivate'))")
    browser.wait_until(IS_BAR_CLOSED)


def test_closed_address_box_centres_its_icon(
    browser: BrowserWindow, site: LocalSite
) -> None:
    show_side_tabs(browser, shows="peek", peekButton="icons")
    browser.run("document.documentElement.removeAttribute('remotecontrol')")
    addresses = (
        "about:preferences",
        "about:newtab",
        "about:license",
        f"http://www.shop.test:{site.port}/",
    )
    for address in addresses:
        browser.open(address)
        assert browser.run(SITE_ICON_OFFSET) == [0], address
    for state in ("secure has-blocked-trackers", "insecure"):
        browser.run(
            """document.getElementById("trust-icon-container").className =
              arguments[0];""",
            state,
        )
        assert browser.run(SITE_ICON_OFFSET) == [0], state
