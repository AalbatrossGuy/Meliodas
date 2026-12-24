import json
import re
import subprocess

from repo_files import CHECKS_DIR, REPO_DIR, repo_files, shown_name

LOOK = "browser/overlay/browser/components/meliodaslook/content"
TOKEN_FILES = {f"{LOOK}/tokens.css", f"{LOOK}/palettes.css"}
COMPONENTS = "browser/overlay/browser/components"
OWN_COLOURS = {
    f"{LOOK}/sheets.css": "--meliodas-scrim",
    f"{LOOK}/settings.css": "--meliodas-field-edge",
    f"{LOOK}/dialog.css": "--meliodas-field",
    f"{COMPONENTS}/meliodastools/hawk-panel.css": "--hawk-",
    f"{COMPONENTS}/meliodaseditor/content/editor.css": "--editor-",
    f"{COMPONENTS}/meliodasdashboard/content/dashboard.css": "--dashboard-",
    f"{COMPONENTS}/meliodaspages/content/savedPages.css": "--meliodas-",
    "server/web/style.css": "--",
}
COLOUR = re.compile(
    r"#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|"
    r"(?<![\w-])(?:white|black|red|green|blue|gr[ae]y)(?![\w-])",
    re.I,
)
NOT_A_COLOUR = re.compile(r"""url\([^)]*\)|"[^"]*"|'[^']*'""")


def parsed_styles() -> dict[str, list]:
    names = [shown_name(path) for path in repo_files(".css")]
    result = subprocess.run(
        ["node", str(CHECKS_DIR / "css_declarations.mjs"), *names],
        cwd=REPO_DIR, check=True, capture_output=True, text=True,
    )
    return json.loads(result.stdout)


def is_allowed(name: str, prop: str) -> bool:
    if name in TOKEN_FILES:
        return True
    prefix = OWN_COLOURS.get(name)
    return prefix is not None and prop.startswith(prefix)


def find_problems() -> list[str]:
    styles = parsed_styles()
    colour_problems = [
        f"{entry['file']}:{entry['line']} colour outside tokens.css in "
        f"{entry['prop']}"
        for entry in styles["declarations"]
        if not is_allowed(entry["file"], entry["prop"])
        and COLOUR.search(NOT_A_COLOUR.sub("", entry["value"]))
    ]
    return [*styles["problems"], *colour_problems]
