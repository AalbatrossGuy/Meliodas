import MarkdownIt from "markdown-it";

const renderer = new MarkdownIt({ html: false, linkify: true });

export function renderMarkdown(text) {
  return renderer.render(text);
}
