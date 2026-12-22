import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

BAR = "meliodas-site-fixer"
NEEDS_AD_SCRIPT = """<!doctype html><title>Menu</title>
<script src="http://trackertest.org:PORT/menu.js"></script>
<script>document.documentElement.dataset.menu =
  window.menuLoaded ? "shown" : "missing";</script>"""
START = """
const { SiteFixer } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasfixer/SiteFixer.sys.mjs");
SiteFixer.start(gBrowser.selectedTab);
"""
SAVED_FIXES = """
const { SiteExceptions } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasfixer/SiteExceptions.sys.mjs");
await SiteExceptions.init();
return SiteExceptions.list().map(fix => `${fix.origin} ${fix.value}`);
"""


@pytest.fixture(scope="module", autouse=True)
def made_up_hosts(browser: BrowserWindow) -> None:
    browser.set_preference_map({
        "network.dns.localDomains":
            "menu.test,other-menu.test,trackertest.org",
        "network.lna.blocking": False,
        "dom.security.https_first_schemeless": False,
    })


@pytest.fixture(autouse=True)
def menu_page(browser: BrowserWindow, site: LocalSite) -> None:
    browser.close_other_tabs()
    script = Answer("window.menuLoaded = true", content_type="text/javascript",
                    headers=(("Cache-Control", "no-store"),))
    page = Answer(NEEDS_AD_SCRIPT.replace("PORT", str(site.port)),
                  headers=(("Cache-Control", "no-store"),))
    site.pages.update({"/": page, "/menu.js": script})


def menu_on(browser: BrowserWindow) -> str:
    return browser.wait_until(lambda: browser.run_in_page(
        "return document.documentElement.dataset.menu"
    ))


def choices(browser: BrowserWindow) -> dict[str, str]:
    return {
        name: browser.text("meliodasSiteFixer", f"site-fixer-button-{name}")
        for name in ("works", "broken", "keep")
    }


def answer_until_offered(browser: BrowserWindow) -> str:
    label = choices(browser)
    asked = ""

    def step() -> str | None:
        nonlocal asked
        bar = browser.bar(BAR)
        if not bar:
            return None
        if label["keep"] in bar["buttons"]:
            return bar["text"]
        if label["works"] in bar["buttons"] and bar["text"] != asked:
            asked = bar["text"]
            works = menu_on(browser) == "shown"
            browser.press_bar(BAR, label["works" if works else "broken"])
        return None

    return browser.wait_until(step, seconds=40)


def fix_the_page(browser: BrowserWindow) -> str:
    browser.run(START)
    offer = answer_until_offered(browser)
    browser.press_bar(BAR, choices(browser)["keep"])
    browser.wait_until(lambda: browser.bar(BAR) is None)
    return offer


def test_finds_the_blocked_script_and_keeps_it_for_that_site_only(
    browser: BrowserWindow, site: LocalSite
) -> None:
    address = f"http://menu.test:{site.port}/"
    browser.open(address)
    assert menu_on(browser) == "missing"

    offer = fix_the_page(browser)

    assert "trackertest.org" in offer
    saved = browser.wait_until(lambda: browser.run_async(SAVED_FIXES))
    assert all("trackertest.org" in fix for fix in saved)
    assert all(fix.startswith(address.rstrip("/")) for fix in saved)
    browser.open(address)
    assert menu_on(browser) == "shown"
    browser.open(f"http://other-menu.test:{site.port}/")
    assert menu_on(browser) == "missing"


def test_private_window_fix_is_not_saved(
    browser: BrowserWindow, site: LocalSite
) -> None:
    saved_before = browser.run_async(SAVED_FIXES)
    with browser.private_window():
        browser.open(f"http://other-menu.test:{site.port}/")
        assert menu_on(browser) == "missing"
        fix_the_page(browser)
        browser.open(f"http://other-menu.test:{site.port}/")
        assert menu_on(browser) == "shown"

    assert browser.run_async(SAVED_FIXES) == saved_before

