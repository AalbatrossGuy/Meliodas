import base64
import hashlib
from collections.abc import Iterator
from urllib.parse import quote

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

EMAIL = "mira.tester@mailbox.example"
BAR = "meliodas-leak-guard"
LONG_RECORD = f'{{"seen":"{"~?>" * 700}","mail":"{EMAIL}"}}'
DISGUISES = {
    "packed-form": "a=1&data="
    + quote(base64.b64encode(LONG_RECORD.encode()).decode(), safe=""),
    "escaped": "x " * 900 + EMAIL.replace("@", "\\u0040") + " y" * 900,
    "url": quote(EMAIL),
    "base64": base64.b64encode(EMAIL.encode()).decode(),
    "hex": EMAIL.encode().hex(),
    "sha256": hashlib.sha256(EMAIL.encode()).hexdigest(),
}
FORM = """<!doctype html><title>Shop</title>
<form id="form" onsubmit="return false">
  <input id="mail" type="email"><button id="send">Send</button>
</form>"""
SEND = """
const [address, text, done] = arguments;
fetch(address, { method: "POST", mode: "no-cors", body: text }).then(
  () => "arrived", () => "stopped").then(
  outcome => document.documentElement.dataset[done] = outcome);
"""


@pytest.fixture(scope="module", autouse=True)
def made_up_hosts(browser: BrowserWindow) -> None:
    browser.set_preference_map({
        "network.dns.localDomains": (
            "shop.test,tracker.test,partner.test,api.stripe.com"
        ),
        "dom.securecontext.allowlist": "shop.test",
        "network.lna.blocking": False,
        "dom.security.https_first_schemeless": False,
        "network.stricttransportsecurity.preloadlist": False,
    })


@pytest.fixture
def third_party() -> Iterator[LocalSite]:
    local_site = LocalSite()
    yield local_site
    local_site.close()


def open_form(browser: BrowserWindow, site: LocalSite) -> None:
    browser.close_other_tabs()
    site.pages["/"] = FORM
    browser.open(f"http://shop.test:{site.port}/")


def send(browser: BrowserWindow, address: str, text: str, name: str) -> str:
    browser.run_in_page(SEND, address, text, name)
    return browser.wait_until(
        lambda: browser.run_in_page(
            "return document.documentElement.dataset[arguments[0]]", name
        )
    )


def address_on(third_party: LocalSite, path: str) -> str:
    return f"http://tracker.test:{third_party.port}/{path}"


def test_typed_email_does_not_reach_another_company(
    browser: BrowserWindow, site: LocalSite, third_party: LocalSite
) -> None:
    open_form(browser, site)
    browser.type_in_page("mail", EMAIL)

    address = address_on(third_party, "collect")
    assert send(browser, address, "nothing typed", "clean") == "arrived"
    assert send(browser, address, f"e={EMAIL}", "leak") == "stopped"

    assert third_party.received("nothing typed")
    assert not third_party.received(EMAIL)
    question = browser.wait_until(lambda: browser.bar(BAR))
    assert "tracker.test" in question["text"]


@pytest.mark.parametrize("disguise", DISGUISES)
def test_disguised_copies_are_stopped_too(
    browser: BrowserWindow,
    site: LocalSite,
    third_party: LocalSite,
    disguise: str,
) -> None:
    open_form(browser, site)
    browser.type_in_page("mail", EMAIL)
    address = address_on(third_party, "disguised")

    assert send(browser, address, "control", "clean") == "arrived"
    body = f"v={DISGUISES[disguise]}"
    assert send(browser, address, body, "leak") == "stopped"
    assert not third_party.received(DISGUISES[disguise])


def test_own_site_may_receive_what_was_typed(
    browser: BrowserWindow, site: LocalSite
) -> None:
    open_form(browser, site)
    browser.type_in_page("mail", EMAIL)
    address = f"http://shop.test:{site.port}/own"

    assert send(browser, address, f"e={EMAIL}", "own") == "arrived"
    assert site.received(EMAIL)


def test_known_payment_service_may_receive_the_email(
    browser: BrowserWindow, site: LocalSite, third_party: LocalSite
) -> None:
    open_form(browser, site)
    browser.type_in_page("mail", EMAIL)
    payment = f"http://api.stripe.com:{third_party.port}/pay"

    assert send(browser, payment, f"e={EMAIL}", "payment") == "arrived"
    tracker = address_on(third_party, "after")
    assert send(browser, tracker, f"e={EMAIL}", "tracker") == "stopped"
    assert third_party.paths() == ["/pay"]


def test_private_window_is_guarded_too(
    browser: BrowserWindow, site: LocalSite, third_party: LocalSite
) -> None:
    with browser.private_window():
        open_form(browser, site)
        browser.type_in_page("mail", EMAIL)
        address = address_on(third_party, "private")
        assert send(browser, address, "control", "clean") == "arrived"
        assert send(browser, address, f"e={EMAIL}", "leak") == "stopped"
    assert third_party.received("control")
    assert not third_party.received(EMAIL)


def test_allow_here_lets_that_company_through(
    browser: BrowserWindow, site: LocalSite, third_party: LocalSite
) -> None:
    open_form(browser, site)
    browser.type_in_page("mail", EMAIL)
    address = f"http://partner.test:{third_party.port}/allowed"
    assert send(browser, address, f"e={EMAIL}", "first") == "stopped"

    browser.wait_until(lambda: browser.bar(BAR))
    browser.press_bar(
        BAR, browser.text("meliodasLeakGuard", "leak-guard-allow")
    )
    browser.wait_until(
        lambda: browser.run_async(
            """const { SiteExceptions } = ChromeUtils.importESModule(
              "moz-src:///browser/components/meliodasfixer/SiteExceptions.sys.mjs");
            await SiteExceptions.init();
            return SiteExceptions.list().some(fix => fix.kind === "leak");"""
        )
    )

    assert send(browser, address, f"e={EMAIL}", "second") == "arrived"
    assert third_party.received(EMAIL)
