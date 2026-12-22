import re

from repo_files import OVERLAY_DIR, line_of, read_text, repo_files, shown_name

STRING_LITERAL = re.compile(r""""([^"\n]*)"|'([^'\n]*)'|`([^`]*)`""")
MARKUP_TEXT = re.compile(r">([^<>]+)<")
OLD_NAME = re.compile(r"\bFirefox\b(?![/_-])")


def is_prose(text: str) -> bool:
    return bool(OLD_NAME.search(text)) and " " in text.strip()


def script_problems(name: str, text: str) -> list[str]:
    return [
        f"{name}:{line_of(text, found.start())} shows the word Firefox"
        for found in STRING_LITERAL.finditer(text)
        if is_prose(next(part for part in found.groups() if part is not None))
    ]


def markup_problems(name: str, text: str) -> list[str]:
    return [
        f"{name}:{line_of(text, found.start())} shows the word Firefox"
        for found in MARKUP_TEXT.finditer(text)
        if OLD_NAME.search(found.group(1))
    ]


def patch_text_problems() -> list[str]:
    problems = []
    for path in repo_files(".patch"):
        target = ""
        for number, line in enumerate(read_text(path).splitlines(), 1):
            if line.startswith("+++ "):
                target = line.split()[1]
            elif target.endswith((".ftl", ".properties")):
                if line.startswith("+") and OLD_NAME.search(line):
                    problems.append(
                        f"{shown_name(path)}:{number} adds the word Firefox"
                    )
    return problems


def find_problems() -> list[str]:
    problems = patch_text_problems()
    for path in repo_files(".mjs", ".js", ".html", ".svg", ".json"):
        if not path.is_relative_to(OVERLAY_DIR):
            continue
        name, text = shown_name(path), read_text(path)
        if path.suffix in (".mjs", ".js", ".json"):
            problems.extend(script_problems(name, text))
        else:
            problems.extend(markup_problems(name, text))
    return problems
