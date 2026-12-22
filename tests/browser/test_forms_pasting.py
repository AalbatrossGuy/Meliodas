import time

import pytest
from browser_window import BrowserWindow
from forms_page import COPY, FormsPage
from local_sites import LocalSite

PASTED = "abcdefghijklmnopqrstuvwx"
BLOCK = (
    "<script>box.addEventListener('paste', e => e.preventDefault())</script>"
)
FILL = """
const field = document.getElementById("box");
field.value = arguments[0];
field.dispatchEvent(new Event("input", { bubbles: true }));
"""


@pytest.fixture
def forms(browser: BrowserWindow, site: LocalSite) -> FormsPage:
    page = FormsPage(browser, site)
    page.reset()
    return page


def assert_no_note(forms: FormsPage, feature: str) -> None:
    time.sleep(0.7)
    assert forms.note(feature) is None


def test_says_how_much_was_kept(forms: FormsPage) -> None:
    forms.open("<input id=box maxlength=16>")
    forms.paste_into("box", PASTED)
    note = forms.wait_for_note("cut-off")
    assert "Only 16 of 24 characters fit in this box." in note
    assert "password" not in note
    assert forms.browser.own_errors() == []


def test_password_box_adds_a_warning(forms: FormsPage) -> None:
    forms.open("<input id=box type=password maxlength=16>")
    forms.paste_into("box", PASTED)
    note = forms.wait_for_note("cut-off")
    assert "A longer password would be saved wrong." in note


def test_textarea_is_covered(forms: FormsPage) -> None:
    forms.open("<textarea id=box maxlength=10></textarea>")
    forms.paste_into("box", PASTED)
    assert "Only 10 of 24" in forms.wait_for_note("cut-off")


@pytest.mark.parametrize(
    "field, text",
    [
        ("<input id=box maxlength=16>", "short"),
        ("<input id=box>", PASTED),
        ("<input id=box maxlength=5>", PASTED),
        ("<input id=box maxlength=8 autocomplete=one-time-code>", PASTED),
    ],
)
def test_no_cut_off_note(forms: FormsPage, field: str, text: str) -> None:
    forms.open(field)
    forms.paste_into("box", text)
    assert_no_note(forms, "cut-off")


def test_filled_by_script_is_told_on_next_action(forms: FormsPage) -> None:
    forms.open("<input id=box type=password maxlength=16><p id=text>Text</p>")
    forms.browser.run_in_page(FILL, PASTED)
    assert_no_note(forms, "cut-off")
    forms.click("text")
    assert "Only 16 of 24" in forms.wait_for_note("cut-off")


def test_offers_paste_where_blocked(forms: FormsPage) -> None:
    forms.open("<input id=box type=password>" + BLOCK)
    forms.paste_into("box", PASTED)
    note = forms.wait_for_note("paste")
    assert "This site blocks pasting here. Paste anyway?" in note
    assert forms.value_of("box") == ""
    forms.browser.run(COPY, "read on click")
    forms.press_note_button("paste", "Paste anyway")
    forms.browser.wait_until(lambda: forms.value_of("box") == "read on click")
    assert forms.browser.own_errors() == []


def test_paste_anyway_fires_input(forms: FormsPage) -> None:
    forms.open(
        "<textarea id=box></textarea><p id=count></p>" + BLOCK
        + "<script>box.oninput = () => count.textContent = 'seen'</script>"
    )
    forms.paste_into("box", PASTED)
    forms.wait_for_note("paste")
    forms.press_note_button("paste", "Paste anyway")
    forms.browser.wait_until(
        lambda: forms.browser.run_in_page(
            "return document.getElementById('count').textContent"
        )
        == "seen"
    )


@pytest.mark.parametrize(
    "body",
    [
        "<input id=box>",
        "<input id=box autocomplete=one-time-code>" + BLOCK,
        "<input id=box maxlength=1>" + BLOCK,
        "<div id=box contenteditable style='min-height: 2em'></div>" + BLOCK,
        "<input id=box><script>box.addEventListener('paste', event => {"
        "event.preventDefault(); box.value = 'tidied' })</script>",
    ],
)
def test_no_paste_offer(forms: FormsPage, body: str) -> None:
    forms.open(body)
    forms.paste_into("box", PASTED)
    assert_no_note(forms, "paste")


def test_page_cannot_fake_a_paste(forms: FormsPage) -> None:
    forms.open(
        "<input id=box>" + BLOCK + "<script>box.focus();"
        "box.dispatchEvent(new ClipboardEvent('paste', "
        "{ bubbles: true, cancelable: true }))</script>"
    )
    assert_no_note(forms, "paste")


def test_switched_off(forms: FormsPage) -> None:
    forms.browser.set_preferences(
        meliodas__forms__pasteAnyway=False,
        meliodas__forms__cutOffWarning=False,
    )
    try:
        forms.open("<input id=box maxlength=16>")
        forms.paste_into("box", PASTED)
        assert_no_note(forms, "cut-off")
        forms.open("<input id=box>" + BLOCK)
        forms.paste_into("box", PASTED)
        assert_no_note(forms, "paste")
    finally:
        forms.browser.set_preferences(
            meliodas__forms__pasteAnyway=True,
            meliodas__forms__cutOffWarning=True,
        )
