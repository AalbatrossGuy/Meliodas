import { comparison } from "chrome://browser/content/meliodastransparency/comparison.mjs";
import {
  create,
  dayTime,
  factRows,
  row,
  shownLongDay,
  shownMoment,
  sourceLink,
  text,
} from "chrome://browser/content/meliodastransparency/factRows.mjs";
import { logRows } from "chrome://browser/content/meliodastransparency/logRows.mjs";

const PARTS = "moz-src:///browser/components/meliodastransparency";
const { FirefoxReleases } = ChromeUtils.importESModule(
  `${PARTS}/FirefoxReleases.sys.mjs`
);
const { InstallLog } = ChromeUtils.importESModule(`${PARTS}/InstallLog.sys.mjs`);
const { OwnReleases } = ChromeUtils.importESModule(
  `${PARTS}/OwnReleases.sys.mjs`
);
const { areReportsNeverSent, checkReports } = ChromeUtils.importESModule(
  `${PARTS}/ReportChecks.sys.mjs`
);
const { securityFixes } = ChromeUtils.importESModule(
  `${PARTS}/SecurityFixes.sys.mjs`
);
const { updateKey } = ChromeUtils.importESModule(`${PARTS}/UpdateKey.sys.mjs`);
const { updatesItself } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasupdate/UpdateChecker.sys.mjs"
);

const PANE = "paneTransparency";
const SEARCH_PANE = "paneSearchResults";
const UPDATES_PANE = "paneAbout";
const UPDATE_STATES = new Set(["ready", "refused"]);
const shownParts = new Set();
let snapshot = null;

function newestRefusal(log) {
  const { appBuildID } = Services.appinfo;
  return log.find(
    ({ kind, buildId }) => kind === "refused" && buildId > appBuildID
  );
}

async function takeSnapshot() {
  await FirefoxReleases.load();
  const [ownReleases, log, readyUpdate, reports, key] = await Promise.all([
    OwnReleases.all(),
    InstallLog.entries(),
    InstallLog.readyUpdate(),
    checkReports(),
    updateKey(),
  ]);
  const engine = Services.appinfo.platformVersion;
  const { all: releases, checkedAt, hasFailed, isFresh } = FirefoxReleases;
  const fixes = securityFixes({
    engine,
    releases,
    checkedAt,
    hasFailed,
    isFresh,
    readyUpdate,
  });
  const isRefused = Boolean(newestRefusal(log)) && fixes.state !== "ready";
  snapshot = {
    engine,
    releases,
    ownReleases,
    log,
    reports,
    key,
    checkedAt,
    fixes,
    state: isRefused ? "refused" : fixes.state,
    areReportsFine: areReportsNeverSent(reports),
    isSelfUpdating: updatesItself(),
  };
}

async function refresh() {
  await takeSnapshot();
  shownParts.forEach(part => part.render());
}

async function checkAgain() {
  const checking = FirefoxReleases.check();
  shownParts.forEach(part => part.showChecking?.(true));
  await checking;
  await refresh();
  shownParts.forEach(part => part.showChecking?.(false));
}

async function open() {
  await refresh();
  if (!FirefoxReleases.isFresh) {
    await checkAgain();
  }
}

const WHEN_SHOWN = {
  [PANE]: open,
  [SEARCH_PANE]: refresh,
};

document.addEventListener("paneshown", async ({ detail }) => {
  try {
    await WHEN_SHOWN[detail.category]?.();
  } catch (error) {
    console.error("Transparency page failed", error);
  }
});

class TransparencyPart extends HTMLElement {
  connectedCallback() {
    shownParts.add(this);
    if (snapshot) {
      this.render();
    }
  }

  disconnectedCallback() {
    shownParts.delete(this);
  }

  replaceRows(place, rows) {
    const openRows = [...place.querySelectorAll("details[open]")].map(
      ({ dataset }) => dataset.row
    );
    const focused = document.activeElement?.closest("details")?.dataset.row;
    const hadFocus = place.contains(document.activeElement);
    place.replaceChildren(...rows);
    for (const part of rows) {
      part.open = openRows.includes(part.dataset.row);
      if (hadFocus && part.dataset.row === focused) {
        part.querySelector("summary").focus();
      }
    }
  }
}

class TransparencyAnswer extends TransparencyPart {
  #heading;
  #details;
  #button;
  #checked;
  #isChecking = false;

  connectedCallback() {
    if (!this.#heading) {
      this.build();
    }
    super.connectedCallback();
  }

  build() {
    this.#heading = text("strong", "", "transparency-answer", {
      state: "unchecked",
      count: 0,
    });
    this.#details = create("span", "transparency-answer-details");
    const message = create("div", "", this.#heading, this.#details);
    message.role = "status";
    this.#button = document.createElement("moz-button");
    this.#button.addEventListener("click", () => this.act());
    this.#checked = create("span", "transparency-note");
    this.append(
      message,
      create("div", "transparency-answer-check", this.#button, this.#checked)
    );
    this.labelButton();
  }

  labelButton() {
    const isUpdate = UPDATE_STATES.has(snapshot?.state);
    this.#button.type = snapshot?.state === "ready" ? "primary" : "default";
    document.l10n.setAttributes(
      this.#button,
      isUpdate ? "transparency-see-update" : "transparency-check"
    );
  }

  act() {
    if (UPDATE_STATES.has(snapshot?.state)) {
      window.gotoPref(UPDATES_PANE);
      return;
    }
    if (!this.#isChecking) {
      checkAgain().catch(console.error);
    }
  }

  showChecking(isChecking) {
    this.#isChecking = isChecking;
    if (!isChecking) {
      return;
    }
    document.l10n.setAttributes(this.#checked, "transparency-checking");
    if (!snapshot.checkedAt) {
      const checking = { state: "checking", count: 0 };
      document.l10n.setAttributes(
        this.#heading,
        "transparency-answer",
        checking
      );
      document.l10n.setAttributes(
        this.#details,
        "transparency-answer-checking"
      );
    }
  }

  render() {
    const { state, fixes, engine, checkedAt } = snapshot;
    const facts = {
      state,
      count: fixes.count,
      newest: fixes.newest || engine,
      hasNewer: fixes.newest ? "yes" : "no",
      version: fixes.version ?? "",
      since: fixes.since ? shownLongDay(dayTime(fixes.since)) : "",
      checked: checkedAt ? shownLongDay(checkedAt) : "",
    };
    this.dataset.state = state;
    document.l10n.setAttributes(this.#heading, "transparency-answer", facts);
    document.l10n.setAttributes(
      this.#details,
      `transparency-answer-${state}`,
      facts
    );
    this.labelButton();
    this.#checked.hidden = !checkedAt;
    if (checkedAt) {
      document.l10n.setAttributes(this.#checked, "transparency-checked", {
        date: shownMoment(checkedAt),
      });
    }
  }
}

class TransparencyFacts extends TransparencyPart {
  #comparison;

  render() {
    this.#comparison ??= row({
      id: "comparison",
      icon: "compare",
      title: text("strong", "", "transparency-compare"),
      value: text("span", "", "transparency-compare-value"),
      more: [...comparison(), sourceLink()],
    });
    this.replaceRows(this, [...factRows(snapshot), this.#comparison]);
  }
}

class TransparencyLog extends TransparencyPart {
  #rows;
  #isWhole = false;

  render() {
    this.#rows ??= create("div", "");
    const { count, shown } = logRows(snapshot, this.#isWhole);
    this.replaceRows(this.#rows, shown);
    this.replaceChildren(this.#rows);
    if (shown.length < count) {
      this.append(this.moreButton(count, shown.length));
    }
  }

  moreButton(count, firstNew) {
    const button = document.createElement("moz-button");
    button.type = "ghost";
    document.l10n.setAttributes(button, "transparency-log-all", { count });
    button.addEventListener("click", () => {
      this.#isWhole = true;
      this.render();
      this.#rows.children[firstNew].querySelector("summary").focus();
    });
    return button;
  }
}

customElements.define("transparency-answer", TransparencyAnswer);
customElements.define("transparency-facts", TransparencyFacts);
customElements.define("transparency-log", TransparencyLog);
