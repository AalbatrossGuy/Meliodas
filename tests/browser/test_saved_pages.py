from pathlib import Path

import pytest
from browser_window import BrowserWindow
from local_sites import Answer, LocalSite

MARKER = "quillfeatherzanzibar"
ARTICLE = f"""<!doctype html><title>Beekeeping notes</title>
<article><h1>Beekeeping notes</h1>
<p>The smoker word for this season is {MARKER}. Check the frames weekly
and keep a record of the queen, the brood and the stores.</p></article>"""
STORE = """
const { PageStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/PageStore.sys.mjs");
"""
SAVE = """
const { SavedPages } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/SavedPages.sys.mjs");
await SavedPages.saveCurrent(window);
"""


@pytest.fixture(autouse=True)
def article(browser: BrowserWindow, site: LocalSite) -> str:
    browser.close_other_tabs()
    browser.set_preferences(network__dns__localDomains="bees.test")
    site.pages["/notes"] = Answer(
        ARTICLE, headers=(("Cache-Control", "no-store"),)
    )
    return f"http://bees.test:{site.port}/notes"


def titles_found(browser: BrowserWindow, words: str) -> list[str]:
    return browser.run_async(
        STORE + "return (await PageStore.list(arguments[0]))"
        ".map(page => page.title);",
        words,
    )


def save_page(browser: BrowserWindow, address: str) -> None:
    browser.open(address)
    browser.run_async(SAVE)


def files_containing(folder: Path, text: str) -> list[str]:
    spellings = (text.encode(), text.encode("utf-16-le"))
    return sorted(
        path.name
        for path in folder.rglob("*")
        if path.is_file()
        and any(spelling in path.read_bytes() for spelling in spellings)
    )


def test_saved_page_is_found_by_its_words(
    browser: BrowserWindow, article: str
) -> None:
    save_page(browser, article)

    assert titles_found(browser, MARKER) == ["Beekeeping notes"]
    assert titles_found(browser, "submarine") == []

    browser.open("about:meliodas-pages")
    browser.run_in_page(
        """const search = document.getElementById("search");
        search.value = arguments[0];
        search.dispatchEvent(new Event("input", { bubbles: true }));""",
        MARKER,
    )
    browser.wait_until(lambda: browser.run_in_page(
        "return document.querySelector('#page-list mark')?.textContent"
    ) == MARKER)


def test_private_page_is_not_saved(
    browser: BrowserWindow, article: str
) -> None:
    saved_before = browser.run_async(STORE + "return PageStore.count();")
    with browser.private_window():
        save_page(browser, article)
        browser.wait_until(
            "return Boolean(gBrowser.getNotificationBox().currentNotification)"
        )

    saved_now = browser.run_async(STORE + "return PageStore.count();")
    assert saved_now == saved_before


@pytest.mark.xfail(
    strict=True,
    reason="Saved page title and text are plain SQLite columns and an FTS "
    "index in meliodas-pages.sqlite. The plan says device copies are stored "
    "like history; encryption at rest was asked for in the test brief",
)
def test_saved_text_is_not_readable_on_disk(
    browser: BrowserWindow, article: str
) -> None:
    save_page(browser, article)
    assert titles_found(browser, MARKER)

    readable_in = browser.restart(
        lambda profile: files_containing(profile, MARKER)
    )

    assert readable_in == []
