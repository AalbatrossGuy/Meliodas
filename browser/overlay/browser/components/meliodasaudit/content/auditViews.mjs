const { BuiltInTools } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs"
);
const {
  BROWSER_OWNER,
  CERTIFICATE_CHECK,
  OPEN_SITE,
  SAVED_FILE,
  SITE_ICON,
} = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasaudit/ConnectionLog.sys.mjs"
);

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "UTC",
});
const timeFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
});
const UNNAMED_HOSTS = {
  [CERTIFICATE_CHECK]: { id: "audit-certificate-check" },
  [OPEN_SITE]: { id: "audit-open-site" },
  [SAVED_FILE]: { id: "audit-saved-file" },
  [SITE_ICON]: { id: "audit-site-icon" },
};
const BYTE_UNITS = ["byte", "kilobyte", "megabyte", "gigabyte"];

export function formatBytes(bytes) {
  const step = bytes
    ? Math.min(Math.floor(Math.log10(bytes) / 3), BYTE_UNITS.length - 1)
    : 0;
  return new Intl.NumberFormat(undefined, {
    style: "unit",
    unit: BYTE_UNITS[step],
    unitDisplay: step ? "short" : "long",
    maximumFractionDigits: 1,
  }).format(bytes / 1000 ** step);
}

function cell(text, className = "") {
  const element = document.createElement("span");
  element.className = className;
  if (typeof text === "string") {
    element.textContent = text;
  } else {
    document.l10n.setAttributes(element, text.id, text.args);
  }
  return element;
}

function row(name, { purpose, actions = [], numbers, className = "" }) {
  const item = document.createElement("li");
  item.className = `row ${className}`;
  const names = document.createElement("span");
  names.className = "names";
  const title = document.createElement("strong");
  title.append(cell(name));
  names.append(title, ...(purpose ? [cell(purpose, "purpose meta")] : []));
  item.append(names, ...actions, ...numbers.map(text => cell(text, "number meta")));
  return item;
}

function expectedActions(host, onExpected) {
  const actions = document.createElement("div");
  actions.className = "actions";
  const button = document.createElement("button");
  document.l10n.setAttributes(button, "audit-expected");
  button.addEventListener("click", () => onExpected(host));
  actions.append(button);
  return actions;
}

function hostRow(entry, onExpected) {
  const { host, requests, bytesSent, lastDay, purpose, isFine } = entry;
  return row(UNNAMED_HOSTS[host] ?? host, {
    purpose: {
      id: "audit-purpose",
      args: { purpose: purpose ?? (isFine ? "expected" : "unknown") },
    },
    actions: isFine ? [] : [expectedActions(host, onExpected)],
    numbers: [
      { id: "audit-requests", args: { count: requests } },
      { id: "audit-sent", args: { size: formatBytes(bytesSent) } },
      dayFormat.format(new Date(lastDay)),
    ],
    className: isFine ? "" : "needs-look",
  });
}

function ownerName(owner) {
  if (owner === BROWSER_OWNER) {
    return { id: "audit-owner-browser" };
  }
  return (
    BuiltInTools.get(owner)?.name ??
    WebExtensionPolicy.getByID(owner)?.name ??
    owner
  );
}

export function ownerSections(hosts, onExpected) {
  const byOwner = Object.groupBy(hosts, ({ owner }) => owner);
  return Object.entries(byOwner).map(([owner, entries]) => {
    const section = document.createElement("section");
    section.className = "owner";
    const heading = document.createElement("h2");
    heading.className = "group";
    heading.append(cell(ownerName(owner)));
    const list = document.createElement("ul");
    list.className = "rows";
    const sorted = entries.sort(
      (first, second) =>
        first.isFine - second.isFine || second.requests - first.requests
    );
    list.append(...sorted.map(entry => hostRow(entry, onExpected)));
    section.append(heading, list);
    return section;
  });
}

export function connectionRow({ address, hosts, received, sent }) {
  return row(hosts.join(", ") || address, {
    numbers: [
      { id: "audit-sent", args: { size: formatBytes(sent) } },
      { id: "audit-received", args: { size: formatBytes(received) } },
    ],
  });
}

export function deviceRow({ id, name, platform, last_seen: lastSeen }) {
  const readable = platform ? [name, platform] : [id];
  return row(readable[0], {
    numbers: [...readable.slice(1), timeFormat.format(new Date(lastSeen))],
  });
}

export function collectionRow({ collection, records, bytes }) {
  return row(
    { id: "audit-collection", args: { collection } },
    {
      numbers: [
        { id: "audit-records", args: { count: records } },
        formatBytes(bytes),
      ],
    }
  );
}
