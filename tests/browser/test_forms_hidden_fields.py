import time

import pytest
from browser_window import BrowserWindow
from forms_page import FormsPage
from local_sites import LocalSite
from marionette_driver.by import By

SEND = "<button id=send>Send</button>"
HIDDEN = (
    "<form method=post action=/sent>"
    "<div id=section><label for=age>Your age</label>"
    "<input id=age name=age required style='display: none'></div>"
    f"{SEND}</form>"
)


@pytest.fixture
def forms(browser: BrowserWindow, site: LocalSite) -> FormsPage:
    page = FormsPage(browser, site)
    page.reset()
    return page


def posted(forms: FormsPage) -> bool:
    return any(method == "POST" for method, _, _ in forms.site.requests)


def assert_no_note(forms: FormsPage) -> None:
    time.sleep(0.7)
    assert forms.note("hidden-field") is None


def test_names_the_hidden_field(forms: FormsPage) -> None:
    forms.open(HIDDEN)
    forms.click("send")
    note = forms.wait_for_note("hidden-field")
    assert "A required field is hidden: “Your age”." in note
    assert not posted(forms)
    forms.press_note_button("hidden-field", "Show where")
    forms.browser.wait_until(
        lambda: forms.browser.run_in_page(
            "return document.getElementById('section').style.outlineStyle"
        )
        == "solid"
    )
    assert forms.browser.own_errors() == []


def test_word_from_the_page_is_cut_and_stripped(forms: FormsPage) -> None:
    name = "Urgent”! <b>call</b> {now} «" + "x" * 80
    field = f"<input required hidden aria-label='{name}'>"
    forms.open(f"<form>{field}{SEND}</form>")
    forms.click("send")
    note = forms.wait_for_note("hidden-field")
    shown = note.split("“")[1].split("”")[0]
    assert len(shown) <= 40
    assert not set("<>{}«”") & set(shown)


def test_robot_check_has_its_own_words(forms: FormsPage) -> None:
    forms.open(
        "<form><div><textarea name=g-recaptcha-response required "
        f"style='display: none'></textarea></div>{SEND}</form>"
    )
    forms.click("send")
    note = forms.wait_for_note("hidden-field")
    assert "Finish the “I’m not a robot” check first." in note


@pytest.mark.parametrize(
    "fields",
    [
        "<input required>",
        "<input required><input required style='display: none'>",
    ],
)
def test_visible_invalid_field_needs_no_note(
    forms: FormsPage, fields: str
) -> None:
    forms.open(f"<form>{fields}{SEND}</form>")
    forms.click("send")
    assert_no_note(forms)


def test_valid_form_is_sent(forms: FormsPage) -> None:
    forms.open(f"<form method=post action=/sent><input name=a>{SEND}</form>")
    forms.click("send")
    forms.browser.wait_until(lambda: posted(forms))
    assert_no_note(forms)


def test_page_cannot_raise_the_note_itself(forms: FormsPage) -> None:
    forms.open(
        HIDDEN.replace("<form ", "<form id=form ")
        + "<script>setTimeout(() => form.requestSubmit(), 100)</script>"
    )
    assert_no_note(forms)


def test_one_note_for_each_page_load(forms: FormsPage) -> None:
    forms.open(HIDDEN + HIDDEN.replace("id=send", "id=again"))
    forms.click("send")
    forms.wait_for_note("hidden-field")
    forms.browser.run(
        "gBrowser.getNotificationBox().removeAllNotifications(true)"
    )
    forms.click("again")
    assert_no_note(forms)


def test_switched_off(forms: FormsPage) -> None:
    forms.browser.set_preferences(meliodas__forms__whyWontSend=False)
    try:
        forms.open(HIDDEN)
        forms.click("send")
        assert_no_note(forms)
    finally:
        forms.browser.set_preferences(meliodas__forms__whyWontSend=True)


def test_frames_share_one_note_for_the_page(forms: FormsPage) -> None:
    forms.site.pages["/inner"] = f"<!doctype html>{HIDDEN}"
    forms.open("<iframe id=one src=/inner></iframe>" + HIDDEN)
    forms.click("send")
    forms.wait_for_note("hidden-field")
    forms.browser.run(
        "gBrowser.getNotificationBox().removeAllNotifications(true)"
    )
    marionette = forms.browser.marionette
    frame = forms.element("one")
    marionette.switch_to_frame(frame)
    try:
        marionette.find_element(By.ID, "send").click()
    finally:
        marionette.switch_to_parent_frame()
        marionette.set_context("chrome")
    assert_no_note(forms)
