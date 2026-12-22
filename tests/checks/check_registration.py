import fnmatch
import posixpath
import re
from collections.abc import Iterator
from pathlib import Path

from patched_tree import PatchedTree, apply_patches

MANIFEST_NAMES = ("moz.build", "jar.mn", "jar.inc.mn")
QUOTED = re.compile(r"""["']([^"'\n]+)["']""")
JAR_SOURCE = re.compile(r"\(([^()]+)\)\s*$")
JAR_ENTRY = re.compile(r"^[*]?\s+(\S+)\s*$")


def moz_build_patterns(folder: str, text: str) -> Iterator[str]:
    for quoted in QUOTED.findall(text):
        if "*" in quoted:
            continue
        if quoted.startswith("/"):
            yield quoted.strip("/")
            continue
        yield posixpath.normpath(posixpath.join(folder, quoted))


def jar_source(line: str) -> str:
    with_source = JAR_SOURCE.search(line)
    if with_source:
        return with_source.group(1).strip()
    plain_entry = JAR_ENTRY.match(line)
    return posixpath.basename(plain_entry.group(1)) if plain_entry else ""


def jar_patterns(folder: str, text: str) -> Iterator[str]:
    for line in text.splitlines():
        source = jar_source(line)
        if not source:
            continue
        if source.startswith("%"):
            yield posixpath.join(folder, "en-US", source[1:])
        elif source.startswith("/"):
            yield source.strip("/")
        else:
            yield posixpath.normpath(posixpath.join(folder, source))


def matches(name: str, pattern: str) -> bool:
    if "**/" in pattern:
        prefix, _, suffix = pattern.partition("**/")
        return name.startswith(prefix) and fnmatch.fnmatchcase(
            posixpath.basename(name), posixpath.basename(suffix)
        )
    if name.count("/") != pattern.count("/"):
        return False
    return fnmatch.fnmatchcase(name, pattern)


def manifest_patterns(tree: Path, folder: str) -> Iterator[tuple[str, str]]:
    for manifest_name in MANIFEST_NAMES:
        manifest = tree / folder / manifest_name
        if not manifest.is_file():
            continue
        text = manifest.read_text(errors="replace")
        reader = moz_build_patterns
        if manifest_name != "moz.build":
            reader = jar_patterns
        source = posixpath.join(folder, manifest_name)
        for pattern in reader(folder, text):
            yield source, pattern


def ancestors(name: str) -> Iterator[str]:
    folder = posixpath.dirname(name)
    while folder:
        yield folder
        folder = posixpath.dirname(folder)
    yield ""


def is_listed_by(tree: Path, name: str, target: str) -> bool:
    return any(
        matches(target, pattern)
        for folder in ancestors(name)
        for source, pattern in manifest_patterns(tree, folder)
        if source != name
    )


def patch_added_text() -> str:
    return "\n".join(
        line
        for patch_file in apply_patches.PATCHES_DIR.rglob("*.patch")
        for line in patch_file.read_text(errors="replace").splitlines()
        if line.startswith("+")
    )


def is_registered(tree: Path, name: str) -> bool:
    if posixpath.basename(name) == "moz.build":
        return is_listed_by(tree, name, posixpath.dirname(name))
    return is_listed_by(tree, name, name)


def find_problems(patched: PatchedTree) -> list[str]:
    named_in_patches = patch_added_text()
    return [
        f"browser/overlay/{name} is not registered in a moz.build or jar.mn"
        for name in patched.added_files
        if not is_registered(patched.root, name)
        and f"{posixpath.dirname(name)}/" not in named_in_patches
    ]
