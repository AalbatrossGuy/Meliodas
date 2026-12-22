const PERMISSION = "meliodas-photo-originals";

export const OriginalPhotoSites = {
  canRemember(principal) {
    return principal.schemeIs("https") || principal.schemeIs("http");
  },

  has(principal) {
    return (
      this.canRemember(principal) &&
      Services.perms.testExactPermissionFromPrincipal(principal, PERMISSION) ===
        Services.perms.ALLOW_ACTION
    );
  },

  add(principal) {
    Services.perms.addFromPrincipal(
      principal,
      PERMISSION,
      Services.perms.ALLOW_ACTION
    );
  },

  remove(principal) {
    Services.perms.removeFromPrincipal(principal, PERMISSION);
  },

  list() {
    return Services.perms
      .getAllByTypes([PERMISSION])
      .map(permission => permission.principal);
  },
};
