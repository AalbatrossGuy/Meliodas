const { deletionGuide } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodasaccounts/DeletionGuides.sys.mjs"
);

const signInDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const visitDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function accountKey({ site, accountName }) {
  return `${site} ${accountName}`;
}

export function lastSeen({ lastVisit, lastSignIn }) {
  return Math.max(lastVisit, lastSignIn);
}

export function formatSeen(account) {
  return account.lastVisit > account.lastSignIn
    ? visitDate.format(account.lastVisit)
    : signInDate.format(account.lastSignIn);
}

function localize(element, id, details) {
  document.l10n.setAttributes(element, id, details);
}

function showDates(element, account) {
  if (!account.firstSignIn) {
    localize(element, "accounts-dates-unknown");
    return;
  }
  localize(element, "accounts-dates", {
    first: signInDate.format(account.firstSignIn),
    last: signInDate.format(account.lastSignIn),
  });
}

async function showGuide(row, site, openGuide) {
  const guide = await deletionGuide(site);
  if (!guide) {
    return;
  }
  const explanation = row.querySelector(".guide");
  localize(explanation, "accounts-guide", { difficulty: guide.difficulty });
  explanation.hidden = false;
  const button = row.querySelector(".delete-account");
  button.hidden = false;
  button.addEventListener("click", () => openGuide(guide.url));
}

export function createAccountRow(account, { isUnused, isOpen, actions }) {
  const template = document.getElementById("account-template");
  const item = template.content.firstElementChild.cloneNode(true);
  const row = item.querySelector("details");
  const { site, accountName, method, provider } = account;
  row.open = isOpen;
  row.dataset.key = accountKey(account);
  row.querySelector(".site-icon").src = `page-icon:https://${site}/`;
  row.querySelector(".site").textContent = site;
  row.querySelector(".account-name").textContent = accountName;
  localize(row.querySelector(".method"), "accounts-method", {
    method,
    provider,
  });
  localize(
    row.querySelector(".seen"),
    isUnused ? "accounts-not-seen-since" : "accounts-last-seen",
    { date: formatSeen(account) }
  );
  showDates(row.querySelector(".dates"), account);
  for (const [className, action] of [
    ["sign-out", actions.signOut],
    ["change-password", actions.changePassword],
    ["remove", actions.remove],
  ]) {
    row
      .querySelector(`.${className}`)
      .addEventListener("click", () => action(account));
  }
  showGuide(row, site, actions.openGuide).catch(console.error);
  return item;
}
