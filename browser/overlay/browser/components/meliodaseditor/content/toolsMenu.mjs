const NEXT_ITEM = {
  ArrowDown: (index, count) => (index + 1) % count,
  ArrowUp: (index, count) => (index > 0 ? index : count) - 1,
  Home: () => 0,
  End: (index, count) => count - 1,
};

export function startToolsMenu(button, menu) {
  const items = () =>
    Array.from(menu.querySelectorAll('[role="menuitem"]')).filter(
      item => !item.disabled && item.checkVisibility()
    );
  let isOpenedByKeyboard = false;
  const close = () => {
    button.focus();
    menu.hidePopover();
  };
  menu.addEventListener("toggle", ({ newState }) => {
    const isOpen = newState === "open";
    button.setAttribute("aria-expanded", isOpen);
    if (isOpen && !menu.contains(document.activeElement)) {
      const target = isOpenedByKeyboard ? items()[0] : menu;
      target?.focus();
    }
  });
  button.addEventListener("click", ({ detail }) => {
    isOpenedByKeyboard = detail === 0;
  });
  button.addEventListener("keydown", event => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") {
      return;
    }
    event.preventDefault();
    menu.showPopover();
    items()
      .at(event.key === "ArrowUp" ? -1 : 0)
      ?.focus();
  });
  menu.addEventListener("keydown", event => {
    if (event.key === "Tab" || event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    const nextIndex = NEXT_ITEM[event.key];
    if (nextIndex) {
      event.preventDefault();
      const choices = items();
      const index = choices.indexOf(document.activeElement);
      choices[nextIndex(index, choices.length)]?.focus();
    }
  });
  menu.addEventListener(
    "click",
    ({ target }) => {
      if (target.closest('[role="menuitem"]')) {
        close();
      }
    },
    { capture: true }
  );
}
