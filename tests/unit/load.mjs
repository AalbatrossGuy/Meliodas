import { registerHooks } from "node:module";

const OVERLAY = new URL("../../browser/overlay/", import.meta.url);
const OWN_CONTENT = /^chrome:\/\/browser\/content\/(meliodas\w+)\/(.+)$/;
const MISSING_MODULE = "data:text/javascript,export default null;";

function fileFor(specifier) {
  if (specifier.startsWith("moz-src:///")) {
    return new URL(specifier.slice("moz-src:///".length), OVERLAY).href;
  }
  const content = OWN_CONTENT.exec(specifier);
  if (content) {
    const [, component, path] = content;
    return new URL(`browser/components/${component}/content/${path}`, OVERLAY)
      .href;
  }
  return specifier.startsWith("resource://") ? MISSING_MODULE : null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    const url = fileFor(specifier);
    return url ? { url, shortCircuit: true } : nextResolve(specifier, context);
  },
});

function refuse(name) {
  throw new Error(`${name} only exists in the browser`);
}

function absent(name) {
  return new Proxy({}, { get: (_target, key) => refuse(`${name}.${String(key)}`) });
}

function defineAbsent(target, name) {
  Object.defineProperty(target, name, { get: () => refuse(name) });
}

globalThis.ChromeUtils = {
  defineESModuleGetters(target, modules) {
    Object.keys(modules).forEach(name => defineAbsent(target, name));
  },
  defineLazyGetter: defineAbsent,
  importESModule: refuse,
};
for (const name of ["Services", "Cc", "Ci", "Cr", "IOUtils", "PathUtils"]) {
  globalThis[name] = absent(name);
}
