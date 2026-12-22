import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

MODULES = "moz-src:///browser/components"
COUNT_HOSTILE_CLICK = f"""
const {{ SearchTuning }} = ChromeUtils.importESModule(
  "{MODULES}/meliodassearch/SearchTuning.sys.mjs");
const {{ SearchCounts }} = ChromeUtils.importESModule(
  "{MODULES}/meliodassearch/SearchCounts.sys.mjs");
await SearchCounts.init();
SearchCounts.forgetLearned();
const many = Array.from({{ length: 500 }}, (_, index) => `site${{index}}.test`);
SearchTuning.clicked(
  {{ site: "wanted.test", position: 5,
    skipped: ["__proto__", "constructor", 7, ...many] }},
  "http://search.test/?q=kettle");
SearchTuning.clicked(
  {{ site: "__proto__", position: 5, skipped: [] }}, "http://search.test/");
const [today] = Object.values(SearchCounts.file.data.days);
return {{
  counted: Object.keys(today).length,
  reached: today["wanted.test"].reach,
  odd: Object.hasOwn(today, "constructor"),
}};
"""
FORGED_AND_HONEST_SIGN_IN = f"""
const {{ ProviderSignIns }} = ChromeUtils.importESModule(
  "{MODULES}/meliodasaccounts/ProviderSignIns.sys.mjs");
const {{ Accounts }} = ChromeUtils.importESModule(
  "{MODULES}/meliodasaccounts/Accounts.sys.mjs");
await Accounts.init();
const tab = gBrowser.selectedBrowser.browsingContext;
const signIn = (site, startedBy) => {{
  const back = encodeURIComponent(`http://${{site}}/back`);
  ProviderSignIns.visited(
    tab,
    new URL(`http://provider.test/auth?client_id=1&redirect_uri=${{back}}`),
    {{ method: "GET", cameFrom: [startedBy, site], startedBy }});
  ProviderSignIns.visited(
    tab, new URL(`http://${{site}}/back?code=1`),
    {{ method: "GET", cameFrom: ["provider.test"],
      startedBy: "provider.test" }});
}};
signIn("victim.test", "evil.test");
signIn("honest.test", "honest.test");
await new Promise(resolve => setTimeout(resolve, 400));
const sites = Accounts.list().map(account => account.site);
return [sites.includes("victim.test"), sites.includes("honest.test")];
"""
APPLY_PARKED_SIGN_IN = f"""
const {{ ParkedSignIn }} = ChromeUtils.importESModule(
  "{MODULES}/meliodasparking/ParkedSignIn.sys.mjs");
const cookie = host => ({{
  host, path: "/", name: "session", value: "made-up", isSecure: false,
  isHttpOnly: true, isSession: false, expiry: Date.now() + 86400000,
  sameSite: Ci.nsICookie.SAMESITE_LAX, schemeMap: Ci.nsICookie.SCHEME_HTTP,
  isPartitioned: false, partitionKey: "",
}});
const isComplete = await ParkedSignIn.apply(gBrowser.selectedBrowser, {{
  address: "http://shop.test/",
  cookies: [cookie("shop.test"), cookie("bank.test")],
  localStorage: {{}},
}});
const kept = host => Services.cookies.getCookiesFromHost(host, {{}}).length;
return [isComplete, kept("shop.test"), kept("bank.test")];
"""
PRIVATE_HOSTS = f"""
const {{ SelfAudit }} = ChromeUtils.importESModule(
  "{MODULES}/meliodasaudit/SelfAudit.sys.mjs");
return [...SelfAudit.privateHosts];
"""


@pytest.fixture(scope="module", autouse=True)
def made_up_hosts(browser: BrowserWindow) -> None:
    browser.set_preferences(network__dns__localDomains="shop.test")


def test_hostile_result_page_cannot_flood_or_break_counting(
    browser: BrowserWindow,
) -> None:
    assert browser.run_async(COUNT_HOSTILE_CLICK) == {
        "counted": 21, "reached": 1, "odd": True,
    }


def test_sign_in_started_by_another_site_is_not_recorded(
    browser: BrowserWindow,
) -> None:
    assert browser.run_async(FORGED_AND_HONEST_SIGN_IN) == [False, True]


def test_parked_sign_in_only_sets_cookies_of_its_own_site(
    browser: BrowserWindow,
) -> None:
    assert browser.run_async(APPLY_PARKED_SIGN_IN) == [False, 1, 0]


def test_private_window_hosts_are_forgotten_when_it_closes(
    browser: BrowserWindow, site: LocalSite
) -> None:
    with browser.private_window():
        browser.open(f"http://shop.test:{site.port}/")
        browser.wait_until(lambda: "shop.test" in browser.run(PRIVATE_HOSTS))

    browser.wait_until(lambda: browser.run(PRIVATE_HOSTS) == [])
