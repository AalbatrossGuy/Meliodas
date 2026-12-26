import re

from fluent.syntax import ast
from fluent_messages import parse_resource, shown_texts
from repo_files import line_of, read_text, repo_files, shown_name

OLD_NAME = re.compile(r"\bfirefox\b", re.I)
COMPARES_WITH_FIREFOX = "transparency-"


def resource_problems() -> list[str]:
    problems = []
    for path in repo_files(".ftl"):
        source = read_text(path)
        for entry in parse_resource(path).body:
            problems.extend(entry_problems(shown_name(path), source, entry))
    return problems


def entry_problems(
    name: str, source: str, entry: ast.EntryType
) -> list[str]:
    if isinstance(entry, ast.Junk) and entry.span:
        line = line_of(source, entry.span.start)
        return [f"{name}:{line} is not valid Fluent"]
    if not isinstance(entry, ast.Message | ast.Term):
        return []
    if entry.id.name.startswith(COMPARES_WITH_FIREFOX):
        return []
    if not any(OLD_NAME.search(text) for text in shown_texts(entry)):
        return []
    return [f"{name}: {entry.id.name} shows the word Firefox"]


def find_problems() -> list[str]:
    return resource_problems()
