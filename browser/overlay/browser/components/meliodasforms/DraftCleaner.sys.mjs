import { DraftStore } from "moz-src:///browser/components/meliodasforms/DraftStore.sys.mjs";

function hostOf({ origin }) {
  return Services.io.newURI(origin).host;
}

function attributesOf({ originSuffix }) {
  return ChromeUtils.CreateOriginAttributesFromOriginSuffix(originSuffix);
}

function removeSite(site) {
  return DraftStore.removeWhere(draft => {
    const host = hostOf(draft);
    return host === site || host.endsWith(`.${site}`);
  });
}

export const DraftCleaner = {
  deleteAll() {
    return DraftStore.clear();
  },

  deleteByRange(from, to) {
    return DraftStore.removeWhere(
      ({ savedAt }) => savedAt >= from / 1000 && savedAt <= to / 1000
    );
  },

  async deleteByHost(host) {
    await removeSite(host);
  },

  async deleteByPrincipal(principal, isUserRequest) {
    if (isUserRequest) {
      await removeSite(principal.host);
    }
  },

  async deleteBySite(site, _attributesPattern, isUserRequest) {
    if (isUserRequest) {
      await removeSite(site);
    }
  },

  deleteByOriginAttributes(patternText) {
    const pattern = JSON.parse(patternText);
    return DraftStore.removeWhere(draft =>
      ChromeUtils.originAttributesMatchPattern(attributesOf(draft), pattern)
    );
  },

  async deleteByLocalFiles() {},
};
