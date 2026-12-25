import os
import socket
from collections.abc import Iterator
from pathlib import Path

import pytest
from browser_window import BrowserWindow
from local_sites import LocalSite
from marionette_driver.marionette import Marionette

REPO_DIR = Path(__file__).resolve().parents[2]
MAC_DEV_BUILD = (
    REPO_DIR
    / "browser/dist/dmg-root-dev.noindex"
    / "Meliodas.app/Contents/MacOS/meliodas"
)
QUIET_PREFERENCES: dict[str, bool | int | str] = {
    "remote.system-access-check.enabled": False,
    "app.update.checkInstallTime": True,
    "network.trr.mode": 5,
    "network.dns.localDomains": "",
    "dom.security.https_first": False,
    "dom.security.https_only_mode": False,
    "network.proxy.type": 1,
    "network.proxy.http": "127.0.0.1",
    "network.proxy.http_port": 9,
    "network.proxy.ssl": "127.0.0.1",
    "network.proxy.ssl_port": 9,
    "network.proxy.no_proxies_on": (
        ".test, .example, .localhost, stripe.com, trackertest.org"
    ),
    "network.proxy.failover_direct": False,
    "network.proxy.allow_bypass": False,
}


NEEDS_COMPILED_PARTS = (
    "test_editor.py::",
    "test_home_shelf.py::",
    "test_photo_location.py::",
    "test_file_chooser.py::",
    "test_sync_page.py::",
    "test_colours.py::test_pages_follow_the_chosen_palette[meliodas-",
    "test_dashboard.py::test_company_names_fit_on_one_line",
    "test_everyday_details.py::test_page_says_what_it_is_for",
    "test_everyday_details.py::test_account_filter_glides",
    "test_everyday_details.py::test_deletion_guides_link_opens_a_tab",
    "test_menu_motion.py::test_editor_menu_fades_both_ways",
    "test_settings_pages.py::test_the_update_row_says_what_is_going_on",
    "test_own_name.py::test_page[about:meliodas-",
    "test_own_name.py::test_page[about:protections]",
    "test_own_errors.py::",
    "test_accounts.py::test_a_sign_in_is_listed_and_stored_encrypted",
    "test_connection_log.py::"
    "test_browsers_own_unexplained_request_is_listed_and_flagged",
    "test_saved_pages.py::test_saved_page_is_found_by_its_words",
    "test_saved_pages_privacy.py::"
    "test_locked_pages_stay_quiet_until_someone_asks",
    "test_sync.py::test_sync_page_names_unreadable_records",
    "test_safety_leak_guard.py::"
    "test_oversized_socket_message_is_refused_while_values_are_guarded",
)
IS_FULL_BUILD = """
const { AppConstants } = ChromeUtils.importESModule(
  "resource://gre/modules/AppConstants.sys.mjs");
return AppConstants.MOZ_APP_NAME === "meliodas";
"""


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line(
        "markers", "compiled_parts: needs our C++ patches in the build"
    )


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:
        if item.nodeid.split("/")[-1].startswith(NEEDS_COMPILED_PARTS):
            item.add_marker(pytest.mark.compiled_parts)


@pytest.fixture(autouse=True)
def skip_without_compiled_parts(request: pytest.FixtureRequest) -> None:
    if not request.node.get_closest_marker("compiled_parts"):
        return
    if request.getfixturevalue("browser").run(IS_FULL_BUILD):
        return
    pytest.skip("built on Mozilla's binaries, without our compiled parts")


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return probe.getsockname()[1]


@pytest.fixture(scope="module")
def browser(
    tmp_path_factory: pytest.TempPathFactory,
) -> Iterator[BrowserWindow]:
    log = tmp_path_factory.mktemp("browser") / "browser.log"
    marionette = Marionette(
        bin=os.environ.get("MELIODAS_APP", str(MAC_DEV_BUILD)),
        headless=True,
        host="127.0.0.1",
        port=free_port(),
        app_args=["--remote-allow-system-access"],
        gecko_log=str(log),
        prefs=QUIET_PREFERENCES,
        startup_timeout=90,
    )
    marionette.start_session()
    marionette.timeout.script = 30
    window = BrowserWindow(marionette)
    window.run("window.resizeTo(1280, 800)")
    yield window
    marionette.cleanup()


@pytest.fixture
def site() -> Iterator[LocalSite]:
    local_site = LocalSite()
    yield local_site
    local_site.close()


@pytest.fixture
def untrusted_site(tmp_path: Path) -> Iterator[LocalSite]:
    local_site = LocalSite(certificate_folder=tmp_path)
    yield local_site
    local_site.close()
