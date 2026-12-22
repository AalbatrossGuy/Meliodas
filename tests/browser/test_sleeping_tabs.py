import time

import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

HOST = "sleeping.test"
CHECK_NOW = """
const { SleepingTabs } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassleep/SleepingTabs.sys.mjs");
const unusedMinutes = "meliodas.tabs.sleepAfterMinutes";
const isShown = tab => !tab.selected
  && tab.linkedBrowser.browsingContext?.isActive;
while (gBrowser.tabs.some(isShown)) {
  await new Promise(resolve => setTimeout(resolve, 20));
}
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


@pytest.mark.parametrize("box", [
    "<textarea id=letter></textarea>",
    "<div id=letter contenteditable style='min-height: 40px'></div>",
])
def test_tab_with_typed_text_stays_awake(
    browser: BrowserWindow, site: LocalSite, box: str
) -> None:
    site.pages["/letter"] = titled("Letter", box)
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


def test_answer_to_a_sent_form_stays_awake(
    browser: BrowserWindow, site: LocalSite
) -> None:
    site.pages["/order"] = titled(
        "Order", "<form method=post action=/done><button id=send></form>"
    )
    site.pages["/done"] = titled("Order number 17")
    open_reading_and_news(browser, site)
    browser.open(address(site, "/order"))
    browser.follow_selected_tab()
    browser.click_in_page("send")
    browser.wait_until(
        "return gBrowser.selectedBrowser.contentTitle === 'Order number 17'"
    )
    browser.run(SWITCH_TO, "News")
    assert browser.run_async(CHECK_NOW, 0) == []


def test_text_in_an_editor_frame_keeps_the_tab_awake(
    browser: BrowserWindow, site: LocalSite
) -> None:
    site.pages["/post"] = titled("Post", """<iframe id=editor
      srcdoc="<body contenteditable style='height: 80px'></body>"></iframe>""")
    open_reading_and_news(browser, site)
    browser.open(address(site, "/post"))
    browser.follow_selected_tab()
    browser.run_in_page(
        "document.getElementById('editor').contentDocument.body.focus()"
    )
    browser.press("a")
    browser.wait_until(lambda: browser.run_in_page(
        """return document.getElementById("editor")
          .contentDocument.body.textContent === "a";"""
    ))
    browser.run(SWITCH_TO, "News")
    assert browser.run_async(CHECK_NOW, 0) == []


def test_running_upload_keeps_the_tab_awake(
    browser: BrowserWindow, site: LocalSite
) -> None:
    def slow_answer(_sent: bytes) -> Answer:
        time.sleep(4)
        return Answer("done")

    site.pages["/slow"] = slow_answer
    site.pages["/upload"] = titled("Upload")
    open_reading_and_news(browser, site)
    browser.open(address(site, "/upload"))
    browser.follow_selected_tab()
    browser.run_in_page(
        "fetch('/slow', { method: 'POST', body: 'photo' });"
    )
    browser.run(SWITCH_TO, "News")
    assert browser.run_async(CHECK_NOW, 0) == []


def test_page_is_asked_only_once_whether_it_can_go(
    browser: BrowserWindow, site: LocalSite
) -> None:
    site.pages["/draft"] = titled("Draft", """<button id=start>Start</button>
      <script>
        window.asked = 0;
        window.onbeforeunload = event => {
          window.asked++;
          event.preventDefault();
        };
      </script>""")
    open_reading_and_news(browser, site)
    browser.open(address(site, "/draft"))
    browser.follow_selected_tab()
    browser.click_in_page("start")
    browser.run(SWITCH_TO, "News")
    for _check in range(3):
        assert browser.run_async(CHECK_NOW, 0) == []
    browser.run(SWITCH_TO, "Draft")
    assert browser.run_in_page("return window.asked") <= 1
    browser.run_in_page("window.onbeforeunload = null")


def test_switching_it_off_and_on_works(browser: BrowserWindow) -> None:
    browser.set_preferences(meliodas__tabs__sleep=False)
    browser.set_preferences(meliodas__tabs__sleep=True)
    assert browser.own_errors() == []
