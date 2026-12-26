const { createElement, createIcon, createText } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasupdate/UpdateWords.sys.mjs"
);

const answer = window.arguments[0];
const { text, downloads, privateWindows } = answer.losses;
const canKeep = Boolean(text?.canKeep);

function foundLosses() {
  const found = [];
  if (text) {
    const kind = text.canKeep ? "text" : "short-text";
    found.push({ kind, icon: "text", details: text });
  }
  if (downloads.length) {
    const [{ name, percent }] = downloads;
    const isMeasured = downloads.length === 1 && percent !== null;
    const details = {
      count: downloads.length,
      name,
      percent: percent ?? 0,
      measured: isMeasured ? "yes" : "no",
    };
    found.push({ kind: "download", icon: "file", details });
  }
  if (privateWindows) {
    const details = { count: privateWindows };
    found.push({ kind: "private", icon: "private", details });
  }
  return found;
}

function lossRow({ kind, icon, details }, isAlone) {
  const words = createElement(document, "div", "");
  if (!isAlone || kind === "download") {
    words.append(
      createText(document, "strong", "", `update-loss-${kind}`, details)
    );
  }
  words.append(
    createText(document, "span", "", `update-loss-${kind}-details`, details)
  );
  return createElement(document, "li", "", createIcon(document, icon), words);
}

function choiceButton(choice, type) {
  const button = document.createElement("moz-button");
  button.type = type;
  document.l10n.setAttributes(button, `update-choice-${choice || "cancel"}`);
  button.addEventListener("click", () => {
    answer.choice = choice === "discard" ? "restart" : choice;
    window.close();
  });
  return button;
}

function choices() {
  const waiting = downloads.length ? ["wait"] : [];
  const names = canKeep
    ? ["keep", "discard", ...waiting]
    : [...waiting, "restart"];
  return [...names, ""].map((name, index) =>
    choiceButton(name, index ? "default" : "primary")
  );
}

const losses = foundLosses();
if (losses.length === 1) {
  document.l10n.setAttributes(
    document.getElementById("title"),
    `update-question-${losses[0].kind}`,
    losses[0].details
  );
}
document
  .getElementById("losses")
  .append(...losses.map(loss => lossRow(loss, losses.length === 1)));
document.getElementById("choices").append(...choices());
document.addEventListener("keydown", ({ key }) => {
  if (key === "Escape") {
    window.close();
  }
});
