import { FEATURES } from "./features.mjs";
import { LIVE_TESTS } from "./live-tests.mjs";
import { element } from "./elements.mjs";

const STORAGE_KEY = "meliodas-test-site";
const answers = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

function showProgress() {
  const all = Object.values(answers);
  const done = all.filter(({ verdict }) => verdict).length;
  const bugs = all.filter(({ verdict }) => verdict === "bug").length;
  document.getElementById("progress").textContent =
    `${done} of ${FEATURES.length} checked, ${bugs} with bugs`;
  for (const { id } of FEATURES) {
    const link = document.querySelector(`nav a[href="#${id}"]`);
    link.dataset.verdict = answers[id]?.verdict ?? "";
  }
}

function keep(id, change) {
  answers[id] = { ...answers[id], ...change };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(answers));
  showProgress();
}

function verdictControls({ id, title }) {
  const note = element("textarea", {
    rows: 2,
    placeholder: "What went wrong?",
    autocomplete: "off",
    value: answers[id]?.note ?? "",
    hidden: answers[id]?.verdict !== "bug",
    oninput: () => keep(id, { note: note.value }),
  });
  note.setAttribute("aria-label", `Notes about ${title}`);
  const buttons = [
    ["works", "Works"],
    ["bug", "Bug"],
  ].map(([verdict, label]) => {
    const button = element("button", { className: verdict }, label);
    button.addEventListener("click", () => {
      const isSame = answers[id]?.verdict === verdict;
      keep(id, { verdict: isSame ? "" : verdict });
      showChoice();
    });
    return [verdict, button];
  });
  function showChoice() {
    for (const [verdict, button] of buttons) {
      button.setAttribute("aria-pressed", answers[id]?.verdict === verdict);
    }
    note.hidden = answers[id]?.verdict !== "bug";
  }
  showChoice();
  return element(
    "div",
    { className: "verdict" },
    ...buttons.map(([, button]) => button),
    note
  );
}

function featureCard(feature) {
  const { id, title, steps, expected, live } = feature;
  const card = element(
    "section",
    { className: "card", id },
    element("h3", {}, title),
    element("ol", {}, ...steps.map(step => element("li", {}, step))),
    element("p", { className: "expected" }, expected)
  );
  if (live) {
    card.append(element("div", { className: "live" }, ...LIVE_TESTS[live]()));
  }
  card.append(verdictControls(feature));
  return card;
}

function report() {
  const lines = FEATURES.filter(({ id }) => answers[id]?.verdict).map(
    ({ id, title }) => {
      const { verdict, note } = answers[id];
      return verdict === "bug"
        ? `- BUG: ${title}. ${note || "No notes"}`
        : `- Works: ${title}`;
    }
  );
  return [`Meliodas test report, ${new Date().toLocaleString()}`, ...lines].join(
    "\n"
  );
}

const groups = Map.groupBy(FEATURES, ({ group }) => group);
for (const [group, features] of groups) {
  document
    .getElementById("contents")
    .append(
      element("h2", {}, group),
      ...features.map(({ id, title }) =>
        element("a", { href: `#${id}` }, title)
      )
    );
  document
    .getElementById("features")
    .append(element("h2", {}, group), ...features.map(featureCard));
}
showProgress();

document.getElementById("copy-report").addEventListener("click", async () => {
  await navigator.clipboard.writeText(report());
  document.getElementById("copied").textContent =
    "Copied. Paste it to Claude.";
});
document.getElementById("start-over").addEventListener("click", () => {
  if (confirm("Clear all your answers and notes?")) {
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  }
});
