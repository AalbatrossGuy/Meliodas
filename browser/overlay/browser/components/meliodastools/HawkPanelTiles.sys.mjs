import { createElement } from "moz-src:///browser/components/meliodastools/HawkPanelElements.sys.mjs";

const SEGMENT_LIMIT = 12;
const TOP_DOMAINS = 3;

function block(document, className, children = []) {
  return createElement(document, "div", { class: className }, children);
}

function figure(document, caption) {
  const number = block(document, "hawk-figure-number");
  return {
    number,
    element: block(document, "hawk-figure", [
      number,
      block(document, "hawk-figure-caption", [caption]),
    ]),
  };
}

function createNumbers(document, translate) {
  const here = figure(document, translate("hawk-blocked-here"));
  const allTime = figure(document, translate("hawk-blocked-all-time"));
  const bar = block(document, "hawk-bar");
  bar.setAttribute("aria-hidden", "true");
  const sentence = block(document, "hawk-bar-sentence");
  const element = block(document, "hawk-numbers hawk-tile", [
    block(document, "hawk-figures", [here.element, allTime.element]),
    bar,
    sentence,
  ]);
  return { element, here: here.number, allTime: allTime.number, bar, sentence };
}

function createDomains(document, translate) {
  const count = block(document, "hawk-domains-count");
  const list = createElement(document, "ul", { class: "hawk-domain-list" });
  const more = createElement(document, "button", {
    type: "button",
    class: "hawk-domains-more",
    "aria-expanded": "false",
  });
  const heading = block(document, "hawk-domains-heading", [
    block(document, "hawk-heading", [translate("hawk-domains-title")]),
    count,
  ]);
  const element = block(document, "hawk-domains hawk-tile", [
    heading,
    list,
    more,
  ]);
  return { element, count, list, more };
}

function createTotal(document, translate) {
  const number = block(document, "hawk-total-number");
  const element = block(document, "hawk-total hawk-tile", [
    number,
    block(document, "hawk-total-caption", [
      translate("hawk-blocked-all-time"),
    ]),
  ]);
  return { element, number };
}

export function createTiles(document, translate, realName) {
  const more = createElement(document, "button", {
    type: "button",
    class: "hawk-expander",
    "aria-expanded": "false",
  });
  const tiles = {
    numbers: createNumbers(document, translate),
    domains: createDomains(document, translate),
    total: createTotal(document, translate),
    more,
  };
  document
    .querySelector("#main")
    .append(
      tiles.numbers.element,
      tiles.domains.element,
      tiles.total.element,
      more,
      block(document, "hawk-credit", [
        translate("hawk-credit", { tool: realName }),
      ])
    );
  return tiles;
}

function sentenceFor(translate, { total, blockedCount }) {
  if (!total) {
    return translate("hawk-domains-none");
  }
  if (!blockedCount) {
    return translate("hawk-domains-all-allowed", { total });
  }
  return translate("hawk-domains-blocked", { blocked: blockedCount, total });
}

function renderBar(bar, { total, blockedCount }) {
  const isContinuous = total > SEGMENT_LIMIT || !total;
  bar.classList.toggle("hawk-bar-continuous", isContinuous);
  const count = isContinuous ? 1 : total;
  const segments = Array.from({ length: count }, (_, index) =>
    block(bar.ownerDocument, index < blockedCount ? "hawk-blocked" : "")
  );
  if (isContinuous && total) {
    const fill = block(bar.ownerDocument, "hawk-bar-fill");
    fill.style.width = `${(100 * blockedCount) / total}%`;
    segments[0].className = "";
    segments[0].append(fill);
  }
  bar.replaceChildren(...segments);
}

export function renderNumbers(tiles, translate, popup, summary) {
  const blockedHere = popup.pageCounts?.blocked.any ?? 0;
  const allTime = popup.globalBlockedRequestCount.toLocaleString();
  tiles.numbers.here.textContent = blockedHere.toLocaleString();
  tiles.numbers.allTime.textContent = allTime;
  tiles.total.number.textContent = allTime;
  tiles.numbers.sentence.textContent = sentenceFor(translate, summary);
  renderBar(tiles.numbers.bar, summary);
}

function domainRow(document, translate, { name, blocked }) {
  const row = createElement(
    document,
    "li",
    {
      class: blocked ? "hawk-blocked" : "",
      "aria-label": translate("hawk-domain-row", { domain: name, blocked }),
    },
    [
      createElement(document, "span", { class: "hawk-dot" }),
      createElement(document, "span", { class: "hawk-domain-name" }, [name]),
      createElement(document, "span", { class: "hawk-domain-count" }, [
        blocked ? blocked.toLocaleString() : "",
      ]),
    ]
  );
  row.title = name;
  return row;
}

function moreLabel(translate, shown, hidden) {
  const count = hidden.length;
  if (!shown.length) {
    return translate("hawk-domains-only-allowed", { count });
  }
  if (hidden.some(domain => domain.blocked)) {
    return translate("hawk-domains-more", { count });
  }
  return translate("hawk-domains-more-allowed", { count });
}

export function renderDomains(tiles, translate, summary, showsAll) {
  const { element, count, list, more } = tiles.domains;
  const { domains, total, blockedCount } = summary;
  element.classList.toggle("hawk-empty", !total);
  count.textContent = translate("hawk-domains-count", {
    blocked: blockedCount,
    total,
  });
  const top = domains.slice(0, TOP_DOMAINS).filter(domain => domain.blocked);
  const hidden = domains.slice(top.length);
  const shown = showsAll ? domains : top;
  list.replaceChildren(
    ...shown.map(domain => domainRow(list.ownerDocument, translate, domain))
  );
  more.hidden = !hidden.length;
  more.setAttribute("aria-expanded", String(showsAll));
  more.textContent = showsAll
    ? translate("hawk-domains-fewer")
    : moreLabel(translate, top, hidden);
}
