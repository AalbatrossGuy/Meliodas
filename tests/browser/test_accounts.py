import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

PASSWORD = "correct-horse-battery-made-up"
LOGIN = """<!doctype html><title>Sign in</title>
<form method="post" action="/session">
  <input id="mail" name="mail" type="email">
  <input id="password" name="password" type="password">
  <button id="go">Sign in</button>
</form>"""
ACCOUNTS = """
const { Accounts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasaccounts/Accounts.sys.mjs");
await Accounts.init();
return Accounts.list().map(
  account => [account.site, account.accountName, account.method]);
"""
PENDING = """
const { SignInAttempts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasaccounts/SignInAttempts.sys.mjs");
return SignInAttempts.pending.size;
"""


def session(sent: bytes) -> Answer:
    if PASSWORD.encode() not in sent:
        return Answer(LOGIN)
    cookie = ("Set-Cookie", "session=made-up; Path=/; HttpOnly")
    return Answer("", status=303, headers=(cookie, ("Location", "/home")))


@pytest.fixture(autouse=True)
def login_page(browser: BrowserWindow, site: LocalSite) -> None:
    browser.close_other_tabs()
    browser.set_preference_map({
        "network.dns.localDomains":
            (
            "library.test,bakery.test,private-club.test,florist.test"
        ),
        "dom.security.https_first_schemeless": False,
        "security.warn_submit_secure_to_insecure": False,
    })
    site.pages.update({"/": LOGIN, "/session": session})


def sign_in(
    browser: BrowserWindow, site: LocalSite, host: str, password: str
) -> None:
    browser.open(f"http://{host}:{site.port}/")
    browser.type_in_page("mail", f"reader@{host}")
    browser.type_in_page("password", password)
    browser.click_in_page("go")
    browser.wait_until(lambda: "/session" in site.paths())


def recorded(browser: BrowserWindow) -> list[list[str]]:
    return browser.run_async(ACCOUNTS)


def wait_for_account(browser: BrowserWindow, host: str) -> None:
    expected = [host, f"reader@{host}", "password"]
    browser.wait_until(lambda: expected in recorded(browser), seconds=15)


def test_a_sign_in_is_listed_and_stored_encrypted(
    browser: BrowserWindow, site: LocalSite
) -> None:
    sign_in(browser, site, "library.test", PASSWORD)
    wait_for_account(browser, "library.test")

    stored = browser.profile_folder() / "meliodas-accounts.json"
    browser.wait_until(stored.exists)
    assert b"library.test" not in stored.read_bytes()
    assert PASSWORD.encode() not in stored.read_bytes()

    browser.open("about:meliodas-accounts")
    browser.wait_until(lambda: browser.run_in_page(
        "return document.body.textContent.includes('reader@library.test')"
    ))


def test_private_and_failed_sign_ins_are_not_listed(
    browser: BrowserWindow, site: LocalSite
) -> None:
    with browser.private_window():
        sign_in(browser, site, "private-club.test", PASSWORD)
    site.requests.clear()
    sign_in(browser, site, "bakery.test", "wrong-password")
    browser.run("gBrowser.selectedTab = gBrowser.addTrustedTab('about:blank')")
    browser.follow_selected_tab()
    site.requests.clear()
    sign_in(browser, site, "florist.test", PASSWORD)
    wait_for_account(browser, "florist.test")
    browser.wait_until(lambda: browser.run_async(PENDING) == 0, seconds=15)

    listed = {row[0] for row in recorded(browser)}
    assert listed >= {"florist.test"}
    assert not listed & {"private-club.test", "bakery.test"}
