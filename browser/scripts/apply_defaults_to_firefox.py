import argparse
import json
import shutil
import subprocess
from pathlib import Path

from firefox_release import BROWSER_DIR, read_meliodas_version

POLICIES_FILE = BROWSER_DIR / "distribution" / "policies.json"
AUTOCONFIG_FILE = BROWSER_DIR / "prefs" / "autoconfig.js"
MELIODAS_CFG_FILE = BROWSER_DIR / "prefs" / "meliodas.cfg"
GOOGLE_REGISTRATION_DIR = (
    Path.home() / ".config" / "meliodas" / "google-drive"
)
DEFAULT_SOURCE_APP = Path("/Applications/Firefox.app")
DEFAULT_TEST_DIR = BROWSER_DIR / "stock-test"


def copy_app_bundle(source_app: Path, test_dir: Path) -> Path:
    test_dir.mkdir(parents=True, exist_ok=True)
    test_app = test_dir / source_app.name
    if test_app.exists():
        shutil.rmtree(test_app)
    shutil.copytree(source_app, test_app, symlinks=True)
    return test_app


def install_defaults(app_bundle: Path) -> None:
    copy_defaults(app_bundle / "Contents" / "Resources")


def google_preferences() -> str:
    registrations = sorted(
        GOOGLE_REGISTRATION_DIR.glob("client_secret_*.json")
    )
    if not registrations:
        return ""
    client = json.loads(registrations[-1].read_text())["installed"]
    names = {"clientId": "client_id", "clientSecret": "client_secret"}
    return "".join(
        f'defaultPref("meliodas.google.{name}", {json.dumps(client[key])});\n'
        for name, key in names.items()
    )


def meliodas_settings() -> str:
    version_preference = (
        f'lockPref("meliodas.version", "{read_meliodas_version()}");\n'
    )
    return (
        MELIODAS_CFG_FILE.read_text()
        + google_preferences()
        + version_preference
    )


def copy_defaults(resources_dir: Path) -> None:
    distribution_dir = resources_dir / "distribution"
    pref_dir = resources_dir / "defaults" / "pref"
    distribution_dir.mkdir(parents=True, exist_ok=True)
    pref_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(POLICIES_FILE, distribution_dir / "policies.json")
    shutil.copy2(AUTOCONFIG_FILE, pref_dir / "autoconfig.js")
    (resources_dir / "meliodas.cfg").write_text(meliodas_settings())


def ad_hoc_sign(app_bundle: Path) -> None:
    subprocess.run(
        ["codesign", "--force", "--deep", "--sign", "-", str(app_bundle)],
        check=True,
    )


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Copy a Firefox app and apply Meliodas defaults to it."
    )
    parser.add_argument("--app", type=Path, default=DEFAULT_SOURCE_APP)
    parser.add_argument("--dest", type=Path, default=DEFAULT_TEST_DIR)
    return parser.parse_args()


def main() -> None:
    arguments = parse_arguments()
    test_app = copy_app_bundle(arguments.app, arguments.dest)
    install_defaults(test_app)
    ad_hoc_sign(test_app)
    print(test_app)


if __name__ == "__main__":
    main()
