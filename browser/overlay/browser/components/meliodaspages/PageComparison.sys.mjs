import { readLivePage } from "moz-src:///browser/components/meliodaspages/LivePage.sys.mjs";

const GONE_STATUSES = [404, 410];
const MAX_PARAGRAPHS = 1500;
const BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, pre, td, th, blockquote, dt, dd";

function paragraphsIn(articleHtml) {
  const { body } = new DOMParser().parseFromString(articleHtml, "text/html");
  return [...body.querySelectorAll(BLOCKS)]
    .filter(block => !block.querySelector(BLOCKS))
    .map(block => block.textContent.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, MAX_PARAGRAPHS);
}

function sharedLengths(before, after) {
  const lengths = Array.from(
    { length: before.length + 1 },
    () => new Uint16Array(after.length + 1)
  );
  for (let row = before.length - 1; row >= 0; row--) {
    for (let column = after.length - 1; column >= 0; column--) {
      lengths[row][column] =
        before[row] === after[column]
          ? lengths[row + 1][column + 1] + 1
          : Math.max(lengths[row + 1][column], lengths[row][column + 1]);
    }
  }
  return lengths;
}

function differences(before, after) {
  const lengths = sharedLengths(before, after);
  const parts = [];
  let row = 0;
  let column = 0;
  while (row < before.length || column < after.length) {
    if (before[row] === after[column]) {
      parts.push({ kind: "same", text: before[row] });
      row++;
      column++;
    } else if (
      column === after.length ||
      (row < before.length &&
        lengths[row + 1][column] >= lengths[row][column + 1])
    ) {
      parts.push({ kind: "removed", text: before[row++] });
    } else {
      parts.push({ kind: "added", text: after[column++] });
    }
  }
  return parts;
}

export async function compareWithLive({ address, article }) {
  const live = await readLivePage(address).catch(error => {
    console.error("Reading the live page failed", error);
    return null;
  });
  if (!live) {
    return { problem: "unreachable" };
  }
  if (GONE_STATUSES.includes(live.status)) {
    return { problem: "gone" };
  }
  if (!live.article) {
    return { problem: "unreadable" };
  }
  const parts = differences(paragraphsIn(article), paragraphsIn(live.article));
  return { parts, hasChanges: parts.some(({ kind }) => kind !== "same") };
}
