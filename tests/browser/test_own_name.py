import re

import pytest
from browser_window import BrowserWindow

ORDINARY_PAGES = (
    "about:preferences",
    "about:preferences#privacy",
    "about:preferences#home",
    "about:preferences#search",
    "about:preferences#sync",
    "about:preferences#appearance",
    "about:preferences#downloads",
    "about:preferences#tabsBrowsing",
    "about:preferences#tabLayout",
    "about:preferences#permissionsData",
    "about:preferences#system",
    "about:preferences#ai",
    "about:addons",
    "about:protections",
    "about:newtab",
    "about:privatebrowsing",
    "about:processes",
    "about:profiles",
    "about:meliodas-editor",
    "about:meliodas-sync",
    "about:meliodas-accounts",
    "about:meliodas-pages",
    "about:meliodas-parked",
)
READ_WORDS = """
const words = [];
const attributes = ["label", "title", "tooltiptext", "aria-label",
  "placeholder", "alt", "heading", "description", "message"];
const read = root => {
  for (const element of root.querySelectorAll("*")) {
    if (["script", "style"].includes(element.localName)) {
      continue;
    }
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        words.push(node.data);
      }
    }
    words.push(...attributes.map(name => element.getAttribute(name) ?? ""));
    if (element.shadowRoot) {
      read(element.shadowRoot);
    }
    if (element.localName === "template" && element.content) {
      read(element.content);
    }
  }
};
read(document);
words.push(document.title);
return words.filter(text => /firefox/i.test(text)).map(text => text.trim());
"""
SERVER_NAME = re.compile(r"firefox[\w.-]*\.(mozilla|com|net|org)", re.I)


def test_window_and_menus(browser: BrowserWindow) -> None:
    assert browser.run(READ_WORDS) == []


@pytest.mark.parametrize("address", ORDINARY_PAGES)
def test_page(browser: BrowserWindow, address: str) -> None:
    browser.open(address)
    browser.wait_until("return !gBrowser.selectedTab.hasAttribute('busy')")
    browser.wait_until(
        lambda: isinstance(browser.run_in_page(READ_WORDS), list)
    )
    found = browser.run_in_page(READ_WORDS)
    assert [text for text in found if not SERVER_NAME.search(text)] == []


def test_sites_see_an_ordinary_browser(browser: BrowserWindow) -> None:
    agent = browser.run("return navigator.userAgent")
    assert "Meliodas" not in agent
    assert re.search(r"Gecko/20100101 Firefox/[\d.]+$", agent)
