import argparse
import statistics
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from marionette_driver.marionette import Marionette
from process_costs import family_usage

FIRST_PORT = 3900
PAINT_TIMES = """
const times = Services.startup.getStartupInfo();
return [times.firstPaint2 ?? times.firstPaint, times.sessionRestored]
  .map(moment => moment - times.process);
"""
OPEN_TABS = """
const triggeringPrincipal = Services.scriptSecurityManager.getSystemPrincipal();
for (let count = 0; count < arguments[0]; count++) {
  gBrowser.addTab(arguments[1], { triggeringPrincipal });
}
"""
TIME_NEW_TABS = """
const done = arguments[arguments.length - 1];
(async () => {
  const durations = [];
  for (let round = 0; round < 12; round++) {
    const started = performance.now();
    BrowserCommands.openTab();
    await new Promise(resolve => requestAnimationFrame(() =>
      requestAnimationFrame(resolve)));
    durations.push(performance.now() - started);
    await new Promise(resolve => setTimeout(resolve, 150));
    gBrowser.removeTab(gBrowser.selectedTab, { animate: false });
  }
  return durations.sort((a, b) => a - b)[6];
})().then(done);
"""


@contextmanager
def running(binary: Path, port: int, profile: Path) -> Iterator[Marionette]:
    marionette = Marionette(
        bin=str(binary), headless=True, host="127.0.0.1", port=port,
        profile=str(profile), app_args=["--remote-allow-system-access"],
        gecko_log=str(profile / "browser.log"),
        prefs={"remote.system-access-check.enabled": False},
        startup_timeout=90,
    )
    marionette.start_session()
    marionette.set_context("chrome")
    marionette.timeout.script = 60
    try:
        yield marionette
    finally:
        marionette.quit()


def measure_once(
    binary: Path, port: int, profile: Path, tabs: int, idle_seconds: int,
    settle_seconds: int = 4,
) -> dict[str, float]:
    with running(binary, port, profile) as browser:
        time.sleep(settle_seconds)
        first_paint, restored = browser.execute_script(PAINT_TIMES)
        pid = browser.execute_script("return Services.appinfo.processID")
        after_start = family_usage(pid)
        new_tab = browser.execute_async_script(TIME_NEW_TABS)
        browser.execute_script(OPEN_TABS, [tabs, "about:license"])
        time.sleep(12)
        settled = family_usage(pid)
        time.sleep(idle_seconds)
        rested = family_usage(pid)
    idle_work = {
        name: (rested[name] - settled[name]) / idle_seconds
        for name in ("all instructions (billion)", "idle wakeups")
    }
    return {
        "first paint (ms)": first_paint,
        "window ready (ms)": restored,
        "start: main process instructions (billion)":
            after_start["main process instructions (billion)"],
        "start: all instructions (billion)":
            after_start["all instructions (billion)"],
        "new tab (ms)": new_tab,
        "memory after start (MiB)": after_start["memory (MiB)"],
        f"memory with {tabs} tabs (MiB)": settled["memory (MiB)"],
        "idle instructions (million/s)":
            idle_work["all instructions (billion)"] * 1000,
        "idle wakeups (per s)": idle_work["idle wakeups"],
    }


def show_table(results: dict[str, list[dict[str, float]]]) -> None:
    names = list(results)
    print("| Measure | " + " | ".join(names) + " |")
    print("|---" * (len(names) + 1) + "|")
    for measure in next(iter(results.values()))[0]:
        cells = []
        for name in names:
            values = [run[measure] for run in results[name]]
            cells.append(
                f"{statistics.median(values):.1f} "
                f"({min(values):.1f} to {max(values):.1f})"
            )
        print(f"| {measure} | " + " | ".join(cells) + " |")


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Compare builds in alternating runs."
    )
    parser.add_argument("builds", nargs="+", metavar="NAME=BINARY")
    parser.add_argument("--runs", type=int, default=4)
    parser.add_argument("--tabs", type=int, default=10)
    parser.add_argument("--idle-seconds", type=int, default=15)
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    builds = dict(build.split("=", 1) for build in arguments.builds)
    results: dict[str, list[dict[str, float]]] = {name: [] for name in builds}
    with tempfile.TemporaryDirectory(prefix="compare-builds-") as folder:
        profiles = {name: Path(folder) / name for name in builds}
        for profile in profiles.values():
            profile.mkdir()
        for run in range(arguments.runs + 1):
            for position, (name, binary) in enumerate(builds.items()):
                port = FIRST_PORT + run * len(builds) + position
                measured = measure_once(
                    Path(binary), port, profiles[name],
                    arguments.tabs, arguments.idle_seconds,
                )
                if run:
                    results[name].append(measured)
    show_table(results)


if __name__ == "__main__":
    main()
