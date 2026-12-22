import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

OWN_REQUEST = """await fetch(arguments[0], { cache: "no-store" });"""
LOGGED = """
const { SelfAudit } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasaudit/SelfAudit.sys.mjs");
return SelfAudit.hosts().map(entry => [entry.host, entry.isFine]);
"""


@pytest.fixture(autouse=True)
def made_up_hosts(browser: BrowserWindow) -> None:
    browser.close_other_tabs()
    browser.set_preferences(
        network__dns__localDomains=(

            "surprise.test,after-visit.test,after-private.test,"
            "visited.test,picture.test,hidden.test"

        )
    )


def logged(browser: BrowserWindow) -> dict[str, bool]:
    return dict(browser.run_async(LOGGED))


def own_request(browser: BrowserWindow, site: LocalSite, host: str) -> None:
    browser.run_async(OWN_REQUEST, f"http://{host}:{site.port}/ping")


def test_browsers_own_unexplained_request_is_listed_and_flagged(
    browser: BrowserWindow, site: LocalSite
) -> None:
    own_request(browser, site, "surprise.test")
    browser.wait_until(lambda: "surprise.test" in logged(browser))
    assert logged(browser)["surprise.test"] is False

    browser.open("about:meliodas-audit")
    browser.wait_until(lambda: browser.run_in_page(
        "return document.getElementById('owners')"
        ".textContent.includes('surprise.test')"
    ))


def test_sites_you_visit_are_not_recorded(
    browser: BrowserWindow, site: LocalSite
) -> None:
    picture = f"http://picture.test:{site.port}/dot.png"
    site.pages["/"] = f"<title>Visit</title><img src='{picture}'>"
    browser.open(f"http://visited.test:{site.port}/")
    browser.wait_until(lambda: "/dot.png" in site.paths())
    own_request(browser, site, "after-visit.test")
    browser.wait_until(lambda: "after-visit.test" in logged(browser))

    hosts = logged(browser)
    assert "visited.test" not in hosts
    assert "picture.test" not in hosts


def test_requests_made_for_private_windows_are_not_recorded(
    browser: BrowserWindow, site: LocalSite
) -> None:
    with browser.private_window():
        browser.run_async(
            """const { requestRecord } = ChromeUtils.importESModule(
              "moz-src:///browser/components/meliodasdownloads/RecordRequest.sys.mjs");
            await requestRecord(arguments[0], { isPrivate: true });""",
            f"http://hidden.test:{site.port}/private",
        )
    own_request(browser, site, "after-private.test")
    browser.wait_until(lambda: "after-private.test" in logged(browser))

    assert "/private" in site.paths()
    assert "hidden.test" not in logged(browser)
