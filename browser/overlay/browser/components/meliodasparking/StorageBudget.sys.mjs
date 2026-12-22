function sizeOf([name, value]) {
  return name.length + value.length;
}

export function withinBudget(entries, maxLength) {
  const smallestFirst = Object.entries(entries).sort(
    (first, second) => sizeOf(first) - sizeOf(second)
  );
  const kept = {};
  let remaining = maxLength;
  for (const entry of smallestFirst) {
    remaining -= sizeOf(entry);
    if (remaining < 0) {
      return { kept, isComplete: false };
    }
    kept[entry[0]] = entry[1];
  }
  return { kept, isComplete: true };
}
