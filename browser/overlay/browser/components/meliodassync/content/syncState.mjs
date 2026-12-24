const KEYCLOAK = "Keycloak";
const NETWORK_PROBLEM = /NetworkError/i;

function connectionProblem({ errors }) {
  if (Services.io.offline) {
    return "offline";
  }
  return errors.some(text => NETWORK_PROBLEM.test(text)) ? "unreachable" : "";
}

function lastSyncText(lastSyncAt) {
  if (!lastSyncAt) {
    return "The first sync starts by itself in a moment.";
  }
  const time = new Date(lastSyncAt).toLocaleTimeString(undefined, {
    timeStyle: "short",
  });
  return `Last synced at ${time}.`;
}

const VIEWS = {
  off: () => ({
    link: "cut",
    title: "Sync is off",
    text: "Everything stays on this device and works without it. Choose a place below to turn it on.",
    action: "sign-in",
  }),
  "signed-out": () => ({
    link: "cut",
    title: "Signed out of sync",
    text: `Sign in with your ${KEYCLOAK} account to turn it on again.`,
    action: "sign-in",
  }),
  "nothing-there": () => ({
    link: "cut",
    title: "Nothing is stored there yet",
    text: "If another device already syncs through this place, wait until its files are on this one and look again. If this is your first device, start here.",
    action: "create-key",
    otherAction: "look",
  }),
  "needs-key": ({ hasRemoteKey }) => ({
    link: "cut",
    title: hasRemoteKey ? "Unlock sync" : "Make your recovery key",
    text: hasRemoteKey
      ? "Enter your recovery key once to open your data on this device."
      : "Your devices seal everything with a key that the server never sees. Make one to start.",
    action: hasRemoteKey ? "" : "create-key",
  }),
  refused: ({ accountName }) => ({
    link: "cut",
    title: "Not allowed yet",
    text: accountName
      ? `You’re signed in as ${accountName}.`
      : "You’re signed in.",
    action: "retry",
  }),
  offline: () => ({
    link: "cut",
    title: "You’re offline",
    text: "Your changes are kept here and sync when you’re back.",
    action: "retry",
  }),
  unreachable: ({ place }) => ({
    link: "cut",
    title: place.isServer
      ? "Your sync server doesn’t answer"
      : `${place.name} doesn’t answer`,
    text: "Your changes are kept here and sync when it’s back.",
    action: "retry",
  }),
  error: () => ({
    link: "cut",
    title: "Sync failed",
    text: "Your changes are kept on this device.",
    action: "retry",
  }),
  syncing: () => ({
    link: "busy",
    title: "Syncing",
    text: "You can keep browsing.",
    action: "sync",
    isBusy: true,
  }),
  attention: ({ lastSyncAt }) => ({
    link: "calm",
    title: "Needs attention",
    text: lastSyncText(lastSyncAt),
    action: "sync",
  }),
  idle: ({ lastSyncAt }) => ({
    link: "calm",
    title: lastSyncAt ? "Everything is up to date" : "Ready to sync",
    text: lastSyncText(lastSyncAt),
    action: "sync",
  }),
};

function viewName({
  signedIn,
  hasKey,
  hasRemoteKey,
  place,
  state,
  errors,
  unreadable,
  isRefused,
}) {
  if (!signedIn) {
    return state === "off" ? "off" : "signed-out";
  }
  if (state === "error" && isRefused && place.isServer) {
    return "refused";
  }
  if (state === "error" || (errors.length && !hasKey)) {
    return connectionProblem({ errors }) || "error";
  }
  if (!hasKey) {
    return hasRemoteKey || place.isServer ? "needs-key" : "nothing-there";
  }
  if (state === "syncing") {
    return "syncing";
  }
  return unreadable > 0 || errors.length ? "attention" : "idle";
}

export function currentView(situation) {
  const name = viewName(situation);
  return { name, ...VIEWS[name](situation) };
}
