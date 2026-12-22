import re
from pathlib import Path

BROWSER_DIR = Path(__file__).resolve().parents[2] / "browser"
SETTINGS_FILES = (
    BROWSER_DIR / "prefs" / "meliodas.cfg",
    BROWSER_DIR / "distribution" / "policies.json",
)
ADDRESS_HOST = re.compile(r"https?://([a-z0-9.-]+)")
MOZILLA_SETTINGS = {"firefox.settings.services.mozilla.com"}
FILTER_LIST_HOSTS = {
    "cdn.jsdelivr.net", "cdn.statically.io", "curbengh.github.io",
    "malware-filter.gitlab.io", "malware-filter.pages.dev", "pgl.yoyo.org",
    "publicsuffix.org", "raw.githubusercontent.com", "secure.fanboy.co.nz",
    "ublockorigin.github.io", "ublockorigin.pages.dev",
}
PASSWORD_MANAGER_HOSTS = {
    "api.bitwarden.com", "icons.bitwarden.net", "identity.bitwarden.com",
    "notifications.bitwarden.com",
}


def unexpected_contacts(contacts: list[str], has_extensions: bool) -> set[str]:
    named_in_settings = {
        host
        for path in SETTINGS_FILES
        for host in ADDRESS_HOST.findall(path.read_text())
    }
    expected = named_in_settings | MOZILLA_SETTINGS
    if has_extensions:
        expected |= FILTER_LIST_HOSTS | PASSWORD_MANAGER_HOSTS
    return set(contacts) - expected
