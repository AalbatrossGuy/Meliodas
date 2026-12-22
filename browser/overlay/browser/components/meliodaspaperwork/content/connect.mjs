import { keepMessageInView } from "chrome://browser/content/meliodaslook/growDialog.mjs";

const { cleanAddress, PaperlessClient } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspaperwork/PaperlessClient.sys.mjs"
);
const { Paperwork } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspaperwork/Paperwork.sys.mjs"
);
const { PaperworkStore } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspaperwork/PaperworkStore.sys.mjs"
);

const element = id => document.getElementById(id);

function showFailure(reason) {
  document.l10n.setAttributes(element("failure"), "paperwork-failure", {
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
    await new PaperlessClient({ address, accessKey }).check();
    await PaperworkStore.connect({ address, accessKey });
    Paperwork.update();
    window.close();
  } catch (error) {
    console.error("Connecting to Paperless failed", error.reason ?? error);
    showFailure(error.reason ?? "unknown");
  } finally {
    element("connect").disabled = false;
  }
}

await PaperworkStore.init();
element("heading").hidden = window.parent.location.protocol === "about:";
element("address").value = PaperworkStore.connection?.address ?? "";
keepMessageInView(element("failure"));
element("connect").addEventListener("click", connect);
element("cancel").addEventListener("click", () => window.close());
element("form").addEventListener("submit", event => {
  event.preventDefault();
  connect();
});
