import { keepMessageInView } from "chrome://browser/content/meliodaslook/growDialog.mjs";

const ROOT = "moz-src:///browser/components/meliodasshelf/";
const { cleanAddress } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspaperwork/PaperlessClient.sys.mjs"
);
const { ImmichShelf } = ChromeUtils.importESModule(
  `${ROOT}ImmichShelf.sys.mjs`
);
const { libraryFor } = ChromeUtils.importESModule(
  `${ROOT}SeafileShelf.sys.mjs`
);
const { PdfShrinker } = ChromeUtils.importESModule(
  `${ROOT}PdfShrinker.sys.mjs`
);
const { ShelfStore } = ChromeUtils.importESModule(`${ROOT}ShelfStore.sys.mjs`);

const element = id => document.getElementById(id);
const service = new URLSearchParams(location.search).get("service");

const CONNECT = {
  async immich(connection) {
    await new ImmichShelf(connection).check();
    await ShelfStore.connect("immich", connection);
  },
  async seafile({ address, accessKey }) {
    const library = await libraryFor(address, accessKey);
    await ShelfStore.addLibrary(address, library);
  },
  async stirling(connection) {
    await new PdfShrinker(connection).check();
    await ShelfStore.connect("stirling", connection);
  },
};

function showFailure(reason) {
  document.l10n.setAttributes(element("failure"), "shelf-connect-problem", {
    reason,
  });
  element("failure").hidden = false;
}

async function connect() {
  const address = cleanAddress(element("address").value ?? "");
  const accessKey = (element("access-key").value ?? "").trim();
  if (!address || !accessKey) {
    showFailure(address ? "no-key" : "wrong-address");
    return;
  }
  element("failure").hidden = true;
  element("connect").disabled = true;
  try {
    await CONNECT[service]({ address, accessKey });
    window.close();
  } catch (error) {
    console.error(`Connecting ${service} failed`, error.reason ?? error);
    showFailure(error.reason ?? "unknown");
  } finally {
    element("connect").disabled = false;
  }
}

await ShelfStore.init();
document.l10n.setAttributes(
  element("explanation"),
  `shelf-connect-${service}`
);
element("address").value = ShelfStore.connections[service]?.address ?? "";
keepMessageInView(element("failure"));
element("connect").addEventListener("click", connect);
element("cancel").addEventListener("click", () => window.close());
element("form").addEventListener("submit", event => {
  event.preventDefault();
  connect();
});
