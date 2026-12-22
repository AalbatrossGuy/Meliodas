const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const PASSWORD_PATH = "/.well-known/change-password";
const MISSING_PATH =
  "/.well-known/resource-that-should-not-exist-whose-status-code-should-not-be-200";
const TIMEOUT_MS = 5000;

function timeUp() {
  return new Promise(resolve => lazy.setTimeout(resolve, TIMEOUT_MS, false));
}

function isFound(address) {
  const request = fetch(address, { credentials: "omit" }).then(
    ({ ok }) => ok,
    () => false
  );
  return Promise.race([request, timeUp()]);
}

export async function passwordPage(site) {
  const home = `https://${site}`;
  const [hasPasswordPage, answersEverything] = await Promise.all([
    isFound(home + PASSWORD_PATH),
    isFound(home + MISSING_PATH),
  ]);
  return hasPasswordPage && !answersEverything
    ? home + PASSWORD_PATH
    : `${home}/`;
}
