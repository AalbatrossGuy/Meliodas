from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

SITES = ["alpha.test", "bravo.test", "charlie.test", "delta.test"]
BAR = "meliodas-search-suggestion"
RESULT = """<article class="result"><h3>
<a id="{name}" href="http://{site}:{port}/">{name}</a></h3></article>"""
USE_LOCAL_ENGINE = """
const { SearchService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/search/SearchService.sys.mjs");
const engine = await SearchService.addUserEngine(
  { name: "Local search", url: arguments[0] });
await SearchService.setDefault(engine, SearchService.CHANGE_REASON.UNKNOWN);
"""
IS_USUAL_ENGINE_SET = """
return Services.prefs.prefHasUserValue(
  "browser.policies.runOncePerModification.setDefaultPrivateSearchEngine");
"""
MODULES = """
const load = name => ChromeUtils.importESModule(
  `moz-src:///browser/components/meliodassearch/${name}.sys.mjs`)[name];
const SiteRules = load("SiteRules");
const SearchCounts = load("SearchCounts");
await SiteRules.init();
await SearchCounts.init();
"""
ORDER = """
return [...document.querySelectorAll("#urls > article.result")]
  .filter(article => article.checkVisibility())
  .map(article => article.querySelector("a").id);
"""


@pytest.fixture(scope="module")
def engine_site(browser: BrowserWindow) -> Iterator[LocalSite]:
    browser.set_preference_map({
        "network.dns.localDomains": ",".join(["search.test", *SITES]),
        "dom.security.https_first_schemeless": False,
    })
    local_site = LocalSite()
    listed = "".join(
        RESULT.format(
            name=name.split(".")[0], site=name, port=local_site.port
        )
        for name in SITES
    )
    local_site.pages["/search"] = (
        '<!doctype html><meta name="generator" content="searxng/2026.1">'
        f'<title>Results</title><div id="urls">{listed}</div>'
    )
    browser.wait_until(IS_USUAL_ENGINE_SET, seconds=30)
    browser.run_async(
        USE_LOCAL_ENGINE,
        f"http://search.test:{local_site.port}/search?q={{searchTerms}}",
    )
    yield local_site
    local_site.close()


@pytest.fixture(autouse=True)
def results(browser: BrowserWindow, engine_site: LocalSite) -> str:
    browser.close_other_tabs()
    return f"http://search.test:{engine_site.port}/search?q=kettles"


def with_rules(browser: BrowserWindow, body: str, *values: object) -> object:
    return browser.run_async(MODULES + body, *values)


def shown(browser: BrowserWindow) -> list[str]:
    return browser.run_in_page(ORDER)


def set_rules(browser: BrowserWindow, **levels: str) -> None:
    for name in SITES:
        short = name.split(".")[0]
        with_rules(
            browser, "SiteRules.set(arguments[0], arguments[1]);",
            name, levels.get(short, "normal"),
        )


def click_result(browser: BrowserWindow, name: str) -> None:
    browser.click_in_page(name)
    browser.wait_until(
        "return gBrowser.currentURI.host === arguments[0]", f"{name}.test"
    )


def counted(browser: BrowserWindow) -> list[list[str | int]]:
    signals = with_rules(
        browser,
        "return SearchCounts.signals().map(s => [s.site, s.kind, s.count]);",
    )
    assert isinstance(signals, list)
    return signals


def test_your_choices_reorder_and_hide_results(
    browser: BrowserWindow, results: str
) -> None:
    set_rules(browser, charlie="raised", alpha="lowered", bravo="hidden")
    browser.open(results)

    browser.wait_until(
        lambda: shown(browser) == ["charlie", "delta", "alpha"]
    )
    browser.run_in_page("document.querySelector('#urls > button').click()")
    assert shown(browser) == ["charlie", "delta", "alpha", "bravo"]


def test_clicks_are_counted_but_not_in_private_windows(
    browser: BrowserWindow, results: str
) -> None:
    set_rules(browser)
    before = counted(browser)
    with browser.private_window():
        browser.open(results)
        click_result(browser, "delta")
    assert counted(browser) == before

    browser.open(results)
    click_result(browser, "delta")
    browser.wait_until(lambda: ["delta.test", "reach", 1] in counted(browser))
    assert ["alpha.test", "skip", 1] in counted(browser)


def test_learned_suggestion_changes_nothing_until_accepted(
    browser: BrowserWindow, results: str
) -> None:
    set_rules(browser)
    with_rules(
        browser,
        """const day = 24 * 60 * 60 * 1000;
        SearchCounts.file.data.days = {};
        SearchCounts.file.data.lastAsked = "";
        for (const age of [1, 2, 3, 4]) {
          const name = new Date(Date.now() - age * day)
            .toISOString().slice(0, 10);
          SearchCounts.file.data.days[name] = { "delta.test": { skip: 12 } };
        }
        ChromeUtils.importESModule(
          "moz-src:///browser/components/meliodassearch/SearchTuning.sys.mjs")
          .SearchTuning.suggestedAt = 0;""",
    )
    browser.open(results)

    offer = browser.wait_until(lambda: browser.bar(BAR), seconds=12)
    assert "delta.test" in offer["text"]
    level = 'return SiteRules.levelOf("delta.test");'
    assert with_rules(browser, level) == "normal"

    browser.press_bar(BAR, browser.text("meliodasSearch", "search-lower"))
    browser.wait_until(lambda: with_rules(browser, level) == "lowered")


OFFERED_ENGINES = """
const { SearchService } = ChromeUtils.importESModule(
  "moz-src:///toolkit/components/search/SearchService.sys.mjs");
await SearchService.init();
const engines = await SearchService.getEngines();
return Promise.all(engines.map(async engine => ({
  name: engine.name,
  address: engine.getSubmission("blue whale").uri.spec,
  icon: await engine.getIconURL(16),
})));
"""
ADDRESSES = {
    "DuckDuckGo": "https://duckduckgo.com/?q=blue+whale",
    "Google": "https://www.google.com/search?q=blue+whale",
    "Bing": "https://www.bing.com/search?q=blue+whale",
    "Brave Search": "https://search.brave.com/search?q=blue+whale",
    "Startpage": "https://www.startpage.com/sp/search?query=blue+whale",
    "Ecosia": "https://www.ecosia.org/search?q=blue+whale",
    "Qwant": "https://www.qwant.com/?q=blue+whale",
}


@pytest.fixture(scope="module")
def offered_engines(browser: BrowserWindow) -> dict[str, dict[str, str]]:
    offered = browser.run_async(OFFERED_ENGINES)
    return {engine["name"]: engine for engine in offered}


@pytest.mark.parametrize(("name", "address"), ADDRESSES.items())
def test_engine_carries_no_partner_code_and_brings_its_icon(
    offered_engines: dict[str, dict[str, str]], name: str, address: str
) -> None:
    assert offered_engines[name]["address"] == address
    assert offered_engines[name]["icon"].startswith(("blob:", "chrome:"))


def test_no_other_engine_is_added(
    offered_engines: dict[str, dict[str, str]],
) -> None:
    others = set(offered_engines) - {*ADDRESSES, "VargoXNG", "Local search"}
    assert all(name.startswith("Wikipedia") for name in others)
