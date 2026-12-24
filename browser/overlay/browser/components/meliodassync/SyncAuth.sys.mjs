import { SecretStore } from "moz-src:///browser/components/meliodassync/SecretStore.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import {
  randomBytes,
  toBase64Url,
} from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  clearTimeout: "resource://gre/modules/Timer.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const REDIRECT_URI = "http://127.0.0.1/meliodas-sync/callback";
const TOKEN_EXPIRY_MARGIN_MS = 30000;
const SIGN_IN_TIMEOUT_MS = 10 * 60 * 1000;
const REQUEST_OBSERVER_TOPIC = "http-on-modify-request";
const REFUSED_REQUEST = 400;
const ENDED_SESSION = "invalid_grant";

export const ACCOUNT_CHANGED_TOPIC = "meliodas-sync:account-changed";

function claimsOf(token) {
  try {
    const claims = Uint8Array.fromBase64(token.split(".")[1], {
      alphabet: "base64url",
    });
    return JSON.parse(new TextDecoder().decode(claims));
  } catch {
    return {};
  }
}

async function hasSessionEnded(response, form) {
  if (response.status !== REFUSED_REQUEST || form.grant_type !== "refresh_token") {
    return false;
  }
  const refusal = await response.json().catch(() => ({}));
  return refusal.error === ENDED_SESSION;
}

function openidEndpoint(name) {
  return `${SyncSettings.issuerUrl}/protocol/openid-connect/${name}`;
}

export async function codeChallenge(verifier) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier)
  );
  return toBase64Url(new Uint8Array(digest));
}

function isCallbackNavigation(channel, browser, redirectUri) {
  return (
    channel.URI.spec.startsWith(redirectUri) &&
    channel.loadInfo.externalContentPolicyType ===
      Ci.nsIContentPolicy.TYPE_DOCUMENT &&
    ChannelWrapper.get(channel).browserElement === browser
  );
}

export function captureRedirect(
  win,
  authorizationUrl,
  redirectUri = REDIRECT_URI
) {
  const tab = win.gBrowser.addTrustedTab(authorizationUrl);
  win.gBrowser.selectedTab = tab;
  return new Promise((resolve, reject) => {
    let timeoutTimer = null;
    const finish = (outcome, value) => {
      Services.obs.removeObserver(observer, REQUEST_OBSERVER_TOPIC);
      tab.removeEventListener("TabClose", onCancel);
      win.removeEventListener("unload", onCancel);
      lazy.clearTimeout(timeoutTimer);
      outcome(value);
    };
    const observer = {
      observe(channel) {
        channel.QueryInterface(Ci.nsIHttpChannel);
        if (!isCallbackNavigation(channel, tab.linkedBrowser, redirectUri)) {
          return;
        }
        channel.cancel(Cr.NS_BINDING_ABORTED);
        finish(resolve, new URL(channel.URI.spec));
        win.gBrowser.removeTab(tab);
      },
    };
    const onCancel = () => finish(reject, new Error("sign-in-cancelled"));
    Services.obs.addObserver(observer, REQUEST_OBSERVER_TOPIC);
    tab.addEventListener("TabClose", onCancel, { once: true });
    win.addEventListener("unload", onCancel, { once: true });
    timeoutTimer = lazy.setTimeout(onCancel, SIGN_IN_TIMEOUT_MS);
  });
}

async function postForm(endpointName, form) {
  return fetch(openidEndpoint(endpointName), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: SyncSettings.clientId, ...form }),
  });
}

export const SyncAuth = {
  accessToken: null,
  accessExpiresAt: 0,
  pendingRefresh: null,

  get accountName() {
    const { preferred_username: username, email } = claimsOf(
      this.accessToken ?? ""
    );
    return username ?? email ?? "";
  },

  async signIn(win) {
    const verifier = toBase64Url(randomBytes(32));
    const state = toBase64Url(randomBytes(16));
    const authorizationUrl = new URL(openidEndpoint("auth"));
    authorizationUrl.search = new URLSearchParams({
      client_id: SyncSettings.clientId,
      response_type: "code",
      scope: "openid profile email offline_access",
      redirect_uri: REDIRECT_URI,
      state,
      code_challenge: await codeChallenge(verifier),
      code_challenge_method: "S256",
    });
    const redirected = await captureRedirect(win, authorizationUrl.href);
    if (redirected.searchParams.get("state") !== state) {
      throw new Error("sign-in-state-mismatch");
    }
    const code = redirected.searchParams.get("code");
    if (!code) {
      throw new Error(redirected.searchParams.get("error") || "sign-in-failed");
    }
    await this.requestTokens({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
    });
  },

  async requestTokens(form) {
    const response = await postForm("token", form);
    if (await hasSessionEnded(response, form)) {
      this.accessToken = null;
      await SecretStore.update({ refreshToken: undefined });
      throw new Error("signed-out");
    }
    if (!response.ok) {
      this.accessToken = null;
      throw new Error(`token-request-failed-${response.status}`);
    }
    const tokens = await response.json();
    this.accessToken = tokens.access_token;
    this.accessExpiresAt =
      Date.now() + tokens.expires_in * 1000 - TOKEN_EXPIRY_MARGIN_MS;
    await this.rememberAccount(
      claimsOf(tokens.access_token ?? "").sub ?? "",
      tokens.refresh_token
    );
  },

  async rememberAccount(subject, refreshToken) {
    const known = await SecretStore.read();
    const isOtherAccount = Boolean(
      subject && known.accountSubject && subject !== known.accountSubject
    );
    const changes = {
      ...(refreshToken && { refreshToken }),
      ...(subject && { accountSubject: subject }),
      ...(isOtherAccount && { rootKey: undefined }),
    };
    const isUnchanged = Object.entries(changes).every(
      ([name, value]) => known[name] === value
    );
    if (!isUnchanged) {
      await SecretStore.update(changes);
    }
    if (isOtherAccount) {
      SyncSettings.resetSyncState();
      Services.obs.notifyObservers(null, ACCOUNT_CHANGED_TOPIC);
    }
  },

  async refreshAccessToken() {
    const { refreshToken } = await SecretStore.read();
    if (!refreshToken) {
      throw new Error("signed-out");
    }
    await this.requestTokens({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
  },

  async validAccessToken() {
    if (this.accessToken && Date.now() < this.accessExpiresAt) {
      return this.accessToken;
    }
    this.pendingRefresh ??= this.refreshAccessToken().finally(() => {
      this.pendingRefresh = null;
    });
    await this.pendingRefresh;
    return this.accessToken;
  },

  expireAccessToken() {
    this.accessToken = null;
  },

  async isSignedIn() {
    const { refreshToken } = await SecretStore.read();
    return Boolean(refreshToken);
  },

  async signOut() {
    const { refreshToken } = await SecretStore.read();
    if (refreshToken) {
      await postForm("revoke", {
        token: refreshToken,
        token_type_hint: "refresh_token",
      }).catch(() => null);
    }
    this.accessToken = null;
    await this.pendingRefresh?.catch(() => null);
    await SecretStore.clear();
  },
};
