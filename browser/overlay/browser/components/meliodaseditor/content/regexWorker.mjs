const MAX_MATCHES = 1000;

self.addEventListener("message", ({ data: { pattern, flags, text } }) => {
  try {
    const expression = new RegExp(
      pattern,
      flags.includes("g") ? flags : `${flags}g`
    );
    const matches = [];
    for (const match of text.matchAll(expression)) {
      matches.push({
        start: match.index,
        text: match[0],
        groups: match.slice(1),
        names: match.groups ? { ...match.groups } : {},
      });
      if (!flags.includes("g") || matches.length === MAX_MATCHES) {
        break;
      }
    }
    self.postMessage({ matches });
  } catch (error) {
    self.postMessage({ problem: error.message });
  }
});
