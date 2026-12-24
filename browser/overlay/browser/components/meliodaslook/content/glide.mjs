function timingOf(element) {
  const style = getComputedStyle(element);
  return {
    duration: parseFloat(style.getPropertyValue("--meliodas-smooth")),
    easing: style.getPropertyValue("--meliodas-ease"),
  };
}

function placeOfChoice(group) {
  const chosen = group.querySelector('[aria-pressed="true"]');
  if (!chosen) {
    return null;
  }
  const { offsetLeft, offsetWidth } = chosen;
  return {
    left: `${offsetLeft}px`,
    right: `${group.clientWidth - offsetLeft - offsetWidth}px`,
  };
}

export function glideChoice(group, change) {
  const from = placeOfChoice(group);
  change();
  if (!from) {
    return;
  }
  group.animate([from, placeOfChoice(group)], {
    ...timingOf(group),
    pseudoElement: "::before",
  });
}

export function glideHeight(box, change) {
  const from = box.offsetHeight;
  change();
  const timing = timingOf(box);
  box.animate(
    [
      { height: `${from}px`, overflow: "clip" },
      { height: `${box.offsetHeight}px`, overflow: "clip" },
    ],
    timing
  );
  for (const shown of box.children) {
    shown.animate([{ opacity: 0 }, { opacity: 1 }], timing);
  }
}
