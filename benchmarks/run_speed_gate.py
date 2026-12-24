import argparse
import json
import statistics
import subprocess
import tempfile
import time
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager
from dataclasses import asdict, dataclass, field
from datetime import datetime
from pathlib import Path

from selenium import webdriver
from selenium.webdriver.chrome.options import Options as ChromeOptions
from selenium.common.exceptions import TimeoutException, WebDriverException
from selenium.webdriver.firefox.options import Options as FirefoxOptions
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.support.ui import WebDriverWait

BENCHMARKS_DIR = Path(__file__).resolve().parent
REPO_DIR = BENCHMARKS_DIR.parent
RESULTS_DIR = BENCHMARKS_DIR / "results"
RAW_RESULTS_DIR = RESULTS_DIR / "raw"
TAB_SET_FILE = BENCHMARKS_DIR / "tab_set.txt"
SPEEDOMETER_URL = (
    "https://browserbench.org/Speedometer3.1/?startAutomatically=true"
)
JETSTREAM_URL = (
    "https://browserbench.org/JetStream3.0/?startAutomatically=true"
)
BLANK_PAGE_URL = "data:text/html,<title>ready</title><p>ready</p>"
BENCHMARK_TIMEOUT_SECONDS = 1800
MEBIBYTE = 1024 * 1024
RESULT_NOTES = (
    "Median per browser on this Mac, fresh profile per launch, one "
    "unmeasured warm-up launch first. Launch time includes WebDriver "
    "start-up. Memory is the macOS footprint of all browser processes "
    "with the 10-site tab set open. Under WebDriver, stock Firefox runs "
    "without tracking protection; the policy targets keep strict tracking "
    "protection plus uBO. Safari is not measured (safaridriver needs "
    "admin enablement). Background timer throttling is off in every "
    "browser so a covered window does not slow it down."
)


@dataclass(frozen=True)
class BrowserTarget:
    name: str
    engine: str
    binary: Path


@dataclass
class BrowserResult:
    name: str
    launch_seconds: list[float] = field(default_factory=list)
    memory_mib: list[float] = field(default_factory=list)
    speedometer: list[float] = field(default_factory=list)
    jetstream: list[float] = field(default_factory=list)


KNOWN_TARGETS: dict[str, BrowserTarget] = {
    "firefox": BrowserTarget(
        "Firefox (stock)",
        "gecko",
        Path("/Applications/Firefox.app/Contents/MacOS/firefox"),
    ),
    "firefox-defaults": BrowserTarget(
        "Firefox + Meliodas defaults",
        "gecko",
        REPO_DIR / "browser/stock-test/Firefox.app/Contents/MacOS/firefox",
    ),
    "meliodas": BrowserTarget(
        "Meliodas dev build (no LTO/PGO)",
        "gecko",
        REPO_DIR
        / "browser/dist/dmg-root-dev.noindex"
        / "Meliodas.app/Contents/MacOS/meliodas",
    ),
    "meliodas-release": BrowserTarget(
        "Meliodas release build (LTO + PGO)",
        "gecko",
        REPO_DIR
        / "browser/dist/dmg-root-release.noindex"
        / "Meliodas.app/Contents/MacOS/meliodas",
    ),
    "chrome": BrowserTarget(
        "Chrome (stock)",
        "chromium",
        Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
    ),
    "brave": BrowserTarget(
        "Brave (Shields on)",
        "chromium",
        Path("/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"),
    ),
}


def firefox_options(target: BrowserTarget) -> FirefoxOptions:
    options = FirefoxOptions()
    options.binary_location = str(target.binary)
    options.page_load_strategy = "eager"
    options.set_preference("dom.timeout.enable_budget_timer_throttling", False)
    options.set_preference(
        "dom.min_background_timeout_value_without_budget_throttling", 4
    )
    options.set_preference("layout.throttled_frame_rate", 60)
    return options


def chrome_options(target: BrowserTarget, profile_dir: str) -> ChromeOptions:
    options = ChromeOptions()
    options.binary_location = str(target.binary)
    options.page_load_strategy = "eager"
    options.add_argument(f"--user-data-dir={profile_dir}")
    options.add_argument("--no-first-run")
    options.add_argument("--no-default-browser-check")
    options.add_argument("--disable-background-timer-throttling")
    options.add_argument("--disable-backgrounding-occluded-windows")
    options.add_argument("--disable-renderer-backgrounding")
    return options


@contextmanager
def chromium_driver(target: BrowserTarget) -> Iterator[WebDriver]:
    with tempfile.TemporaryDirectory(prefix="speed-gate-") as profile_dir:
        driver = webdriver.Chrome(options=chrome_options(target, profile_dir))
        try:
            yield driver
        finally:
            driver.quit()


@contextmanager
def gecko_driver(target: BrowserTarget) -> Iterator[WebDriver]:
    driver = webdriver.Firefox(options=firefox_options(target))
    try:
        yield driver
    finally:
        driver.quit()


def browser_session(
    target: BrowserTarget,
) -> AbstractContextManager[WebDriver]:
    if target.engine == "gecko":
        return gecko_driver(target)
    return chromium_driver(target)


def descendant_pids(root_pid: int) -> list[int]:
    process_table = subprocess.run(
        ["ps", "-A", "-o", "pid=,ppid="],
        capture_output=True, text=True, check=True,
    ).stdout
    children_by_parent: dict[int, list[int]] = {}
    for line in process_table.splitlines():
        pid_text, parent_text = line.split()
        children_by_parent.setdefault(int(parent_text), []).append(
            int(pid_text)
        )
    descendants: list[int] = []
    unvisited = list(children_by_parent.get(root_pid, []))
    while unvisited:
        pid = unvisited.pop()
        descendants.append(pid)
        unvisited.extend(children_by_parent.get(pid, []))
    return descendants


def total_footprint_mib(pids: list[int]) -> float:
    with tempfile.NamedTemporaryFile(suffix=".json") as report_file:
        command = ["footprint", "-j", report_file.name]
        for pid in pids:
            command.extend(["-p", str(pid)])
        subprocess.run(command, capture_output=True, check=True)
        report = json.loads(Path(report_file.name).read_text())
    return report["total footprint"] * report["bytes per unit"] / MEBIBYTE


def measure_launch(target: BrowserTarget) -> float:
    started_at = time.perf_counter()
    with browser_session(target) as driver:
        driver.get(BLANK_PAGE_URL)
        WebDriverWait(driver, 60).until(lambda page: page.title == "ready")
        return time.perf_counter() - started_at


def measure_memory(
    target: BrowserTarget, urls: list[str], settle_seconds: int
) -> float:
    with browser_session(target) as driver:
        time.sleep(settle_seconds)
        driver.get(urls[0])
        for url in urls[1:]:
            driver.switch_to.new_window("tab")
            driver.get(url)
        time.sleep(settle_seconds)
        return total_footprint_mib(descendant_pids(driver.service.process.pid))


def wait_for_text(driver: WebDriver, script: str) -> str:
    return WebDriverWait(
        driver, BENCHMARK_TIMEOUT_SECONDS, poll_frequency=5
    ).until(lambda page: page.execute_script(script))


def read_speedometer_score(driver: WebDriver) -> float:
    driver.get(SPEEDOMETER_URL)
    return float(wait_for_text(
        driver,
        "return document.getElementById('result-number')?.textContent || ''",
    ))


def read_jetstream_score(driver: WebDriver) -> float:
    driver.get(JETSTREAM_URL)
    return float(wait_for_text(
        driver,
        "return document.querySelector('#result-summary.done .score')"
        "?.textContent || ''",
    ))


def run_benchmark(
    target: BrowserTarget,
    read_score: Callable[[WebDriver], float],
    settle_seconds: int,
) -> float | None:
    with browser_session(target) as driver:
        time.sleep(settle_seconds)
        driver.set_page_load_timeout(120)
        try:
            return read_score(driver)
        except (TimeoutException, WebDriverException, ValueError) as error:
            print(f"{target.name}: benchmark failed ({type(error).__name__})",
                  flush=True)
            return None


def record_score(scores: list[float], score: float | None) -> None:
    if score is not None:
        scores.append(score)


def measure_target(
    target: BrowserTarget, arguments: argparse.Namespace, urls: list[str]
) -> BrowserResult:
    result = BrowserResult(target.name)
    measure_launch(target)
    for run_index in range(arguments.runs):
        print(f"{target.name}: run {run_index + 1}/{arguments.runs}",
              flush=True)
        result.launch_seconds.append(measure_launch(target))
        result.memory_mib.append(
            measure_memory(target, urls, arguments.settle_seconds)
        )
        if arguments.skip_scores:
            continue
        record_score(result.speedometer, run_benchmark(
            target, read_speedometer_score, arguments.settle_seconds
        ))
        record_score(result.jetstream, run_benchmark(
            target, read_jetstream_score, arguments.settle_seconds
        ))
    return result


def format_median(values: list[float], digits: int) -> str:
    if not values:
        return "not run"
    return f"{statistics.median(values):.{digits}f}"


def summary_row(result: BrowserResult) -> str:
    cells = [
        result.name,
        format_median(result.speedometer, 2),
        format_median(result.jetstream, 2),
        format_median(result.launch_seconds, 2),
        format_median(result.memory_mib, 0),
    ]
    return "| " + " | ".join(cells) + " |"


def write_results(results: list[BrowserResult], runs: int, stamp: str) -> Path:
    RAW_RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    raw_file = RAW_RESULTS_DIR / f"{stamp}-speed-gate.json"
    raw_file.write_text(
        json.dumps([asdict(result) for result in results], indent=2)
    )
    summary_file = RESULTS_DIR / f"{stamp}-speed-gate.md"
    header = [
        f"# Speed gate {stamp}",
        "",
        f"{runs} runs per browser. {RESULT_NOTES}",
        "",
        "| Browser | Speedometer 3.1 | JetStream 3.0 | Launch to page (s) "
        "| Memory, 10 tabs (MiB) |",
        "|---|---|---|---|---|",
    ]
    rows = [summary_row(result) for result in results]
    summary_file.write_text("\n".join(header + rows) + "\n")
    return summary_file


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Benchmark browsers for the Meliodas speed gate."
    )
    parser.add_argument(
        "--browsers",
        nargs="+",
        default=["firefox", "firefox-defaults", "meliodas", "chrome", "brave"],
        choices=sorted(KNOWN_TARGETS),
    )
    parser.add_argument("--runs", type=int, default=3)
    parser.add_argument("--settle-seconds", type=int, default=30)
    parser.add_argument("--skip-scores", action="store_true")
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    urls = [
        line.strip()
        for line in TAB_SET_FILE.read_text().splitlines()
        if line.strip()
    ]
    stamp = datetime.now().strftime("%Y-%m-%d-%H%M")
    results: list[BrowserResult] = []
    for name in arguments.browsers:
        results.append(measure_target(KNOWN_TARGETS[name], arguments, urls))
        summary_file = write_results(results, arguments.runs, stamp)
    print(summary_file)


if __name__ == "__main__":
    main()
