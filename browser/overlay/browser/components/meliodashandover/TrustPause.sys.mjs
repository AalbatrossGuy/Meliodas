import { SiteTrust } from "moz-src:///browser/components/meliodashandover/SiteTrust.sys.mjs";

const PAUSED_SITES_PREF = "meliodas.handover.pausedSites";
const COOKIES = "cookie";
const { ALLOW_ACTION, DENY_ACTION, UNKNOWN_ACTION } = Ci.nsIPermissionManager;
const { EXPIRE_NEVER } = Ci.nsIPermissionManager;

export const TRUST_PERMISSIONS = [
  "geo",
  "camera",
  "microphone",
  "speaker",
  "desktop-notification",
  "persistent-storage",
  "install",
  "popup",
  "midi",
  "midi-sysex",
  "xr",
  "local-network",
  "loopback-network",
  COOKIES,
];

function principalFor(origin) {
  return Services.scriptSecurityManager.createContentPrincipalFromOrigin(
    origin
  );
}

function siteOrigins(site) {
  return [`https://${site}`, `http://${site}`];
}

function isLasting({ expireType, principal }) {
  return (
    expireType === EXPIRE_NEVER &&
    principal.isContentPrincipal &&
    !principal.privateBrowsingId
  );
}

function siteOf({ principal }) {
  return Services.eTLD.getSchemelessSite(principal.URI);
}

function storedPermissions(site, types) {
  return Services.perms
    .getAllByTypes(types)
    .filter(permission => isLasting(permission) && siteOf(permission) === site);
}

export function sitesWithGrantedPermissions() {
  const granted = Services.perms
    .getAllByTypes(TRUST_PERMISSIONS)
    .filter(
      permission =>
        isLasting(permission) && permission.capability === ALLOW_ACTION
    );
  return new Set(granted.map(siteOf));
}

export function grantedPermissions(site) {
  return storedPermissions(site, TRUST_PERMISSIONS).filter(
    ({ capability }) => capability === ALLOW_ACTION
  );
}

function permissionsToPause(site) {
  const stricterCookieRules = storedPermissions(site, [COOKIES]).filter(
    ({ capability }) => capability !== ALLOW_ACTION
  );
  return [...grantedPermissions(site), ...stricterCookieRules];
}

function updateBoar() {
  const sites = SiteTrust.paused().map(({ site }) => site);
  if (sites.length) {
    Services.prefs.setStringPref(PAUSED_SITES_PREF, sites.join(","));
  } else {
    Services.prefs.clearUserPref(PAUSED_SITES_PREF);
  }
}

function blockStoredData(site) {
  for (const origin of siteOrigins(site)) {
    Services.perms.addFromPrincipal(principalFor(origin), COOKIES, DENY_ACTION);
  }
}

function unblockStoredData(site) {
  for (const origin of siteOrigins(site)) {
    const principal = principalFor(origin);
    const current = Services.perms.testExactPermissionFromPrincipal(
      principal,
      COOKIES
    );
    if (current === DENY_ACTION) {
      Services.perms.removeFromPrincipal(principal, COOKIES);
    }
  }
}

function restorePermission({ origin, type, capability }) {
  const principal = principalFor(origin);
  const current = Services.perms.testExactPermissionFromPrincipal(
    principal,
    type
  );
  if (current === UNKNOWN_ACTION) {
    Services.perms.addFromPrincipal(principal, type, capability);
  }
}

export const TrustPause = {
  updateBoar,

  pause(site) {
    if (SiteTrust.get(site).isPaused) {
      return;
    }
    const current = permissionsToPause(site);
    const savedPermissions = current.map(({ principal, type, capability }) => ({
      origin: principal.origin,
      type,
      capability,
    }));
    current.forEach(permission => Services.perms.removePermission(permission));
    blockStoredData(site);
    SiteTrust.update(site, {
      isPaused: true,
      isAcknowledged: false,
      isDataBlocked: true,
      savedPermissions,
    });
    updateBoar();
  },

  resume(site) {
    const { isPaused, isDataBlocked, savedPermissions } = SiteTrust.get(site);
    if (!isPaused) {
      return;
    }
    if (isDataBlocked) {
      unblockStoredData(site);
    }
    savedPermissions.forEach(restorePermission);
    SiteTrust.update(site, {
      isPaused: false,
      isAcknowledged: false,
      isDataBlocked: false,
      savedPermissions: [],
    });
    updateBoar();
  },

  forget(site) {
    if (SiteTrust.get(site).isDataBlocked) {
      unblockStoredData(site);
    }
    SiteTrust.remove(site);
    updateBoar();
  },

  async clearData(site) {
    const { promise, resolve } = Promise.withResolvers();
    const { clearData } = Services;
    clearData.deleteDataFromSite(
      site,
      {},
      true,
      Ci.nsIClearDataService.CLEAR_COOKIES |
        Ci.nsIClearDataService.CLEAR_DOM_STORAGES |
        Ci.nsIClearDataService.CLEAR_ALL_CACHES |
        Ci.nsIClearDataService.CLEAR_AUTH_CACHE,
      resolve
    );
    const failedParts = await promise;
    if (failedParts) {
      throw new Error("some old site data could not be cleared");
    }
    unblockStoredData(site);
    SiteTrust.get(site)
      .savedPermissions.filter(({ capability }) => capability !== ALLOW_ACTION)
      .forEach(restorePermission);
    SiteTrust.update(site, { isDataBlocked: false, isAcknowledged: true });
  },
};
