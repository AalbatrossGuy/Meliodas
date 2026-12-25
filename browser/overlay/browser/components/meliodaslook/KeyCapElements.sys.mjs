export function createKeyCaps(document, caps) {
  return caps.map(cap => {
    const element = document.createElement("kbd");
    element.className = "key-cap";
    element.textContent = cap;
    return element;
  });
}
