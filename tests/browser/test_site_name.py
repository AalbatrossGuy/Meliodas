import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite

HOSTS = (
    "www.shop.test",
    "shop.test",
    "wrong.test",
    "xn--pple-43d.test",
    "bank.example.login.verify.session.update.a-long-name.evil.test",
    "www.go.test",
    "go.test",
)
LOAD_AS_A_WEBSITE = """
gBrowser.selectedBrowser.fixupAndLoadURIString(arguments[0], {
  triggeringPrincipal:
    Services.scriptSecurityManager.createNullPrincipal({}),
});
"""
SHOWN_TITLE = """
const { safeTitle } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaslook/SiteName.sys.mjs");
return safeTitle(arguments[0]);
"""
NAME_IS = """
return document.getElementById("meliodas-site-name-text").textContent
  === arguments[0];
"""


@pytest.fixture(autouse=True)
def made_up_hosts(browser: BrowserWindow) -> None:
    browser.close_other_tabs()
    browser.run("document.getElementById('remote-control-box').hidden = true")
    browser.set_preferences(network__dns__localDomains=",".join(HOSTS))


def visit(browser: BrowserWindow, address: str) -> None:
    browser.follow_selected_tab()
    browser.run(LOAD_AS_A_WEBSITE, address)


def test_plain_site(browser: BrowserWindow, site: LocalSite) -> None:
    visit(browser, f"http://www.go.test:{site.port}/")
    browser.wait_until(NAME_IS, f"go.test:{site.port}")
    browser.wait_until(lambda: browser.is_shown("#trust-label"))


def test_long_names_keep_their_end(
    browser: BrowserWindow, site: LocalSite
) -> None:
    visit(browser, f"http://{HOSTS[4]}:{site.port}/")
    browser.wait_until(NAME_IS, f"{HOSTS[4]}:{site.port}")
    starts_cut, ends_shown = browser.run(
        """const box = id => document.getElementById(id)
          .getBoundingClientRect();
        const outer = box("meliodas-site-name");
        const text = box("meliodas-site-name-text");
        return [text.left < outer.left, Math.abs(text.right - outer.right) < 2];
        """
    )
    assert starts_cut
    assert ends_shown


def test_lookalike_letters_are_not_drawn(
    browser: BrowserWindow, site: LocalSite
) -> None:
    visit(browser, f"http://{HOSTS[3]}:{site.port}/")
    browser.wait_until(NAME_IS, f"{HOSTS[3]}:{site.port}")


def test_broken_certificate_is_marked(
    browser: BrowserWindow, untrusted_site: LocalSite
) -> None:
    port = untrusted_site.port
    visit(browser, f"https://wrong.test:{port}/")
    browser.wait_until(NAME_IS, f"wrong.test:{port}")
    browser.wait_until(
        """return document.getElementById("trust-icon-container")
          .classList.contains("insecure");"""
    )


def test_blank_page_names_the_site_that_wrote_it(
    browser: BrowserWindow, site: LocalSite
) -> None:
    visit(browser, f"http://shop.test:{site.port}/")
    browser.wait_until(NAME_IS, f"shop.test:{site.port}")
    browser.set_preferences(dom__disable_open_during_load=False)
    browser.run_in_page(
        """const blank = window.open("about:blank");
        blank.document.write("<title>bank.example</title>");"""
    )
    browser.wait_until("return gBrowser.tabs.length === 2")
    browser.run("gBrowser.selectedTab = gBrowser.tabs[1]")
    browser.wait_until(NAME_IS, f"shop.test:{site.port}")


def test_blob_pages_name_the_site_that_made_them(
    browser: BrowserWindow, site: LocalSite
) -> None:
    visit(browser, f"http://shop.test:{site.port}/")
    browser.wait_until(NAME_IS, f"shop.test:{site.port}")
    browser.run_in_page(
        """const page = new Blob(["<title>bank.example</title>"],
          { type: "text/html" });
        location.href = URL.createObjectURL(page);"""
    )
    browser.wait_until("return gBrowser.currentURI.schemeIs('blob')")
    browser.wait_until(NAME_IS, f"shop.test:{site.port}")


def test_title_that_poses_as_an_address_is_left_out(
    browser: BrowserWindow, site: LocalSite
) -> None:
    site.pages["/"] = "<title>bank.example</title>"
    browser.set_preferences(meliodas__tabs__layout="list")
    visit(browser, f"http://shop.test:{site.port}/")
    browser.wait_until("return gBrowser.selectedTab.label === 'bank.example'")
    assert browser.text_of("meliodas-site-title") == ""
    browser.set_preferences(meliodas__tabs__layout="row")


@pytest.mark.parametrize("title", [
    "bank.\u200bexample", "bank\u2024example", "bank\u3002example",
    "bank\uff0eexample", "bank.\u2060example", "bank.\u00adexample",
])
def test_disguised_address_in_a_title_is_left_out(
    browser: BrowserWindow, title: str
) -> None:
    assert browser.run(SHOWN_TITLE, title) == ""


def test_title_keeps_its_words_but_not_a_lock(browser: BrowserWindow) -> None:
    assert browser.run(SHOWN_TITLE, "\U0001f512 Kettles") == "Kettles"
    assert browser.run(SHOWN_TITLE, "St. Moritz \u00a9") == "St. Moritz \u00a9"


SHOWN_ICONS = """
return ["meliodas-site-favicon", "meliodas-site-icon"]
  .map(id => document.getElementById(id))
  .filter(icon => icon.checkVisibility())
  .map(icon => icon.src.split("/").at(-1));
"""


@pytest.mark.parametrize(
    ("address", "icon"),
    [
        ("about:preferences", "settings.svg"),
        ("about:addons", "extension.svg"),
        ("about:license", "globe.svg"),
    ],
)
def test_the_tab_list_layout_shows_one_icon(
    browser: BrowserWindow, address: str, icon: str
) -> None:
    browser.set_preference_map({"meliodas.tabs.layout": "list"})
    browser.open(address)
    browser.wait_until(lambda: len(browser.run(SHOWN_ICONS)) == 1)
    assert browser.run(SHOWN_ICONS) == [icon]
    browser.set_preference_map({"meliodas.tabs.layout": "row"})


def test_the_name_comes_before_the_words_in_a_narrow_window(
    browser: BrowserWindow, site: LocalSite
) -> None:
    visit(browser, f"http://go.test:{site.port}/")
    browser.wait_until(NAME_IS, f"go.test:{site.port}")
    size = browser.run("return [outerWidth, outerHeight]")
    browser.run("window.resizeTo(620, 700)")
    browser.wait_until(lambda: not browser.is_shown("#trust-label"))
    assert browser.is_shown("#trust-icon-container")
    browser.wait_until(
        """const name = document.getElementById("meliodas-site-name");
        return name.scrollWidth <= name.clientWidth;"""
    )
    browser.run("window.resizeTo(...arguments)", *size)
