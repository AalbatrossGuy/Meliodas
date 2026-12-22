from browser_window import BrowserWindow
from local_sites import LocalSite

HOST = "sleeping.test"
CHECK_NOW = """
const { SleepingTabs } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassleep/SleepingTabs.sys.mjs");
const unusedMinutes = "meliodas.tabs.sleepAfterMinutes";
Services.prefs.setIntPref(unusedMinutes, arguments[0]);
try {
  await SleepingTabs.check();
} finally {
  Services.prefs.setIntPref(unusedMinutes, 120);
}
return gBrowser.tabs.filter(tab => tab.hasAttribute("pending"))
  .map(tab => tab.label);
"""
SWITCH_TO = """
gBrowser.selectedTab = gBrowser.tabs.find(tab => tab.label === arguments[0]);
"""
ALLOW_NOTIFICATIONS = """
const tab = gBrowser.tabs.find(({ label }) => label === arguments[0]);
Services.perms.addFromPrincipal(tab.linkedBrowser.contentPrincipal,
  "desktop-notification", Services.perms.ALLOW_ACTION);
"""


def address(site: LocalSite, path: str) -> str:
    return f"http://{HOST}:{site.port}{path}"


def titled(title: str, body: str = "") -> str:
    return f"<!doctype html><title>{title}</title>{body}"


def open_reading_and_news(browser: BrowserWindow, site: LocalSite) -> None:
    site.pages["/reading"] = titled("Reading")
    site.pages["/news"] = titled("News")
    browser.set_preferences(network__dns__localDomains=HOST)
    browser.close_other_tabs()
    browser.run("gBrowser.unpinTab(gBrowser.selectedTab)")
    browser.open(address(site, "/reading"), address(site, "/news"))


def test_unused_tab_sleeps_and_wakes(
    browser: BrowserWindow, site: LocalSite
) -> None:
    open_reading_and_news(browser, site)
    assert browser.run_async(CHECK_NOW, 0) == ["News"]
    browser.run(SWITCH_TO, "News")
    browser.wait_until("return !gBrowser.selectedTab.hasAttribute('pending')")
    browser.wait_until(
        "return gBrowser.selectedBrowser.contentTitle === 'News'"
    )
    assert browser.own_errors() == []


def test_recent_tab_stays_awake(
    browser: BrowserWindow, site: LocalSite
) -> None:
    open_reading_and_news(browser, site)
    assert browser.run_async(CHECK_NOW, 120) == []


def test_pinned_tab_stays_awake(
    browser: BrowserWindow, site: LocalSite
) -> None:
    open_reading_and_news(browser, site)
    browser.run("gBrowser.pinTab(gBrowser.tabs.at(-1))")
    assert browser.run_async(CHECK_NOW, 0) == []


def test_tab_with_typed_text_stays_awake(
    browser: BrowserWindow, site: LocalSite
) -> None:
    site.pages["/letter"] = titled("Letter", "<textarea id=letter></textarea>")
    open_reading_and_news(browser, site)
    browser.open(address(site, "/letter"))
    browser.follow_selected_tab()
    browser.type_in_page("letter", "Dear neighbour")
    browser.run(SWITCH_TO, "News")
    assert browser.run_async(CHECK_NOW, 0) == []


def test_tab_with_notifications_stays_awake(
    browser: BrowserWindow, site: LocalSite
) -> None:
    open_reading_and_news(browser, site)
    browser.run(ALLOW_NOTIFICATIONS, "News")
    assert browser.run_async(CHECK_NOW, 0) == []
