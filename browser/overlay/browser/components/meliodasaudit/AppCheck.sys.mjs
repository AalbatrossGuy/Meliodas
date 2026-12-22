import {
  fetchSignedNotice,
  platformName,
} from "moz-src:///browser/components/meliodasupdate/SignedNotice.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Subprocess: "resource://gre/modules/Subprocess.sys.mjs",
});

const CODESIGN = "/usr/bin/codesign";
const CODE_HASH = /^CDHash=([0-9a-f]{40})$/m;

function appPath() {
  let folder = Services.dirsvc.get("XREExeF", Ci.nsIFile);
  while (folder && !folder.leafName.endsWith(".app")) {
    folder = folder.parent;
  }
  return folder?.path ?? "";
}

async function codesign(...options) {
  const process = await lazy.Subprocess.call({
    command: CODESIGN,
    arguments: options,
    stderr: "stdout",
  });
  let output = "";
  let chunk;
  while ((chunk = await process.stdout.readString())) {
    output += chunk;
  }
  const { exitCode } = await process.wait();
  return { output, exitCode };
}

export function outsideCommand() {
  return `codesign --verify --deep --strict "${appPath()}" && codesign --display -vvv "${appPath()}" 2>&1 | grep ^CDHash`;
}

export async function checkApp() {
  if (platformName() !== "macos" || !appPath()) {
    return { result: "unsupported" };
  }
  const { exitCode } = await codesign(
    "--verify",
    "--deep",
    "--strict",
    appPath()
  );
  if (exitCode !== 0) {
    return { result: "changed" };
  }
  const { output } = await codesign("--display", "-vvv", appPath());
  const codeHash = CODE_HASH.exec(output)?.[1] ?? "";
  const { appBuildID } = Services.appinfo;
  const notice = await fetchSignedNotice(
    `${platformName()}-${appBuildID}.json`
  );
  if (!notice) {
    return { result: "unpublished", codeHash };
  }
  const isMatch =
    notice.buildId === appBuildID &&
    notice.platform === platformName() &&
    Boolean(codeHash) &&
    notice.codeHash === codeHash;
  return { result: isMatch ? "match" : "mismatch", codeHash };
}
