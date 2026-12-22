import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

BAR = "meliodas-handover"
PREPARE = """
const [newOwnerSites] = arguments;
const load = name => ChromeUtils.importESModule(
  `moz-src:///browser/components/${name}.sys.mjs`);
const { RegistryLookup } = load("meliodashandover/RegistryLookup");
const { Accounts } = load("meliodasaccounts/Accounts");
const DAY = 24 * 60 * 60 * 1000;
await RegistryLookup.init();
RegistryLookup.servers = { test: "https://registry.test/" };
window.lookedUp = [];
const lookedUp = window.lookedUp;
RegistryLookup.find = async site => {
  lookedUp.push(site);
  const age = newOwnerSites.includes(site) ? 30 : 4000;
  return { registeredAt: Date.now() - age * DAY, isEnding: false };
};
const firstSignIn = Date.now() - 400 * DAY;
await Accounts.applyRemote(arguments[1].map(site => ({
  site, accountName: "reader", method: "password", provider: "",
  firstSignIn, lastSignIn: firstSignIn, lastVisit: firstSignIn,
  addedAt: firstSignIn,
})));
for (const site of arguments[1]) {
  Services.perms.addFromPrincipal(
    Services.scriptSecurityManager.createContentPrincipalFromOrigin(
      `http://${site}`), "geo", Services.perms.ALLOW_ACTION);
}
"""
LOCATION_PERMISSION = """
return Services.perms.testExactPermissionFromPrincipal(
  Services.scriptSecurityManager.createContentPrincipalFromOrigin(
    arguments[0]), "geo") === Services.perms.ALLOW_ACTION;
"""
SITES = ["sold.test", "steady.test", "private-sold.test", "later.test"]


@pytest.fixture(scope="module", autouse=True)
def known_sites(browser: BrowserWindow) -> None:
    browser.set_preferences(network__dns__localDomains=",".join(SITES))
    browser.run_async(PREPARE, ["sold.test", "private-sold.test"], SITES)


@pytest.fixture(autouse=True)
def one_tab(browser: BrowserWindow) -> None:
    browser.close_other_tabs()


def allows_location(browser: BrowserWindow, site: str) -> bool:
    return browser.run(LOCATION_PERMISSION, f"http://{site}")


def test_new_owner_pauses_trust_and_trusting_restores_it(
    browser: BrowserWindow, site: LocalSite
) -> None:
    browser.open(f"http://sold.test:{site.port}/")

    warning = browser.wait_until(lambda: browser.bar(BAR))
    assert "sold.test" in warning["text"]
    assert not allows_location(browser, "sold.test")

    browser.press_bar(
        BAR, browser.text("meliodasHandover", "handover-trust")
    )
    browser.wait_until(lambda: allows_location(browser, "sold.test"))


def test_same_owner_is_left_alone(
    browser: BrowserWindow, site: LocalSite
) -> None:
    browser.open(f"http://steady.test:{site.port}/")
    browser.wait_until("return window.lookedUp.includes('steady.test')")

    assert browser.bar(BAR) is None
    assert allows_location(browser, "steady.test")


def test_private_visit_looks_nothing_up(
    browser: BrowserWindow, site: LocalSite
) -> None:
    with browser.private_window():
        browser.open(f"http://private-sold.test:{site.port}/")
        assert browser.bar(BAR) is None
    browser.open(f"http://later.test:{site.port}/")
    browser.wait_until("return window.lookedUp.includes('later.test')")

    assert not browser.run(
        "return window.lookedUp.includes('private-sold.test')"
    )
    assert allows_location(browser, "private-sold.test")
