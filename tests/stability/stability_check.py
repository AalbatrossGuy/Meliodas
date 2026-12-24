import argparse
import json
import sys
import tempfile
import time
from pathlib import Path

REPO_DIR = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO_DIR / "benchmarks"), str(REPO_DIR / "tests/browser")]

from browser_window import BrowserWindow  # noqa: E402
from contact_recorder import ContactRecorder  # noqa: E402
from expected_contacts import unexpected_contacts  # noqa: E402
from local_sites import LocalSite  # noqa: E402
from marionette_driver.marionette import Marionette  # noqa: E402
from process_costs import family_usage  # noqa: E402

ADD_ON_STORE = ("addons.mozilla.org",)
INSTALLED_EXTENSIONS = """
const { AddonManager } = ChromeUtils.importESModule(
  "resource://gre/modules/AddonManager.sys.mjs");
const installed = await AddonManager.getAddonsByTypes(["extension"]);
return installed.filter(({ isBuiltin, isSystem, isActive }) =>
  isActive && !isBuiltin && !isSystem).map(({ name }) => name);
"""
SITE_COUNT = 30
SETTLE_SECONDS = 12
MEMORY = "memory (MiB)"
BUSY_PAGE = """<!doctype html><title>Busy page</title><script>
window.items = Array.from({ length: 60000 }, (_, index) => ({ index }));
for (let index = 0; index < 500; index++) {
  const line = document.createElement("p");
  line.textContent = `Line ${index}`;
  document.documentElement.append(line);
}
</script>"""
OPEN_TABS = """
const triggeringPrincipal = Services.scriptSecurityManager.getSystemPrincipal();
for (const address of arguments[0]) {
  gBrowser.addTab(address, { triggeringPrincipal });
}
"""
FREE_MEMORY = """
Services.obs.notifyObservers(null, "memory-pressure", "heap-minimize");
"""
CRASHED_TABS = """
return gBrowser.tabs.filter(tab => tab.hasAttribute("crashed")).length;
"""


def start_browser(
    binary: Path, port: int, preferences: dict[str, bool | int | str]
) -> BrowserWindow:
    log = Path(tempfile.mkdtemp()) / "browser.log"
    marionette = Marionette(
        bin=str(binary), headless=True, host="127.0.0.1", port=port,
        app_args=["--remote-allow-system-access"], gecko_log=str(log),
        prefs={"remote.system-access-check.enabled": False, **preferences},
        startup_timeout=90,
    )
    marionette.start_session()
    marionette.timeout.script = 60
    return BrowserWindow(marionette)


def usage(browser: BrowserWindow) -> dict[str, float]:
    browser.run(FREE_MEMORY)
    time.sleep(SETTLE_SECONDS)
    return family_usage(browser.run("return Services.appinfo.processID"))


def restart_problems(browser: BrowserWindow, cycles: int) -> list[str]:
    problems = []
    for cycle in range(cycles):
        started = time.monotonic()
        browser.restart()
        seconds = time.monotonic() - started
        if seconds > 20:
            problems.append(f"restart {cycle} took {seconds:.0f} s")
        problems.extend(browser.own_errors())
    return problems


def tab_problems(
    browser: BrowserWindow, site: LocalSite, rounds: int
) -> tuple[list[str], list[float]]:
    hosts = [f"site{number}.test" for number in range(SITE_COUNT)]
    browser.set_preference_map({"network.dns.localDomains": ",".join(hosts)})
    addresses = [f"http://{host}:{site.port}/" for host in hosts]
    memory = []
    problems = []
    for _round in range(rounds):
        browser.run(OPEN_TABS, addresses)
        time.sleep(6)
        if browser.run(CRASHED_TABS):
            problems.append("a tab crashed")
        browser.close_other_tabs()
        memory.append(usage(browser)[MEMORY])
    if memory[-1] > memory[0] * 1.1:
        problems.append(f"memory grew over the rounds: {memory}")
    return problems + browser.own_errors(), memory


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Restarts, many tabs, own errors and outside contacts."
    )
    parser.add_argument("binary", type=Path)
    parser.add_argument("--port", type=int, default=3850)
    parser.add_argument("--restarts", type=int, default=20)
    parser.add_argument("--rounds", type=int, default=4)
    parser.add_argument("--idle-seconds", type=int, default=90)
    parser.add_argument(
        "--with-extensions", action="store_true",
        help="Let the add-on store through, so MelGuard and MelPass are installed.",
    )
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    store = ADD_ON_STORE if arguments.with_extensions else ()
    recorder, site = ContactRecorder(store), LocalSite()
    site.pages["/"] = BUSY_PAGE
    browser = start_browser(
        arguments.binary, arguments.port, recorder.preferences()
    )
    try:
        time.sleep(arguments.idle_seconds)
        contacts = sorted(recorder.hosts)
        extensions = browser.run_async(INSTALLED_EXTENSIONS)
        if arguments.with_extensions and len(extensions) < 2:
            raise SystemExit(f"Extensions are missing: {extensions}")
        problems, memory = tab_problems(browser, site, arguments.rounds)
        problems += restart_problems(browser, arguments.restarts)
        contacts = sorted(recorder.hosts)
        problems += [
            f"unexpected contact with {host}"
            for host in unexpected_contacts(contacts, bool(extensions))
        ]
    finally:
        browser.marionette.cleanup()
        recorder.close()
        site.close()
    print(json.dumps(
        {
            "problems": problems, "memory": memory,
            "contacts": contacts, "extensions": extensions,
        },
        indent=2,
    ))
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
