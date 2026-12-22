import re
from collections.abc import Iterator
from pathlib import Path

from fluent_messages import messages, parse_resource
from patched_tree import PatchedTree
from repo_files import REPO_DIR, line_of, read_text, repo_files, shown_name

ID_USES = (
    re.compile(r"""data-l10n-id=\\?["']([\w.-]+)\\?["']"""),
    re.compile(r"""setAttributes\(\s*[^,()]+(?:\([^()]*\))?\s*,\s*"""
               r"""["']([\w.-]+)["']"""),
    re.compile(r"""["']data-l10n-id["']\s*,\s*["']([\w.-]+)["']"""),
    re.compile(r"""\b(?:l10nId|l10n-id)["']?\s*[:=]\s*["']([\w.-]+)["']"""),
    re.compile(r"""\bformatValue(?:Sync)?\(\s*["']([\w.-]+)["']"""),
)
LOCALE_FOLDERS = (
    "browser/locales/en-US",
    "toolkit/locales/en-US",
    "browser/branding/meliodas/locales/en-US",
    "devtools/client/locales/en-US",
    "browser/extensions/newtab",
)


def known_ids(tree: Path) -> set[str]:
    return {
        message.id.name
        for folder in LOCALE_FOLDERS
        for path in (tree / folder).rglob("*.ftl")
        for message in messages(parse_resource(path))
    }


def used_texts() -> Iterator[tuple[str, str]]:
    suffixes = (".mjs", ".js", ".html", ".xhtml", ".inc", ".patch")
    for path in repo_files(*suffixes):
        if not path.is_relative_to(REPO_DIR / "browser"):
            continue
        text = read_text(path)
        if path.suffix == ".patch":
            text = "\n".join(
                line[1:] if line.startswith("+") else ""
                for line in text.splitlines()
            )
        yield shown_name(path), text


def find_problems(patched: PatchedTree) -> list[str]:
    ids = known_ids(patched.root)
    return [
        f"{name}:{line_of(text, use.start())} uses unknown text id "
        f"{use.group(1)}"
        for name, text in used_texts()
        for pattern in ID_USES
        for use in pattern.finditer(text)
        if use.group(1) not in ids and not use.group(1).endswith("-")
    ]
