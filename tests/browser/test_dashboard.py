from browser_window import BrowserWindow

DAY_NAMES = """
const { localDay } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasdashboard/LocalDay.sys.mjs");
const lateEvening = new Date(2026, 11, 22, 23, 30).getTime();
const earlyMorning = new Date(2026, 11, 23, 0, 30).getTime();
return [localDay(lateEvening), localDay(earlyMorning)];
"""
COUNT_ONE_TRACKER = """
const service = Cc["@mozilla.org/tracking-db-service;1"]
  .getService(Ci.nsITrackingDBService);
const { STATE_BLOCKED_TRACKING_CONTENT } = Ci.nsIWebProgressListener;
await service.saveEvents(JSON.stringify({
  "https://tracker.test": [[STATE_BLOCKED_TRACKING_CONTENT, true, 1]],
}));
const rows = await service.getEventsByDateRange(Date.now(), Date.now());
const now = new Date();
const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
  .map(part => String(part).padStart(2, "0")).join("-");
return [rows.map(row => row.getResultByName("timestamp")), today];
"""


def test_a_day_starts_at_local_midnight(browser: BrowserWindow) -> None:
    assert browser.run(DAY_NAMES) == ["2026-12-22", "2026-12-23"]


def test_blocked_items_count_for_the_local_day(browser: BrowserWindow) -> None:
    days, today = browser.run_async(COUNT_ONE_TRACKER)
    assert days == [today]
