import { fromBase64Url, randomBytes, toBase64Url } from "./SyncCrypto.mjs";

const PENDING_SIGN_IN = "pending-sign-in";
const EXPIRY_MARGIN_MS = 30000;
const REDIRECT_URI = new URL("./", location.href).href.split(/[?#]/)[0];

let tokens = null;
let pendingRefresh = null;

const signInSettings = fetch("sign-in.json").then(response => response.json());

async function endpoint(name) {
  const { issuer_url } = await signInSettings;
  return `${issuer_url}/protocol/openid-connect/${name}`;
}

async function requestTokens(form) {
  const { client_id } = await signInSettings;
  const response = await fetch(await endpoint("token"), {
    method: "POST",
    body: new URLSearchParams({ client_id, ...form }),
  });
  if (!response.ok) {
    tokens = null;
    throw new Error("signed-out");
  }
  const granted = await response.json();
  tokens = {
    access: granted.access_token,
    refresh: granted.refresh_token,
    expiresAt: Date.now() + granted.expires_in * 1000 - EXPIRY_MARGIN_MS,
  };
}

export function accountSubject() {
  try {
    const claims = fromBase64Url(tokens.access.split(".")[1]);
    return JSON.parse(new TextDecoder().decode(claims)).sub ?? "";
  } catch {
    return "";
  }
}

export async function startSignIn() {
  const { client_id } = await signInSettings;
  const verifier = toBase64Url(randomBytes(32));
  const state = toBase64Url(randomBytes(16));
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier)
  );
  sessionStorage.setItem(PENDING_SIGN_IN, JSON.stringify({ verifier, state }));
  const authorizationUrl = new URL(await endpoint("auth"));
  authorizationUrl.search = new URLSearchParams({
    client_id,
    response_type: "code",
    scope: "openid profile email",
    redirect_uri: REDIRECT_URI,
    state,
    code_challenge: toBase64Url(new Uint8Array(digest)),
    code_challenge_method: "S256",
  });
  location.assign(authorizationUrl);
}

export async function finishSignIn() {
  const answer = new URLSearchParams(location.search);
  const pending = JSON.parse(sessionStorage.getItem(PENDING_SIGN_IN) ?? "null");
  sessionStorage.removeItem(PENDING_SIGN_IN);
  history.replaceState(null, "", REDIRECT_URI);
  if (!answer.has("code") || !pending || answer.get("state") !== pending.state) {
    return false;
  }
  await requestTokens({
    grant_type: "authorization_code",
    code: answer.get("code"),
    redirect_uri: REDIRECT_URI,
    code_verifier: pending.verifier,
  });
  return true;
}

async function accessToken() {
  if (!tokens) {
    throw new Error("signed-out");
  }
  if (Date.now() >= tokens.expiresAt) {
    pendingRefresh ??= requestTokens({
      grant_type: "refresh_token",
      refresh_token: tokens.refresh,
    }).finally(() => {
      pendingRefresh = null;
    });
    await pendingRefresh;
  }
  return tokens.access;
}

export async function fetchFromSync(path, options = {}) {
  const response = await fetch(`/v1/${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${await accessToken()}` },
  });
  if (response.status === 401) {
    tokens = null;
    throw new Error("signed-out");
  }
  if (!response.ok) {
    throw new Error(`sync-server-${response.status}`);
  }
  return response;
}
