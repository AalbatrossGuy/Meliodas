from collections.abc import Iterator
from pathlib import Path

from fluent.syntax import FluentParser, ast, visitor


class TextCollector(visitor.Visitor):
    def __init__(self) -> None:
        super().__init__()
        self.texts: list[str] = []

    def visit_TextElement(self, node: ast.TextElement) -> None:
        self.texts.append(node.value)

    def visit_StringLiteral(self, node: ast.StringLiteral) -> None:
        self.texts.append(node.value)


def parse_resource(path: Path) -> ast.Resource:
    return FluentParser(with_spans=True).parse(
        path.read_text(encoding="utf-8")
    )


def messages(resource: ast.Resource) -> Iterator[ast.Message]:
    for entry in resource.body:
        if isinstance(entry, ast.Message):
            yield entry


def shown_texts(entry: ast.Message | ast.Term) -> list[str]:
    collector = TextCollector()
    collector.visit(entry)
    return collector.texts
