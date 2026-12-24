import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import buildconfig
from mozpack.mozjar import JarReader, JarWriter

ARCHIVES = ("omni.ja", "browser/omni.ja")
SHRINK_SCRIPT = Path(__file__).with_name("shrink_scripts.mjs")
SCRIPT_NAME = re.compile(r"\.m?js$")
KEPT_AS_IS = re.compile(
    r"prefs\.js$|defaults/(pref|backgroundtasks)|pdfjs/content/(build|web)/"
)


UNUSED_IMAGE = re.compile(
    r"activity-stream/data/content/assets/("
    r"splash-screen\.webm|person-typing\.svg|euo-chatbot\.svg"
    r"|euo-tab-orientation\.svg|fox-doodle-backup-restore\.svg"
    r"|pic-(shield|cursor)\.svg|tabs-(side|top)-zap-transparent\.svg)$"
)
CSS_TEXT_OR_COMMENT = re.compile(
    rb"""("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|url\([^)"']*\))|/\*.*?\*/""",
    re.DOTALL,
)


def shrink_css(content: bytes) -> bytes:
    without_comments = CSS_TEXT_OR_COMMENT.sub(
        lambda found: found[1] or b"", content
    )
    lines = (line.strip() for line in without_comments.splitlines())
    return b"\n".join(line for line in lines if line)


def shrink_json(content: bytes) -> bytes:
    try:
        value = json.loads(content)
    except ValueError:
        return content
    return json.dumps(
        value, separators=(",", ":"), ensure_ascii=False
    ).encode()


def shrink_text(name: str, content: bytes) -> bytes:
    if name.endswith(".css"):
        return shrink_css(content)
    if name.endswith(".json"):
        return shrink_json(content)
    return content


def is_shrinkable(name: str) -> bool:
    return bool(SCRIPT_NAME.search(name)) and not KEPT_AS_IS.search(name)


def shrink_scripts(scripts: dict[str, bytes]) -> dict[str, bytes]:
    terser_package = Path(
        buildconfig.topsrcdir, "tools", "terser", "package.json"
    )
    with tempfile.TemporaryDirectory() as folder:
        for name, content in scripts.items():
            path = Path(folder, name)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        subprocess.run(
            [buildconfig.substs["NODEJS"], str(SHRINK_SCRIPT), folder,
             str(terser_package)],
            check=True,
        )
        return {name: Path(folder, name).read_bytes() for name in scripts}


def shrink_archive(archive: Path) -> None:
    reader = JarReader(str(archive))
    preloaded_until = reader.last_preloaded
    entries = [
        (file.filename, file.compress, shrink_text(file.filename, file.read()))
        for file in reader
        if not UNUSED_IMAGE.search(file.filename)
    ]
    names = [name for name, _, _ in entries]
    shrunk = shrink_scripts(
        {name: content for name, _, content in entries if is_shrinkable(name)}
    )
    rewritten = archive.with_suffix(".rewritten")
    with JarWriter(str(rewritten)) as writer:
        for name, compress, content in entries:
            writer.add(name, shrunk.get(name, content), compress=compress)
        if preloaded_until:
            writer.preload(names[: names.index(preloaded_until) + 1])
    rewritten.replace(archive)


def main() -> None:
    resources_dir = Path(sys.argv[1])
    for name in ARCHIVES:
        shrink_archive(resources_dir / name)


if __name__ == "__main__":
    main()
