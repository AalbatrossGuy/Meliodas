export function fitNotice(notice) {
  const text = notice.renderRoot?.querySelector(".text-container");
  const actions = notice.renderRoot?.querySelector(".actions");
  if (!text || !actions) {
    return;
  }
  const hasChoices = notice.buttonContainer.childElementCount > 0;
  notice.toggleAttribute("no-choices", !hasChoices);
  notice.removeAttribute("stacked");
  const isBelow =
    actions.getBoundingClientRect().top >=
    text.getBoundingClientRect().bottom - 1;
  notice.toggleAttribute("stacked", hasChoices && isBelow);
}

export function keepShape(notice) {
  const { ResizeObserver } = notice.documentGlobal;
  const sizes = new ResizeObserver(() => fitNotice(notice));
  sizes.observe(notice.parentNode);
  sizes.observe(notice.buttonContainer);
}
