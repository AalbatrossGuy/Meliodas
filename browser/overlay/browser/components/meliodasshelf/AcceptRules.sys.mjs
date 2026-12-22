const HEIC = /\.hei[cf]$/i;

function typeOf({ name, type }) {
  if (HEIC.test(name)) {
    return "image/jpeg";
  }
  if (type) {
    return type.toLowerCase();
  }
  const extension = name.includes(".") ? name.split(".").at(-1) : "";
  try {
    return Cc["@mozilla.org/mime;1"]
      .getService(Ci.nsIMIMEService)
      .getTypeFromExtension(extension);
  } catch {
    return "";
  }
}

export class AcceptRules {
  constructor(rawFilters) {
    this.rules = rawFilters
      .flatMap(filter => filter.split(","))
      .map(rule => rule.trim().toLowerCase())
      .filter(rule => /^(\.|[\w.+-]+\/)/.test(rule));
  }

  allows(item) {
    if (!this.rules.length || item.isFolder) {
      return true;
    }
    const name = item.name.toLowerCase().replace(HEIC, ".jpg");
    const type = typeOf(item);
    return this.rules.some(rule => {
      if (rule.startsWith(".")) {
        const isJpeg = /^\.jpe?g$/.test(rule) && /\.jpe?g$/.test(name);
        return isJpeg || name.endsWith(rule);
      }
      return rule.endsWith("/*")
        ? type.startsWith(rule.slice(0, -1))
        : type === rule;
    });
  }
}
