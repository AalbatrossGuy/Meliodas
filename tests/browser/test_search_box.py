import pytest
from browser_window import BrowserWindow

PAGES = ("about:license", "about:support", "about:config")
WATCH = """
const box = document.getElementById("urlbar");
window.boxStates = [];
window.boxWatcher = new MutationObserver(() => {
  const names = ["focused", "open", "meliodas-closing"];
  window.boxStates.push(...names.filter(name => box.hasAttribute(name)));
});
boxWatcher.observe(box, {
  attributeFilter: ["focused", "open", "meliodas-closing"],
});
"""
STOP_WATCHING = "boxWatcher.disconnect(); return boxStates;"
WAITS_IN_PAGE = """
return gURLBar.focused && !gURLBar.hasAttribute("focused")
  && gBrowser.currentURI.spec === "about:newtab"
  && !gBrowser.selectedTab.hasAttribute("busy");
"""
IS_BOX_OPEN = "return gURLBar.hasAttribute('focused')"


@pytest.fixture(autouse=True)
def three_tabs(browser: BrowserWindow) -> None:
    browser.close_other_tabs()
    browser.open(*PAGES)


def test_site_name_opens_a_centred_box(browser: BrowserWindow) -> None:
    browser.click("meliodas-site-open")
    browser.wait_until("return gURLBar.focused")
    browser.wait_until(
        """const box = gURLBar.getBoundingClientRect();
        const middle = box.x + box.width / 2;
        return Math.round(box.width) === 640
          && Math.abs(middle - innerWidth / 2) < 2;"""
    )


def test_toolbar_keeps_the_site_name_while_open(
    browser: BrowserWindow,
) -> None:
    browser.press("l", "Meta")
    browser.wait_until("return gURLBar.focused")
    assert browser.text_of("meliodas-site-name-text") == "Licenses"
    assert browser.is_shown("#meliodas-site-name-text")


def test_escape_clears_then_returns_to_the_page(
    browser: BrowserWindow,
) -> None:
    browser.press("l", "Meta")
    browser.run("gURLBar.search('zebra')")
    browser.press("Escape")
    browser.wait_until("return gURLBar.value === '' && gURLBar.focused")
    browser.press("Escape")
    browser.wait_until(
        "return document.activeElement === gBrowser.selectedBrowser"
    )


def test_click_beside_the_box_closes_it(browser: BrowserWindow) -> None:
    browser.press("l", "Meta")
    browser.run(
        """gBrowser.tabContainer.dispatchEvent(
          new MouseEvent("mousedown", { bubbles: true }));"""
    )
    browser.wait_until("return !gURLBar.focused")


def test_open_tabs_are_offered(browser: BrowserWindow) -> None:
    browser.press("l", "Meta")
    browser.run("gURLBar.search('about:supp')")
    browser.wait_until(
        """return gURLBar.panel.querySelector(
          '.urlbarView-row[type="switchtab"]')"""
    )


def test_results_stop_at_eight(browser: BrowserWindow) -> None:
    assert (
        browser.run(
            "return Services.prefs.getIntPref('browser.urlbar.maxRichResults')"
        )
        == 8
    )


def test_new_tab_shortcut_opens_the_box(browser: BrowserWindow) -> None:
    browser.press("t", "Meta")
    browser.wait_until("return gBrowser.visibleTabs.length === 4")
    browser.wait_until("return gURLBar.focused")
    browser.wait_until(
        """return document.getElementById('meliodas-site-name-text')
          .textContent === 'Search or enter address'"""
    )


ACTION_ROWS = """
return [...gURLBar.panel.querySelectorAll(".urlbarView-action-btn")]
  .filter(button => button.checkVisibility())
  .map(button => button.dataset.action);
"""


@pytest.mark.parametrize(
    ("words", "action"),
    [
        ("scree", "screenshot"),
        ("clear hist", "clear"),
        ("history", "history"),
        ("dark", "theme"),
        ("incognito", "private"),
    ],
)
def test_plain_words_offer_an_action(
    browser: BrowserWindow, words: str, action: str
) -> None:
    browser.press("l", "Meta")
    browser.run("gURLBar.search(arguments[0])", words)
    browser.wait_until(lambda: browser.run(ACTION_ROWS) == [action])
    assert browser.run("return gURLBar.view.selectedRowIndex") == 0
    browser.press("ArrowDown")
    assert (
        browser.run("return gURLBar.view.selectedElement.dataset.action")
        == action
    )
    browser.press("Escape")
    browser.press("Escape")


def test_no_symbol_opens_a_list_of_commands(browser: BrowserWindow) -> None:
    browser.press("l", "Meta")
    browser.run("gURLBar.search('> ')")
    browser.wait_until("return gURLBar.view.isOpen")
    assert browser.run("return gURLBar.searchMode") is None
    browser.wait_until(lambda: browser.run(ACTION_ROWS) == [])
    browser.press("Escape")
    browser.press("Escape")


def test_new_tab_never_flashes_the_box(browser: BrowserWindow) -> None:
    browser.run(WATCH)
    browser.press("t", "Meta")
    browser.wait_until(WAITS_IN_PAGE)
    browser.run("gBrowser.selectedTab = gBrowser.tabs[0]")
    browser.run("gBrowser.selectedTab = gBrowser.tabs[3]")
    browser.wait_until(WAITS_IN_PAGE)
    assert browser.run(STOP_WATCHING) == []


def test_home_never_flashes_the_box(browser: BrowserWindow) -> None:
    browser.run(WATCH)
    browser.run("BrowserCommands.home()")
    browser.wait_until(WAITS_IN_PAGE.replace("about:newtab", "about:home"))
    assert browser.run(STOP_WATCHING) == []


def test_typing_on_a_new_tab_opens_the_box(browser: BrowserWindow) -> None:
    browser.press("t", "Meta")
    browser.wait_until(WAITS_IN_PAGE)
    browser.press("z")
    browser.wait_until(IS_BOX_OPEN)
    assert browser.run("return gURLBar.value") == "z"


def test_leaving_an_unused_new_tab_forgets_the_hidden_focus(
    browser: BrowserWindow,
) -> None:
    browser.press("t", "Meta")
    browser.run("gBrowser.selectedTab = gBrowser.tabs[0]")
    browser.press("l", "Meta")
    browser.wait_until(IS_BOX_OPEN)


def test_an_emptied_box_stays_closed_after_coming_back(
    browser: BrowserWindow,
) -> None:
    browser.press("t", "Meta")
    browser.wait_until(WAITS_IN_PAGE)
    browser.press("z")
    browser.wait_until(IS_BOX_OPEN)
    browser.press("Backspace")
    browser.wait_until("return gURLBar.value === ''")
    browser.leave_and_return()
    browser.wait_until(WAITS_IN_PAGE)

    browser.press("y")
    browser.wait_until(IS_BOX_OPEN)
    assert browser.run("return gURLBar.value") == "y"


VISIT = """
await PlacesUtils.history.clear();
await PlacesUtils.history.insertMany(arguments[0].map((url, index) => ({
  url,
  title: url.split("/").at(-1),
  visits: [{ date: new Date(Date.now() - (index + 1) * 60000) }],
})));
"""
SHOWN_ADDRESSES = """
return [...gURLBar.panel.querySelectorAll(".urlbarView-row")]
  .filter(row => row.checkVisibility() && row.result?.payload.url)
  .map(row => row.result.payload.url);
"""


def test_an_empty_box_shows_only_recent_sites(browser: BrowserWindow) -> None:
    browser.run_async(
        VISIT,
        [
            "https://garden.example/roses",
            "https://garden.example/tulips",
            "https://library.example/books",
        ],
    )
    browser.press("l", "Meta")
    browser.wait_until(
        lambda: browser.run(SHOWN_ADDRESSES)
        == ["https://garden.example/roses", "https://library.example/books"]
    )
    browser.press("Escape")
    browser.run_async("await PlacesUtils.history.clear()")
    browser.press("l", "Meta")
    browser.wait_until(lambda: browser.run(SHOWN_ADDRESSES) == [])
    browser.press("Escape")


BOX_STATES = """
return gURLBar.getAttributeNames()
  .filter(name => /^(focused|open|meliodas-)/.test(name));
"""


def test_results_stay_while_the_box_fades(browser: BrowserWindow) -> None:
    browser.run_async(VISIT, ["https://library.example/books"])
    browser.press("l", "Meta")
    browser.wait_until(lambda: len(browser.run(SHOWN_ADDRESSES)) == 1)
    browser.press("Escape")
    assert "meliodas-closing" in browser.run(BOX_STATES)
    assert len(browser.run(SHOWN_ADDRESSES)) == 1
    browser.wait_until(lambda: browser.run(BOX_STATES) == [])


def test_a_removed_page_leaves_the_history(browser: BrowserWindow) -> None:
    browser.run_async(VISIT, ["https://garden.example/roses"])
    browser.press("l", "Meta")
    browser.wait_until(
        lambda: browser.run(SHOWN_ADDRESSES)
        == ["https://garden.example/roses"]
    )
    browser.press("ArrowDown")
    browser.press("Delete", "Shift")
    browser.wait_until(
        lambda: browser.run_async(
            "return !(await PlacesUtils.history.hasVisits(arguments[0]))",
            "https://garden.example/roses",
        )
    )
    browser.press("Escape")
    browser.run_async(VISIT, ["https://library.example/books"])
    browser.mouse_press("#meliodas-site-open")
    browser.wait_until(
        lambda: browser.run(SHOWN_ADDRESSES)
        == ["https://library.example/books"]
    )
    browser.press("Escape")


def test_the_page_in_front_is_not_suggested(browser: BrowserWindow) -> None:
    browser.run_async(
        VISIT, ["https://garden.example/roses", "https://library.example/books"]
    )
    shown = browser.run_async(
        """const { recentSites } = ChromeUtils.importESModule(
          "moz-src:///browser/components/meliodaslook/RecentSites.sys.mjs");
        const sites = await recentSites(10, arguments[0]);
        return sites.map(site => site.url);""",
        "https://garden.example/roses#thorns",
    )
    assert shown == ["https://library.example/books"]


IS_PAGE_FADED = """
const greeting = document.getElementById("meliodas-new-tab-top");
return !!greeting && getComputedStyle(greeting).visibility === "hidden";
"""
PRESS_QUICKLY = """
for (let count = 0; count < 12; count++) {
  document.getElementById("meliodas-site-open").click();
  await new Promise(resolve => setTimeout(resolve, count * 8));
  gURLBar.view.close();
  gBrowser.selectedBrowser.focus();
  await new Promise(resolve => setTimeout(resolve, count * 6));
}
"""


def open_new_tab(browser: BrowserWindow) -> None:
    browser.press("t", "Meta")
    browser.wait_until(WAITS_IN_PAGE)
    browser.follow_selected_tab()


def test_the_bar_opens_the_popup_on_a_new_tab(browser: BrowserWindow) -> None:
    open_new_tab(browser)
    browser.mouse_press("#meliodas-site-open")
    browser.wait_until("return gURLBar.hasAttribute('meliodas-in-popup')")
    browser.wait_until(lambda: browser.run_in_page(IS_PAGE_FADED))
    browser.press("Escape")
    browser.wait_until(lambda: browser.run(BOX_STATES) == [])
    browser.wait_until(lambda: not browser.run_in_page(IS_PAGE_FADED))


def test_a_faded_page_comes_back_after_switching_tabs(
    browser: BrowserWindow,
) -> None:
    open_new_tab(browser)
    browser.mouse_press("#meliodas-site-open")
    browser.wait_until(lambda: browser.run_in_page(IS_PAGE_FADED))
    browser.run("gBrowser.selectedTab = gBrowser.tabs[0]")
    browser.wait_until(lambda: browser.run(BOX_STATES) == [])
    browser.run("gBrowser.selectedTab = gBrowser.tabs.at(-1)")
    browser.wait_until(lambda: not browser.run_in_page(IS_PAGE_FADED))


@pytest.mark.parametrize("opens", ["popup", "field"])
def test_quick_clicks_leave_nothing_behind(
    browser: BrowserWindow, opens: str
) -> None:
    browser.set_preference_map({"meliodas.address.opens": opens})
    open_new_tab(browser)
    browser.run_async(PRESS_QUICKLY)
    browser.wait_until(lambda: browser.run(BOX_STATES) == [])
    browser.wait_until(lambda: not browser.run_in_page(IS_PAGE_FADED))
    browser.set_preference_map({"meliodas.address.opens": "popup"})


def test_the_box_closes_when_another_window_takes_over(
    browser: BrowserWindow,
) -> None:
    browser.press("l", "Meta")
    browser.wait_until(IS_BOX_OPEN)
    browser.leave_and_return()
    browser.wait_until(lambda: browser.run(BOX_STATES) == [])


DROP = """
const [selector, type, text] = arguments;
const target = document.querySelector(selector);
const dataTransfer = new DataTransfer();
dataTransfer.setData(type, text);
const event = kind => new DragEvent(kind, {
  bubbles: true, cancelable: true, dataTransfer, view: window });
const canDrop = !target.dispatchEvent(event("dragover"));
target.dispatchEvent(event("drop"));
return canDrop;
"""


@pytest.mark.parametrize("target", ["#meliodas-site-open", "#urlbar"])
def test_a_dropped_link_opens(browser: BrowserWindow, target: str) -> None:
    link = "http://dropped.test/page"
    browser.set_preferences(network__dns__localDomains="dropped.test")
    assert browser.run(DROP, target, "text/x-moz-url", f"{link}\nTitle")
    browser.wait_until(
        "return gBrowser.selectedBrowser.currentURI.spec === arguments[0]"
        " || gBrowser.selectedBrowser.browsingContext"
        ".mostRecentLoadingSessionHistoryEntry?.URI.spec === arguments[0]",
        link,
    )


def test_dropped_words_are_searched(browser: BrowserWindow) -> None:
    assert browser.run(
        DROP, "#meliodas-site-open", "text/plain", "night trains"
    )
    browser.wait_until(
        "return /night.*trains/.test(gBrowser.currentURI.spec)", seconds=15
    )


def test_dropped_code_is_not_run(browser: BrowserWindow) -> None:
    before = browser.run("return gBrowser.currentURI.spec")
    browser.run(
        DROP, "#meliodas-site-open", "text/plain", "javascript:alert(1)"
    )
    assert browser.run("return gURLBar.value") != "javascript:alert(1)"
    assert browser.run("return gBrowser.currentURI.spec") == before


def test_a_blank_tab_is_not_loading(browser: BrowserWindow) -> None:
    browser.run(
        """gBrowser.selectedTab = gBrowser.addTab("about:blank", {
          triggeringPrincipal:
            Services.scriptSecurityManager.getSystemPrincipal() });"""
    )
    browser.wait_until(
        """return !document.getElementById("meliodas-reload")
          .dataset.loading;"""
    )


def test_the_only_icon_of_a_closed_bar_opens_the_address(
    browser: BrowserWindow,
) -> None:
    browser.set_preference_map(
        {
            "sidebar.verticalTabs": True,
            "meliodas.sidebar.shows": "peek",
            "meliodas.sidebar.peekButton": "icons",
        }
    )
    browser.wait_until(
        """return document.documentElement
          .getAttribute("meliodas-sidebar-state") === "closed";"""
    )
    browser.click("trust-icon-container")
    browser.wait_until("return gURLBar.focused")
    assert browser.run(
        "return document.getElementById('trustpanel-popup')?.state !== 'open'"
    )
    browser.run(
        """gURLBar.view.close();
        for (const name of ["sidebar.verticalTabs", "meliodas.sidebar.shows",
          "meliodas.sidebar.peekButton"]) {
          Services.prefs.clearUserPref(name);
        }"""
    )
