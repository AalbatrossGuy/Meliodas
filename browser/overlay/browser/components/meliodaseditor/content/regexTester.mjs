const WORKER_ADDRESS =
  "chrome://browser/content/meliodaseditor/regexWorker.mjs";
const TIME_LIMIT_MS = 1000;
const TEST_DELAY_MS = 200;
const FLAGS = ["g", "i", "m", "s", "u"];

const element = id => document.getElementById(id);

function runWithLimit(question) {
  const worker = new Worker(WORKER_ADDRESS, { type: "module" });
  const { promise, resolve } = Promise.withResolvers();
  let timer = null;
  worker.addEventListener("message", ({ data }) => resolve(data));
  worker.addEventListener("error", ({ message }) =>
    resolve({ problem: message })
  );
  worker.postMessage(question);
  timer = setTimeout(() => resolve({ isTooSlow: true }), TIME_LIMIT_MS);
  return promise.finally(() => {
    clearTimeout(timer);
    worker.terminate();
  });
}

function highlighted(text, matches) {
  const nodes = [];
  let end = 0;
  for (const match of matches) {
    nodes.push(text.slice(end, match.start));
    const mark = document.createElement("mark");
    mark.textContent = match.text;
    nodes.push(mark);
    end = match.start + match.text.length;
  }
  nodes.push(text.slice(end));
  return nodes;
}

function matchRow({ text, groups, names }) {
  const row = document.createElement("li");
  const nameAt = index => Object.keys(names)[index];
  const isNamed = Object.keys(names).length === groups.length;
  const described = groups.map(
    (group, index) =>
      `${isNamed ? nameAt(index) : index + 1}: ${group ?? "–"}`
  );
  row.textContent = [JSON.stringify(text), ...described].join("   ");
  return row;
}

export class RegexTester {
  constructor(codeView) {
    this.codeView = codeView;
    this.testTimer = null;
    this.latestTest = 0;
    for (const id of ["regex-pattern", "regex-text"]) {
      element(id).addEventListener("input", () => this.testSoon());
    }
    element("regex-flags").append(
      ...FLAGS.map(flag => {
        const label = document.createElement("label");
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = flag;
        box.checked = flag === "g";
        box.addEventListener("change", () => this.testSoon());
        label.append(box, ` ${flag}`);
        return label;
      })
    );
  }

  open() {
    element("regex-text").value =
      this.codeView.selectedText() || element("regex-text").value;
    element("regex").showModal();
    element("regex-pattern").focus();
    this.testSoon();
  }

  testSoon() {
    clearTimeout(this.testTimer);
    this.testTimer = setTimeout(
      () => this.test().catch(console.error),
      TEST_DELAY_MS
    );
  }

  get flags() {
    return Array.from(
      element("regex-flags").querySelectorAll("input:checked"),
      ({ value }) => value
    ).join("");
  }

  async test() {
    const test = ++this.latestTest;
    const pattern = element("regex-pattern").value;
    const text = element("regex-text").value;
    const result = pattern
      ? await runWithLimit({ pattern, flags: this.flags, text })
      : { matches: [] };
    if (test !== this.latestTest) {
      return;
    }
    const { matches = [], problem = "", isTooSlow = false } = result;
    element("regex-result").replaceChildren(...highlighted(text, matches));
    element("regex-matches").replaceChildren(...matches.map(matchRow));
    const status = element("regex-status");
    if (problem) {
      status.removeAttribute("data-l10n-id");
      status.textContent = await document.l10n.formatValue(
        "editor-regex-problem",
        { problem }
      );
    } else if (isTooSlow) {
      document.l10n.setAttributes(status, "editor-regex-slow");
    } else {
      document.l10n.setAttributes(status, "editor-regex-count", {
        count: matches.length,
      });
    }
  }
}
