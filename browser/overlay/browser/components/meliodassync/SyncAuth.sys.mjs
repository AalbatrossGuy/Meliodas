import { SecretStore } from "moz-src:///browser/components/meliodassync/SecretStore.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";
import {
  randomBytes,
  toBase64Url,
} from "moz-src:///browser/components/meliodassync/SyncCrypto.sys.mjs";

const REDIRECT_URI = "http://127.0.0.1/meliodas-sync/callback";
const TOKEN_EXPIRY_MARGIN_MS = 30000;
const REQUEST_OBSERVER_TOPIC = "http-on-modify-request";

function openidEndpoint(name) {
  return `${SyncSettings.issuerUrl}/protocol/openid-connect/${name}`;
}

async function codeChallenge(verifier) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier)
  );
  return toBase64Url(new Uint8Array(digest));
}

function captureRedirect(win, authorizationUrl) {
  const tab = win.gBrowser.addTrustedTab(authorizationUrl);
  win.gBrowser.selectedTab = tab;
  return new Promise((resolve, reject) => {
    const observer = {
      observe(channel) {
        channel.QueryInterface(Ci.nsIHttpChannel);
        if (!channel.URI.spec.startsWith(REDIRECT_URI)) {
          return;
        }
        if (ChannelWrapper.get(channel).browserElement !== tab.linkedBrowser) {
          return;
        }
        channel.cancel(Cr.NS_BINDING_ABORTED);
        Services.obs.removeObserver(observer, REQUEST_OBSERVER_TOPIC);
        tab.removeEventListener("TabClose", onClose);
        win.gBrowser.removeTab(tab);
        resolve(new URL(channel.URI.spec));
      },
    };
    const onClose = () => {
      Services.obs.removeObserver(observer, REQUEST_OBSERVER_TOPIC);
      reject(new Error("sign-in-cancelled"));
    };
    Services.obs.addObserver(observer, REQUEST_OBSERVER_TOPIC);
    tab.addEventListener("TabClose", onClose, { once: true });
  });
}

export const SyncAuth = {
  accessToken: null,
  accessExpiresAt: 0,

  async signIn(win) {
    const verifier = toBase64Url(randomBytes(32));
    const state = toBase64Url(randomBytes(16));
    const authorizationUrl = new URL(openidEndpoint("auth"));
    authorizationUrl.search = new URLSearchParams({
      client_id: SyncSettings.clientId,
      response_type: "code",
      scope: "openid offline_access",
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
    const response = await fetch(openidEndpoint("token"), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: SyncSettings.clientId, ...form }),
    });
    if (!response.ok) {
      this.accessToken = null;
      throw new Error(`token-request-failed-${response.status}`);
    }
    const tokens = await response.json();
    this.accessToken = tokens.access_token;
    this.accessExpiresAt =
      Date.now() + tokens.expires_in * 1000 - TOKEN_EXPIRY_MARGIN_MS;
    if (tokens.refresh_token) {
      await SecretStore.update({ refreshToken: tokens.refresh_token });
    }
  },

  async validAccessToken() {
    if (this.accessToken && Date.now() < this.accessExpiresAt) {
      return this.accessToken;
    }
    const { refreshToken } = await SecretStore.read();
    if (!refreshToken) {
      throw new Error("signed-out");
    }
    await this.requestTokens({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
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
    this.accessToken = null;
    await SecretStore.clear();
  },
};
