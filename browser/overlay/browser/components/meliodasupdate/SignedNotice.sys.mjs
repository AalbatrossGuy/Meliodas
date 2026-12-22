const FEED_PREF = "meliodas.update.manifestURL";
const SIGNING_PUBLIC_KEY = "qTYzvA6mii7Q+6DCp8y1Q2AvgHC+uYXdlNz0Qo/0uG0=";

export function feedFileUrl(fileName) {
  const base = Services.prefs.getStringPref(FEED_PREF, "");
  return base.startsWith("https://")
    ? `${base.replace(/\/+$/, "")}/${fileName}`
    : "";
}

export function platformName() {
  const platforms = { Darwin: "macos", Linux: "linux", WINNT: "windows" };
  return platforms[Services.appinfo.OS] ?? "";
}

async function fetchFeedFile(url) {
  const response = await fetch(url, { cache: "no-store", credentials: "omit" });
  return response.ok ? response : null;
}

export async function isSigned(
  noticeBytes,
  signatureText,
  publicKeyText = SIGNING_PUBLIC_KEY
) {
  const publicKey = await crypto.subtle.importKey(
    "raw",
    Uint8Array.fromBase64(publicKeyText),
    "Ed25519",
    false,
    ["verify"]
  );
  return crypto.subtle.verify(
    "Ed25519",
    publicKey,
    Uint8Array.fromBase64(signatureText),
    noticeBytes
  );
}

export async function fetchSignedNotice(fileName) {
  const url = feedFileUrl(fileName);
  const noticeResponse = url ? await fetchFeedFile(url) : null;
  if (!noticeResponse) {
    return null;
  }
  const noticeBytes = await noticeResponse.arrayBuffer();
  const signatureResponse = await fetchFeedFile(`${url}.sig`);
  const isTrusted =
    signatureResponse &&
    (await isSigned(noticeBytes, await signatureResponse.text()));
  if (!isTrusted) {
    throw new Error("update notice signature is missing or wrong");
  }
  return JSON.parse(new TextDecoder().decode(noticeBytes));
}
