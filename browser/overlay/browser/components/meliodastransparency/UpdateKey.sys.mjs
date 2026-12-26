import { SIGNING_PUBLIC_KEY } from "moz-src:///browser/components/meliodasupdate/SignedNotice.sys.mjs";
import { updatesItself } from "moz-src:///browser/components/meliodasupdate/UpdateChecker.sys.mjs";

const CERTIFICATE =
  "chrome://browser/content/meliodastransparency/update-certificate.der";
const NOTICE_KEY_FILE =
  "browser/overlay/browser/components/meliodasupdate/SignedNotice.sys.mjs";
const FINGERPRINT_FILE = "browser/update-certificate-fingerprint.txt";

async function certificateFingerprint() {
  const certificate = await (await fetch(CERTIFICATE)).arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", certificate);
  return new Uint8Array(digest).toHex().toUpperCase().match(/../g).join(":");
}

export async function updateKey() {
  return updatesItself()
    ? { value: await certificateFingerprint(), file: FINGERPRINT_FILE }
    : { value: SIGNING_PUBLIC_KEY, file: NOTICE_KEY_FILE };
}
