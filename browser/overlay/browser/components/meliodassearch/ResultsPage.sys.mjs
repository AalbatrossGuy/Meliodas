const LEVEL_ORDER = { raised: 0, normal: 1, lowered: 2, hidden: 3 };
const RESULT = "article.result";
const RESULT_LINK = "h3 a[href], a.url_header[href]";

const BUTTON_STYLE = {
  margin: "8px 0",
  padding: "8px 14px",
  border: "1px solid",
  borderRadius: "10px",
  background: "transparent",
  color: "inherit",
  font: "inherit",
  cursor: "pointer",
};

function siteOfLink(link) {
  const url = URL.parse(link.href);
  return url && /^https?:$/.test(url.protocol)
    ? Services.eTLD.getSchemelessSite(url.URI)
    : "";
}

export class ResultsPage {
  constructor(document, hiddenLabel) {
    this.document = document;
    this.list = document.getElementById("urls");
    this.hiddenLabel = hiddenLabel;
    this.results = [];
    this.batchCount = 0;
    this.buttons = new Map();
    this.shownBatches = new Set();
  }

  static isResultsPage(document) {
    const generator = document.querySelector("meta[name=generator]")?.content;
    return Boolean(
      /^searxng\//i.test(generator ?? "") &&
        document.querySelector(`#urls > ${RESULT}`)
    );
  }

  collect() {
    const known = new Set(this.results.map(({ article }) => article));
    const added = [...this.list.querySelectorAll(`:scope > ${RESULT}`)].filter(
      article => !known.has(article)
    );
    if (!added.length) {
      return false;
    }
    const batch = this.batchCount++;
    for (const article of added) {
      const link = article.querySelector(RESULT_LINK);
      this.results.push({
        article,
        batch,
        order: this.results.length,
        site: link ? siteOfLink(link) : "",
      });
    }
    return true;
  }

  arrange(levels) {
    this.levels = levels;
    for (let batch = 0; batch < this.batchCount; batch++) {
      this.arrangeBatch(batch);
    }
  }

  levelOf({ site }) {
    return this.levels[site] ?? "normal";
  }

  arrangeBatch(batch) {
    const inOrder = this.results.filter(result => result.batch === batch);
    const wanted = inOrder.toSorted(
      (first, second) =>
        LEVEL_ORDER[this.levelOf(first)] - LEVEL_ORDER[this.levelOf(second)] ||
        first.order - second.order
    );
    const shown = this.shownResults(batch);
    if (wanted.some((result, index) => result !== shown[index])) {
      this.move(shown, wanted);
    }
    const hidden = wanted.filter(result => this.levelOf(result) === "hidden");
    const isOpen = this.shownBatches.has(batch);
    for (const result of inOrder) {
      result.article.style.display =
        hidden.includes(result) && !isOpen ? "none" : "";
    }
    this.updateButton(batch, isOpen ? 0 : hidden.length, wanted.at(-1));
  }

  shownResults(batch) {
    const byArticle = new Map(
      this.results.map(result => [result.article, result])
    );
    return [...this.list.children]
      .map(element => byArticle.get(element))
      .filter(result => result?.batch === batch);
  }

  move(shown, wanted) {
    const places = shown.map(({ article }) => {
      const place = this.document.createComment("");
      article.replaceWith(place);
      return place;
    });
    places.forEach((place, index) => place.replaceWith(wanted[index].article));
  }

  updateButton(batch, count, lastResult) {
    this.buttons.get(batch)?.remove();
    if (!count) {
      return;
    }
    const button = this.document.createElement("button");
    button.type = "button";
    button.textContent = this.hiddenLabel(count);
    Object.assign(button.style, BUTTON_STYLE);
    button.addEventListener("click", () => {
      this.shownBatches.add(batch);
      this.arrangeBatch(batch);
    });
    lastResult.article.after(button);
    this.buttons.set(batch, button);
  }

  visibleResults() {
    const byArticle = new Map(
      this.results.map(result => [result.article, result])
    );
    return [...this.list.children]
      .map(element => byArticle.get(element))
      .filter(result => result?.site && result.article.style.display !== "none");
  }

  clicked(target) {
    const link = target.closest?.(RESULT_LINK);
    const article = link?.closest(RESULT);
    const visible = this.visibleResults();
    const position = visible.findIndex(result => result.article === article);
    if (position === -1) {
      return null;
    }
    const { site } = visible[position];
    const above = visible
      .slice(0, position)
      .filter(result => this.levelOf(result) !== "lowered")
      .map(result => result.site);
    return {
      site,
      position,
      skipped: [...new Set(above)].filter(other => other !== site),
    };
  }
}
