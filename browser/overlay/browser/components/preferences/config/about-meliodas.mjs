import { Preferences } from "chrome://global/content/preferences/Preferences.mjs";
import { SettingGroupManager } from "chrome://browser/content/preferences/config/SettingGroupManager.mjs";

const { BuiltInTools } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodastools/BuiltInTools.sys.mjs"
);

const LOGO = "chrome://branding/content/about-logo.svg";
const REPOSITORY = "https://github.com/AalbatrossGuy/Meliodas";
const SITE = "https://vargoseus.com";
const MAKER_LINKS = [
  ["about-maker-website", SITE],
  ["about-maker-github", "https://github.com/AalbatrossGuy"],
  ["about-maker-page", "https://aalbatrossguy.vargoseus.com"],
  ["about-maker-socials", "https://socials.vargoseus.com"],
];
const LINKS = [
  ["about-link-source", REPOSITORY, "github.com"],
  ["about-link-privacy", `${REPOSITORY}/blob/main/PRIVACY.md`, "PRIVACY.md"],
  ["about-link-report", `${REPOSITORY}/issues`, "github.com"],
  ["about-link-licences", "about:license", "about:license"],
];
const MAC_VERSION_FILE = "/System/Library/CoreServices/SystemVersion.plist";
const MAC_VERSION = /<key>ProductVersion<\/key>\s*<string>([\d.]+)</;
const COPIED_MS = 1600;
const PROCESSORS = { aarch64: "ARM, 64-bit", x86_64: "Intel or AMD, 64-bit" };

window.MozXULElement.insertFTLIfNeeded("browser/meliodasAbout.ftl");

function create(tag, className, ...children) {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  element.append(...children);
  return element;
}

function text(tag, className, l10nId, l10nArgs) {
  const element = create(tag, className);
  document.l10n.setAttributes(element, l10nId, l10nArgs);
  return element;
}

function link(address, className, ...children) {
  const element = create("a", className, ...children);
  element.href = address;
  element.addEventListener("click", event => {
    event.preventDefault();
    window.browsingContext.topChromeWindow.openTrustedLinkIn(address, "tab");
  });
  return element;
}

function version() {
  return Services.prefs.getStringPref("meliodas.version", "");
}

function buildDate() {
  const [, year, month, day, hour, minute] =
    /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)/.exec(Services.appinfo.appBuildID);
  return new Date(year, month - 1, day, hour, minute).toLocaleString(
    undefined,
    { dateStyle: "long", timeStyle: "short" }
  );
}

async function systemName() {
  if (Services.appinfo.OS !== "Darwin") {
    const { sysinfo } = Services;
    return `${sysinfo.getProperty("name")} ${sysinfo.getProperty("version")}`;
  }
  const details = await IOUtils.readUTF8(MAC_VERSION_FILE).catch(() => "");
  return `macOS ${MAC_VERSION.exec(details)?.[1] ?? ""}`.trim();
}

function processorName() {
  const [family] = Services.appinfo.XPCOMABI.split("-");
  if (Services.appinfo.OS === "Darwin" && family === "aarch64") {
    return "Apple silicon";
  }
  return PROCESSORS[family] ?? family;
}

async function versionDetails() {
  const { appinfo } = Services;
  return [
    ["about-detail-version", version()],
    ["about-detail-built", buildDate()],
    ["about-detail-build", appinfo.appBuildID],
    ["about-detail-engine", `Gecko ${appinfo.platformVersion}`],
    ["about-detail-system", await systemName()],
    ["about-detail-processor", processorName()],
  ];
}

class AboutHero extends HTMLElement {
  connectedCallback() {
    const logo = create("img", "about-logo");
    logo.src = LOGO;
    logo.alt = "";
    const site = link(SITE, "about-site", SITE);
    this.replaceChildren(
      logo,
      create(
        "div",
        "about-title",
        create("h2", "about-name", "Meliodas"),
        text("p", "about-version", "about-version", { version: version() }),
        text("p", "about-summary", "about-summary"),
        site
      )
    );
  }
}

class AboutDetails extends HTMLElement {
  async connectedCallback() {
    const details = await versionDetails();
    const list = create("dl", "about-details-list");
    for (const [l10nId, value] of details) {
      list.append(
        create("div", "", text("dt", "", l10nId), create("dd", "", value))
      );
    }
    const button = document.createElement("moz-button");
    document.l10n.setAttributes(button, "about-copy");
    button.addEventListener("click", () => this.copy(button, details));
    this.replaceChildren(list, button);
  }

  async copy(button, details) {
    const labels = await document.l10n.formatValues(
      details.map(([id]) => ({ id }))
    );
    const lines = details.map(([, value], index) => `${labels[index]}: ${value}`);
    await navigator.clipboard.writeText(["Meliodas", ...lines].join("\n"));
    document.l10n.setAttributes(button, "about-copied");
    window.setTimeout(
      () => document.l10n.setAttributes(button, "about-copy"),
      COPIED_MS
    );
  }
}

class AboutLinks extends HTMLElement {
  connectedCallback() {
    this.replaceChildren(
      ...LINKS.map(([l10nId, address, shown]) =>
        link(
          address,
          "about-link",
          text("strong", "", l10nId),
          create("span", "", shown)
        )
      )
    );
  }
}

class AboutParts extends HTMLElement {
  connectedCallback() {
    this.replaceChildren(
      ...BuiltInTools.all.map(({ name, realName, credit, icon }) => {
        const picture = create("img");
        picture.src = icon;
        picture.alt = "";
        const maker = text("span", "", "about-part", { realName, credit });
        return create(
          "div",
          "about-part",
          picture,
          create("div", "", create("strong", "", name), maker)
        );
      })
    );
  }
}

class AboutMaker extends HTMLElement {
  connectedCallback() {
    this.replaceChildren(
      text("p", "about-made", "about-made"),
      create(
        "p",
        "about-maker-links",
        ...MAKER_LINKS.map(([l10nId, address]) => {
          const anchor = link(address, "");
          document.l10n.setAttributes(anchor, l10nId);
          return anchor;
        })
      )
    );
  }
}

const PARTS = {
  aboutHero: ["about-hero", AboutHero],
  aboutDetails: ["about-details", AboutDetails, "about-details-group"],
  aboutLinks: ["about-links", AboutLinks, "about-links-group"],
  aboutParts: ["about-parts", AboutParts, "about-parts-group"],
  aboutMaker: ["about-maker", AboutMaker],
};

for (const [id, [tag, element, l10nId]] of Object.entries(PARTS)) {
  customElements.define(tag, element);
  Preferences.addSetting({ id });
  SettingGroupManager.registerGroups({
    [id]: {
      ...(l10nId && { l10nId, headingLevel: 2 }),
      items: [{ id, control: tag }],
    },
  });
}
