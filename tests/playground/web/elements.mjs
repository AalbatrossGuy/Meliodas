export function element(tag, properties = {}, ...children) {
  const made = Object.assign(document.createElement(tag), properties);
  made.append(...children);
  return made;
}

export function resultLine() {
  const line = element("p", { className: "result" });
  line.setAttribute("role", "status");
  return {
    line,
    say(text, state = "") {
      line.textContent = text;
      line.dataset.state = state;
    },
  };
}

export function linkButton(label, href, properties = {}) {
  return element("a", { className: "button", href, ...properties }, label);
}
