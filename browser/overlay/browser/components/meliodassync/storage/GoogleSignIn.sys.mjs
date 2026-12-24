import {
  captureRedirect,
  codeChallenge,
} from "moz-src:///browser/components/meliodassync/SyncAuth.sys.mjs";
import {
  randomBytes,
  toBase64Url,
} from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const PREF_ROOT = "meliodas.google.";
const SIGN_IN_ADDRESS = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ADDRESS = "https://oauth2.googleapis.com/token";
const REDIRECT_URI = "http://127.0.0.1:47291";
const OWN_FOLDER_SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const TIME_LIMIT_MS = 30 * 1000;
const EXPIRY_MARGIN_MS = 60 * 1000;
const SIGNED_OUT = 401;
const TOO_MANY_REQUESTS = 429;

const grants = new Map();
const refreshes = new Map();

export function googleSetting(name, fallback = "") {
  return Services.prefs.getStringPref(PREF_ROOT + name, fallback);
}

export function signedOutError() {
  return Object.assign(new Error("signed out of Google Drive"), {
    status: SIGNED_OUT,
  });
}

export function isBusyStatus(status) {
  return status === TOO_MANY_REQUESTS || status >= 500;
}

export function jsonOf({ bytes }) {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return {};
  }
}

export async function askGoogle(
  address,
  { limitMs = TIME_LIMIT_MS, ...options } = {}
) {
  const stopper = new AbortController();
  const timer = lazy.setTimeout(() => stopper.abort(), limitMs);
  try {
    const response = await fetch(address, {
      credentials: "omit",
      cache: "no-store",
      signal: stopper.signal,
      ...options,
    });
    const { status, ok: isOk, headers } = response;
    return { status, isOk, headers, bytes: await response.bytes() };
  } catch (cause) {
    throw Object.assign(
      new Error("Google can’t be reached (NetworkError)", { cause }),
      { isTemporary: true }
    );
  } finally {
    lazy.clearTimeout(timer);
  }
}

function tokenRefusal(answer) {
  const { status } = answer;
  const { error = "" } = jsonOf(answer);
  if (error === "invalid_grant") {
    return signedOutError();
  }
  if (error === "invalid_client") {
    return new Error("Google doesn’t recognise this copy of Meliodas");
  }
  return Object.assign(
    new Error(`Google refused the sign-in: ${error || status}`),
    { status, isTemporary: isBusyStatus(status) }
  );
}

async function requestTokens(form) {
  const answer = await askGoogle(googleSetting("token", TOKEN_ADDRESS), {
    method: "POST",
    body: new URLSearchParams({
      client_id: googleSetting("clientId"),
      client_secret: googleSetting("clientSecret"),
      ...form,
    }),
  });
  if (!answer.isOk) {
    throw tokenRefusal(answer);
  }
  return jsonOf(answer);
}

function rememberAccess(refreshToken, tokens) {
  grants.set(refreshToken, {
    accessToken: tokens.access_token,
    expiresAt: Date.now() + tokens.expires_in * 1000 - EXPIRY_MARGIN_MS,
  });
  return tokens.access_token;
}

async function refreshAccess(refreshToken) {
  const tokens = await requestTokens({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  return rememberAccess(refreshToken, tokens);
}

function codeFrom(redirected, state) {
  const answer = redirected.searchParams;
  if (answer.get("state") !== state) {
    throw new Error("sign-in-state-mismatch");
  }
  if (answer.get("error") === "access_denied") {
    throw new Error("sign-in-cancelled");
  }
  if (!answer.get("code")) {
    throw new Error(answer.get("error") || "sign-in-failed");
  }
  return answer.get("code");
}

async function signInAddress(state, verifier) {
  const page = new URL(googleSetting("signIn", SIGN_IN_ADDRESS));
  page.search = new URLSearchParams({
    client_id: googleSetting("clientId"),
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: OWN_FOLDER_SCOPE,
    access_type: "offline",
    prompt: "consent",
    state,
    code_challenge: await codeChallenge(verifier),
    code_challenge_method: "S256",
  });
  return page.href;
}

export const GoogleSignIn = {
  get isAvailable() {
    return Boolean(googleSetting("clientId") && googleSetting("clientSecret"));
  },

  async signIn(win) {
    if (!this.isAvailable) {
      throw new Error("this copy of Meliodas can’t use Google Drive");
    }
    const verifier = toBase64Url(randomBytes(32));
    const state = toBase64Url(randomBytes(16));
    const redirected = await captureRedirect(
      win,
      await signInAddress(state, verifier),
      REDIRECT_URI
    );
    const tokens = await requestTokens({
      grant_type: "authorization_code",
      code: codeFrom(redirected, state),
      code_verifier: verifier,
      redirect_uri: REDIRECT_URI,
    });
    if (!tokens.scope?.split(" ").includes(OWN_FOLDER_SCOPE)) {
      throw new Error("Meliodas needs permission for its Drive folder");
    }
    if (!tokens.refresh_token) {
      throw new Error("Google didn’t keep this device signed in");
    }
    rememberAccess(tokens.refresh_token, tokens);
    return tokens.refresh_token;
  },

  async accessToken(refreshToken) {
    if (!refreshToken) {
      throw signedOutError();
    }
    const grant = grants.get(refreshToken);
    if (grant && Date.now() < grant.expiresAt) {
      return grant.accessToken;
    }
    if (!refreshes.has(refreshToken)) {
      const refresh = refreshAccess(refreshToken).finally(() =>
        refreshes.delete(refreshToken)
      );
      refreshes.set(refreshToken, refresh);
    }
    return refreshes.get(refreshToken);
  },

  forgetAccess(refreshToken, accessToken) {
    if (grants.get(refreshToken)?.accessToken === accessToken) {
      grants.delete(refreshToken);
    }
  },
};
