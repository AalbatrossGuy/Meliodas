from collections.abc import Iterator

import pytest
from browser_window import BrowserWindow

CHOICES = {"light": "morning-mist", "dark": "carbon"}
COUNTS = {"light": 15, "dark": 17}
OFFERED = """
return Object.fromEntries(["light", "dark"].map(side => [side,
  [...document.querySelectorAll(
    `#meliodasColors-${side} moz-visual-picker-item`
  )].map(({ value }) => value)]));
"""
LOWEST_CONTRAST = """
const [side, ids] = arguments;
const canvas = new OffscreenCanvas(1, 1);
const pen = canvas.getContext("2d", { willReadFrequently: true });
const sample = document.createElementNS(
  "http://www.w3.org/1999/xhtml", "span");
document.documentElement.append(sample);
sample.style.colorScheme = side;
const luminance = name => {
  sample.style.color = `var(--meliodas-${name})`;
  pen.fillStyle = getComputedStyle(sample).color;
  pen.fillRect(0, 0, 1, 1);
  const [red, green, blue] = [...pen.getImageData(0, 0, 1, 1).data]
    .map(part => part / 255)
    .map(part => (part <= 0.04045
      ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (first, second) => {
  const [dark, light] = [luminance(first), luminance(second)]
    .sort((one, two) => one - two);
  return (light + 0.05) / (dark + 0.05);
};
const pairs = [["text", "active-tab"], ["muted", "page"],
  ["muted", "surface"], ["muted", "frame"], ["muted", "group"],
  ["muted", "sunken"], ["accent", "active-card"], ["accent", "page"],
  ["accent", "surface"], ["on-accent", "accent"],
  ["on-accent", "accent-hover"], ["warning", "surface"],
  ["danger", "surface"]];
const pref = `meliodas.colors.${side}`;
const lowest = {};
const accents = new Set();
for (const id of ids) {
  Services.prefs.setStringPref(pref, id);
  await new Promise(resolve => requestAnimationFrame(resolve));
  lowest[id] = Math.min(...pairs.map(pair => contrast(...pair)));
  accents.add(getComputedStyle(document.documentElement)
    .getPropertyValue(`--${side}-accent`));
}
Services.prefs.clearUserPref(pref);
sample.remove();
return [lowest, accents.size];
"""
ICONS_WITHOUT_COLOUR = """
for (let frame = 0; frame < 3; frame++) {
  await new Promise(resolve => requestAnimationFrame(resolve));
}
const root = getComputedStyle(document.documentElement);
const blank = [...root].filter(name =>
  name.startsWith("--meliodas-") && !root.getPropertyValue(name).trim());
const plain = document.createElementNS(
  "http://www.w3.org/1999/xhtml", "span");
plain.style.color = "var(--meliodas-text)";
document.documentElement.append(plain);
const { color } = getComputedStyle(plain);
plain.remove();
const buttons = document.querySelectorAll(
  "#nav-bar .toolbarbutton-1:not([hidden], [disabled])");
return [...blank, ...[...buttons]
  .filter(button => getComputedStyle(button).fill !== color)
  .map(({ id }) => id)];
"""
ACCENT_OF_PAGE = """
return getComputedStyle(document.documentElement)
  .getPropertyValue("--light-accent");
"""


@pytest.fixture(autouse=True)
def usual_colours_afterwards(browser: BrowserWindow) -> Iterator[None]:
    browser.close_other_tabs()
    browser.follow_selected_tab()
    yield
    for side in CHOICES:
        browser.run(
            "Services.prefs.clearUserPref(arguments[0])",
            f"meliodas.colors.{side}",
        )


def offered(browser: BrowserWindow) -> dict[str, list[str]]:
    browser.open("about:preferences#appearance")
    return browser.wait_until(
        lambda: (found := browser.run_in_page(OFFERED))["dark"] and found
    )


def test_the_usual_colours_are_mist_and_carbon(browser: BrowserWindow) -> None:
    for side, palette in CHOICES.items():
        assert browser.run(
            "return Services.prefs.getDefaultBranch('')"
            ".getStringPref(arguments[0])",
            f"meliodas.colors.{side}",
        ) == palette


def test_every_palette_is_readable(browser: BrowserWindow) -> None:
    for side, ids in offered(browser).items():
        assert len(ids) == COUNTS[side]
        assert CHOICES[side] in ids
        lowest, accents = browser.run_async(LOWEST_CONTRAST, side, ids)
        assert accents == COUNTS[side]
        assert {name for name, ratio in lowest.items() if ratio < 4.5} == set()


@pytest.mark.parametrize(
    "page",
    [
        "preferences",
        "meliodas-sync",
        "meliodas-editor",
        "newtab",
        "protections",
    ],
)
def test_pages_follow_the_chosen_palette(
    browser: BrowserWindow, page: str
) -> None:
    browser.open(f"about:{page}")
    usual = browser.wait_until(lambda: browser.run_in_page(ACCENT_OF_PAGE))
    browser.set_preference_map({"meliodas.colors.light": "almond"})
    browser.wait_until(lambda: browser.run_in_page(ACCENT_OF_PAGE) != usual)


def test_choosing_in_settings_changes_the_window(
    browser: BrowserWindow,
) -> None:
    offered(browser)
    usual = browser.run(ACCENT_OF_PAGE)
    browser.run_in_page(
        "[...document.querySelectorAll("
        "'#meliodasColors-light moz-visual-picker-item')]"
        ".find(({ value }) => value === 'linen').click()"
    )
    browser.wait_until(lambda: browser.run(ACCENT_OF_PAGE) != usual)
    assert browser.run(
        "return Services.prefs.getStringPref('meliodas.colors.light')"
    ) == "linen"


@pytest.mark.parametrize("side", ["light", "dark"])
@pytest.mark.parametrize("is_vertical", [False, True])
@pytest.mark.parametrize("has_glass", [False, True])
def test_toolbar_icons_have_the_colour_of_the_text(
    browser: BrowserWindow, side: str, is_vertical: bool, has_glass: bool
) -> None:
    is_dark = side == "dark"
    browser.set_preference_map(
        {
            "layout.css.prefers-color-scheme.content-override": int(
                not is_dark
            ),
            "sidebar.verticalTabs": is_vertical,
            "meliodas.sidebar.glass": has_glass,
        }
    )
    browser.wait_until(
        "return matchMedia('(prefers-color-scheme: dark)').matches"
        f" === {str(is_dark).lower()}"
    )
    try:
        assert browser.run_async(ICONS_WITHOUT_COLOUR) == []
    finally:
        browser.set_preference_map(
            {
                "layout.css.prefers-color-scheme.content-override": 2,
                "sidebar.verticalTabs": False,
                "meliodas.sidebar.glass": True,
            }
        )
