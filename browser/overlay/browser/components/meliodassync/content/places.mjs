const { SyncSettings } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs"
);

export const PLACES = {
  server: {
    name: "Server",
    title: "My own Meliodas server",
    text: "Changes reach your other devices within seconds.",
  },
  folder: {
    name: "Folder",
    title: "A folder on this computer",
    text: "For iCloud Drive or Syncthing. That app does the copying, so when it is paused, sync is paused too.",
  },
  webdav: {
    name: "WebDAV",
    title: "WebDAV",
    text: "For Nextcloud, Koofr and others. Use an app password, not your normal one.",
  },
  google: {
    name: "Google Drive",
    title: "Google Drive",
    text: "Uses a hidden folder in your Drive that only Meliodas can open. Still on trial.",
  },
  github: {
    name: "GitHub",
    title: "GitHub",
    text: "Uses a private repository. Make a token that can only reach that repository, with Contents set to read and write. Still on trial.",
  },
};

function hostOf(address) {
  return URL.parse(address)?.host ?? "";
}

export function currentPlace() {
  const { kind, folder, address, repository } = SyncSettings.place;
  return {
    kind,
    isServer: kind === "server",
    name: PLACES[kind].name,
    detail: folder ?? repository ?? hostOf(address),
  };
}
