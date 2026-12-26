const { noticeAddress, releaseNotesAddress } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodastransparency/FirefoxReleases.sys.mjs"
);
const { checkApp } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasaudit/AppCheck.sys.mjs"
);
const { firstReleaseWith } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodastransparency/OwnReleases.sys.mjs"
);

const ICONS = "chrome://browser/content/meliodaslook/icons";
const REPOSITORY = "https://git.vargoseus.com/aalbatrossguy/Meliodas";
const FILES = `${REPOSITORY}/src/branch/main`;
const AUDIT_PAGE = "about:meliodas-audit";
const COPIED_MS = 1600;

export function create(tag, className, ...children) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  element.append(...children);
  return element;
}

export function text(tag, className, l10nId, l10nArgs) {
  const element = create(tag, className);
  document.l10n.setAttributes(element, l10nId, l10nArgs);
  return element;
}

const formatWith = options => {
  const format = new Intl.DateTimeFormat("en-GB", options);
  return time => format.format(new Date(time));
};

export const shownDay = formatWith({ dateStyle: "medium" });
export const shownLongDay = formatWith({ day: "numeric", month: "long" });
export const shownMoment = formatWith({
  dateStyle: "medium",
  timeStyle: "short",
});

export function dayTime(date) {
  return new Date(`${date}T12:00`).getTime();
}

function icon(name, className) {
  const image = create("img", className);
  image.src = `${ICONS}/transparency-${name}.svg`;
  image.alt = "";
  return image;
}

function link(address, l10nId, l10nArgs) {
  const element = text("a", "transparency-link", l10nId, l10nArgs);
  element.href = address;
  element.addEventListener("click", event => {
    event.preventDefault();
    window.browsingContext.topChromeWindow.openTrustedLinkIn(address, "tab");
  });
  return element;
}

function actions(...children) {
  return create("div", "transparency-actions", ...children);
}

export function sourceLink() {
  return actions(link(REPOSITORY, "transparency-link-source"));
}

export function row({ id, icon: name, title, details, value, more }) {
  const names = create("span", "transparency-names", title);
  if (details) {
    names.append(details);
  }
  const summary = create(
    "summary",
    "",
    icon(name, "transparency-icon"),
    names,
    create("span", "transparency-value", value),
    icon("open", "transparency-turn")
  );
  const element = create(
    "details",
    "transparency-row",
    summary,
    create("div", "transparency-more", ...more)
  );
  element.dataset.row = id;
  return element;
}

export function facts(entries) {
  return create(
    "dl",
    "transparency-facts",
    ...entries.map(([name, value]) =>
      create("div", "", name, create("dd", "", value))
    )
  );
}

export function fact(l10nId, value, l10nArgs) {
  return [text("dt", "", l10nId, l10nArgs), value];
}

export function day(date) {
  return shownDay(dayTime(date));
}

function reportsRow({ reports, areReportsFine }) {
  const { servers } = reports;
  const result = (name, value) =>
    fact(
      `transparency-reports-${name}`,
      text("span", "", "transparency-reports-result", { result: value })
    );
  return row({
    id: "reports",
    icon: "reports",
    title: text("strong", "", "transparency-reports"),
    value: text("span", "", "transparency-reports-value", {
      result: areReportsFine ? "never" : "possible",
    }),
    more: [
      facts([
        result("usage", reports.usage),
        result("crashes", reports.crashes),
        result("studies", reports.studies),
        result("sponsors", reports.sponsors),
        fact(
          "transparency-reports-servers",
          text("span", "", "transparency-reports-servers-result", {
            result: servers.result,
            count: servers.count ?? 0,
            since: servers.since ? shownLongDay(servers.since) : "",
          })
        ),
      ]),
      text("p", "transparency-note", "transparency-reports-memory"),
      actions(
        link(AUDIT_PAGE, "transparency-link-connections"),
        link(`${FILES}/PRIVACY.md`, "transparency-link-privacy")
      ),
    ],
  });
}

function copyButton(value) {
  const button = document.createElement("moz-button");
  const label = l10nId => document.l10n.setAttributes(button, l10nId);
  label("transparency-key-copy");
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(value);
    label("transparency-key-copied");
    window.setTimeout(() => label("transparency-key-copy"), COPIED_MS);
  });
  return button;
}

function buildAppCheck() {
  const button = document.createElement("moz-button");
  document.l10n.setAttributes(button, "transparency-check-app");
  const result = create("span", "transparency-note");
  result.role = "status";
  button.addEventListener("click", async () => {
    document.l10n.setAttributes(result, "audit-app-checking");
    const answer = await checkApp().catch(error => {
      console.error("App check failed", error);
      return { result: "failed" };
    });
    document.l10n.setAttributes(result, "audit-app-result", answer);
  });
  return actions(button, result);
}

let shownAppCheck = null;

function appCheck() {
  if (Services.appinfo.OS !== "Darwin") {
    return [];
  }
  shownAppCheck ??= buildAppCheck();
  return [shownAppCheck];
}

function updatesRow({ key, isSelfUpdating }) {
  const way = isSelfUpdating ? "itself" : "package";
  return row({
    id: "updates",
    icon: "updates",
    title: text("strong", "", "transparency-updates"),
    value: text("span", "", "transparency-updates-value", { way }),
    more: [
      text("p", "", "transparency-updates-text", { way }),
      create(
        "div",
        "",
        text("p", "transparency-note", "transparency-key", { way }),
        create("code", "transparency-key", key.value)
      ),
      actions(
        copyButton(key.value),
        link(`${FILES}/${key.file}`, "transparency-link-key")
      ),
      ...appCheck(),
    ],
  });
}

export function fixesText({ fixes, level }) {
  return text("span", "", "transparency-fixes", {
    count: fixes,
    level: level || "none",
  });
}

export function releaseFacts(release, ownReleases) {
  const carrier = firstReleaseWith(release.version, ownReleases);
  const since = carrier
    ? text("span", "", "transparency-since-release", {
        date: day(carrier.date),
        version: carrier.version,
      })
    : text("span", "", "transparency-not-here");
  const address = release.notice
    ? noticeAddress(release.notice)
    : releaseNotesAddress(release.version);
  return create(
    "div",
    "transparency-release",
    text("strong", "", "transparency-firefox", { version: release.version }),
    facts([
      fact("transparency-released", day(release.date)),
      fact("transparency-since", since),
      fact("transparency-fixed", fixesText(release)),
    ]),
    actions(
      release.notice
        ? link(address, "transparency-link-notice", { notice: release.notice })
        : link(address, "transparency-link-notes")
    )
  );
}

function engineRow({ engine, releases, ownReleases }) {
  const fromHere = releases.filter(
    ({ version }) => Services.vc.compare(version, engine) >= 0
  );
  return row({
    id: "engine",
    icon: "engine",
    title: text("strong", "", "transparency-engine"),
    value: engine,
    more: fromHere.map(release => releaseFacts(release, ownReleases)),
  });
}

export function factRows(snapshot) {
  return [reportsRow(snapshot), updatesRow(snapshot), engineRow(snapshot)];
}
