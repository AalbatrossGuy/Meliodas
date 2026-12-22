import time

import pytest
from browser_window import BrowserWindow
from forms_page import STORE, FormsPage
from local_sites import LocalSite

TEXT = "The quick brown fox jumps over the lazy dog again and again."
OTHER = "Control text that is long enough to be remembered by the browser."
BOX = "<textarea id=box name=message rows=4 cols=60></textarea>"
NEVER_FIELDS = {
    "password": "<input id=box type=password name=first>",
    "card": "<input id=box autocomplete=cc-number name=first>",
    "card_name": "<input id=box name=cardnumber>",
    "one_time_code": "<input id=box autocomplete=one-time-code>",
    "search_type": "<input id=box type=search name=first>",
    "search_name": "<textarea id=box name=q></textarea>",
    "search_role": "<div role=search><textarea id=box></textarea></div>",
    "address": "<textarea id=box autocomplete=street-address></textarea>",
    "address_name": "<input id=box name=billing_address>",
    "field_off": "<textarea id=box autocomplete=off></textarea>",
    "form_off": "<form autocomplete=off><textarea id=box></textarea></form>",
    "was_password": "<input id=box type=password name=first>"
    "<script>box.type = 'text'</script>",
    "masked": "<textarea id=box style='-webkit-text-security: disc'>"
    "</textarea>",
}


@pytest.fixture
def forms(browser: BrowserWindow, site: LocalSite) -> FormsPage:
    page = FormsPage(browser, site)
    page.reset()
    return page


def leave_and_return(forms: FormsPage, body: str) -> None:
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    forms.open(body)
    forms.click("box")


def test_offers_and_puts_back(forms: FormsPage) -> None:
    forms.open(BOX)
    leave_and_return(forms, BOX)
    note = forms.wait_for_note("draft")
    assert f"You typed {len(TEXT)} characters here earlier today" in note
    forms.press_note_button("draft", "Put back")
    forms.browser.wait_until(lambda: forms.value_of("box") == TEXT)
    forms.browser.press("z", "Meta")
    forms.browser.wait_until(lambda: forms.value_of("box") == "")
    assert forms.browser.own_errors() == []


def test_forget_removes_the_draft(forms: FormsPage) -> None:
    forms.open(BOX)
    leave_and_return(forms, BOX)
    forms.wait_for_note("draft")
    forms.press_note_button("draft", "Forget")
    forms.browser.wait_until(lambda: forms.drafts() == [])


def test_contenteditable_and_script_made_box(forms: FormsPage) -> None:
    body = (
        "<script>const box = document.createElement('div'); box.id = 'box';"
        "box.contentEditable = true; box.style.minHeight = '3em';"
        "document.body.append(box)</script>"
    )
    forms.open(body)
    leave_and_return(forms, body)
    forms.wait_for_note("draft")
    forms.press_note_button("draft", "Put back")
    forms.browser.wait_until(lambda: forms.value_of("box").strip() == TEXT)


def test_long_single_line_input_is_kept(forms: FormsPage) -> None:
    forms.open("<input id=box name=title>")
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)


def test_query_does_not_change_the_box(forms: FormsPage) -> None:
    forms.open(BOX, "/write?step=1")
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    forms.open(BOX, "/elsewhere")
    forms.click("box")
    time.sleep(0.5)
    assert forms.note("draft") is None
    forms.open(BOX, "/write")
    forms.visit("/write?step=3")
    forms.click("box")
    forms.wait_for_note("draft")


def test_short_text_is_not_kept(forms: FormsPage) -> None:
    forms.open("<textarea id=short></textarea>" + BOX)
    forms.type_into("short", "too short")
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    assert forms.drafts() == [TEXT]


def test_erasing_the_text_forgets_it(forms: FormsPage) -> None:
    forms.open(BOX)
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    forms.click("box")
    forms.browser.press("a", "Meta")
    forms.browser.press("Backspace")
    forms.browser.wait_until(lambda: forms.drafts() == [])


def test_page_that_focuses_by_itself_gets_no_offer(forms: FormsPage) -> None:
    forms.open(BOX)
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    forms.open(BOX + "<script>box.focus()</script>")
    time.sleep(0.7)
    assert forms.note("draft") is None
    forms.click("box")
    forms.wait_for_note("draft")


def test_scripted_input_is_not_kept(forms: FormsPage) -> None:
    forms.open("<textarea id=scripted></textarea>" + BOX)
    forms.browser.run_in_page(
        """const field = document.getElementById("scripted");
        field.value = arguments[0];
        field.dispatchEvent(new Event("input", { bubbles: true }));""",
        OTHER,
    )
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    assert forms.drafts() == [TEXT]


@pytest.mark.parametrize("kind", NEVER_FIELDS)
def test_never_kept(forms: FormsPage, kind: str) -> None:
    other = "<textarea id=allowed name=notes></textarea>"
    forms.open(NEVER_FIELDS[kind] + other)
    forms.type_into("box", TEXT)
    forms.type_into("allowed", OTHER)
    forms.wait_for_draft(OTHER)
    assert forms.drafts() == [OTHER]


def test_private_window_keeps_nothing(forms: FormsPage) -> None:
    browser = forms.browser
    marionette = browser.marionette
    first = marionette.current_chrome_window_handle
    known = set(marionette.chrome_window_handles)
    browser.run("OpenBrowserWindow({ private: true })")
    browser.wait_until(lambda: set(marionette.chrome_window_handles) - known)
    (private,) = set(marionette.chrome_window_handles) - known
    marionette.switch_to_window(private)
    try:
        browser.wait_until("return Boolean(window.gBrowser?.selectedBrowser)")
        time.sleep(1)
        forms.open(BOX)
        forms.type_into("box", TEXT)
        time.sleep(1.5)
        assert forms.drafts() == []
        browser.run("window.close()")
    finally:
        marionette.switch_to_window(first)
    forms.open(BOX)
    forms.type_into("box", OTHER)
    forms.wait_for_draft(OTHER)


def test_switched_off_keeps_nothing(forms: FormsPage) -> None:
    forms.browser.set_preferences(meliodas__forms__draftNet=False)
    try:
        forms.open(BOX)
        forms.type_into("box", TEXT)
        time.sleep(1.2)
        assert forms.drafts() == []
    finally:
        forms.browser.set_preferences(meliodas__forms__draftNet=True)


def test_clearing_history_and_site_data_forgets(forms: FormsPage) -> None:
    for flag in ("CLEAR_HISTORY", "CLEAR_COOKIES"):
        forms.open(BOX)
        forms.type_into("box", TEXT)
        forms.wait_for_draft(TEXT)
        forms.browser.run(
            """return new Promise(resolve => Services.clearData.deleteData(
              Ci.nsIClearDataService[arguments[0]], resolve));""",
            flag,
        )
        forms.browser.wait_until(lambda: forms.drafts() == [])


def test_forgetting_the_site_forgets(forms: FormsPage) -> None:
    forms.open(BOX)
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    forms.browser.run(
        """const { ForgetAboutSite } = ChromeUtils.importESModule(
          "moz-src:///toolkit/components/forgetaboutsite/ForgetAboutSite.sys.mjs");
        return ForgetAboutSite.removeDataFromBaseDomain("127.0.0.1");"""
    )
    forms.browser.wait_until(lambda: forms.drafts() == [])


def test_encrypted_file_only_when_asked(forms: FormsPage) -> None:
    path = forms.browser.run(
        "return PathUtils.join(PathUtils.profileDir, 'meliodas-drafts.json')"
    )
    exists = "return IOUtils.exists(arguments[0])"
    forms.open(BOX)
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    time.sleep(1.5)
    assert not forms.browser.run(exists, path)
    forms.browser.set_preferences(meliodas__forms__keepDrafts=True)
    try:
        forms.browser.wait_until(lambda: forms.browser.run(exists, path))
        written = forms.browser.run(
            "return IOUtils.readUTF8(arguments[0])", path
        )
        assert "quick brown" not in written and "127.0.0.1" not in written
        forms.browser.run(
            STORE + "DraftStore.drafts = new Map(); DraftStore.loading = null;"
        )
        forms.open(BOX)
        forms.click("box")
        forms.wait_for_note("draft")
    finally:
        forms.browser.set_preferences(meliodas__forms__keepDrafts=False)
    forms.browser.wait_until(lambda: not forms.browser.run(exists, path))


def test_menu_item_puts_text_back(forms: FormsPage) -> None:
    forms.open(BOX)
    leave_and_return(forms, BOX)
    forms.wait_for_note("draft")
    forms.browser.run(
        """gBrowser.selectedBrowser.focus();
        const utils = window.windowUtils;
        const bounds = gBrowser.selectedBrowser.getBoundingClientRect();"""
    )
    try:
        element = forms.element("box")
        actions = forms.browser.marionette.actions
        mouse = actions.sequence("pointer", "mouse")
        mouse.pointer_move(0, 0, origin=element)
        mouse.pointer_down(button=2).pointer_up(button=2).perform()
    finally:
        forms.browser.marionette.set_context("chrome")
    item = "#context-meliodas-put-text-back"
    forms.browser.wait_until(lambda: forms.browser.is_shown(item))
    forms.browser.run(
        """const menu = document.getElementById("contentAreaContextMenu");
        menu.activateItem(document.querySelector(arguments[0]));""",
        item,
    )
    forms.browser.wait_until(lambda: forms.value_of("box") == TEXT)


def test_sent_text_is_kept_for_one_day(forms: FormsPage) -> None:
    form = (
        "<form method=post action=/sent><textarea id=box name=message>"
        "</textarea><button id=send>Send</button></form>"
    )
    forms.open(form)
    forms.type_into("box", TEXT)
    forms.click("send")
    hours_left = STORE + """const draft = [...DraftStore.drafts.values()]
      .find(({ origin }) => origin.endsWith(`:${arguments[0]}`));
    return draft ? (draft.expiresAt - Date.now()) / 3600000 : null;"""
    forms.browser.wait_until(lambda: forms.site.requests[-1][0] == "POST")
    forms.browser.wait_until(
        lambda: 23
        < (forms.browser.run(hours_left, forms.site.port) or 0)
        <= 24
    )


def test_each_container_has_its_own_drafts(forms: FormsPage) -> None:
    forms.open(BOX)
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    forms.browser.run(
        """const tab = gBrowser.addTab(arguments[0], { userContextId: 1,
          triggeringPrincipal:
            Services.scriptSecurityManager.getSystemPrincipal() });
        gBrowser.selectedTab = tab;""",
        f"http://127.0.0.1:{forms.site.port}/form",
    )
    forms.browser.wait_until(
        """return !gBrowser.selectedTab.hasAttribute("busy") &&
          gBrowser.selectedBrowser.currentURI.spec.endsWith("/form");"""
    )
    time.sleep(0.5)
    forms.click("box")
    time.sleep(0.7)
    assert forms.note("draft") is None
    forms.browser.run("gBrowser.removeTab(gBrowser.selectedTab)")


def test_kept_drafts_outlast_a_restart(forms: FormsPage) -> None:
    browser = forms.browser
    browser.set_preferences(meliodas__forms__keepDrafts=True)
    forms.open(BOX)
    forms.type_into("box", TEXT)
    forms.wait_for_draft(TEXT)
    browser.marionette.quit(in_app=True)
    browser.marionette.start_session()
    browser.marionette.timeout.script = 30
    forms.wait_until_ready()
    browser.run(STORE + "return DraftStore.load();")
    assert TEXT in forms.drafts()
    browser.set_preferences(meliodas__forms__keepDrafts=False)
