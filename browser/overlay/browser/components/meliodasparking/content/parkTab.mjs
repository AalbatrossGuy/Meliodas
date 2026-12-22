import { keepMessageInView } from "chrome://browser/content/meliodaslook/growDialog.mjs";

const { fromInputValue, nextMondayMorning, toInputValue, tomorrowMorning } =
  ChromeUtils.importESModule(
    "moz-src:///browser/components/meliodasparking/ReminderDates.sys.mjs"
  );

const element = id => document.getElementById(id);
const request = window.arguments[0];

function reminderTime() {
  switch (element("reminder").value) {
    case "tomorrow":
      return tomorrowMorning();
    case "monday":
      return nextMondayMorning();
    case "chosen":
      return fromInputValue(element("date").value);
  }
  return 0;
}

function showDateField() {
  const isChosen = element("reminder").value === "chosen";
  element("date-field").hidden = !isChosen;
  element("date-problem").hidden = true;
  if (isChosen && !element("date").value) {
    element("date").value = toInputValue(tomorrowMorning());
  }
}

function setBusy(isBusy) {
  for (const id of ["park", "reminder", "note", "takes-sign-in"]) {
    element(id).disabled = isBusy;
  }
  document.l10n.setAttributes(
    element("park"),
    isBusy ? "parking-saving" : "parking-confirm"
  );
}

function hasUsableReminder() {
  const isUsable =
    element("reminder").value === "none" || reminderTime() > Date.now();
  element("date-problem").hidden = isUsable;
  if (!isUsable) {
    element("date").focus();
  }
  return isUsable;
}

async function park() {
  if (element("park").disabled || !hasUsableReminder()) {
    return;
  }
  element("failure").hidden = true;
  setBusy(true);
  try {
    await request.save({
      note: element("note").value.trim(),
      remindAt: reminderTime(),
      takesSignIn: element("takes-sign-in").checked,
    });
    window.close();
  } catch (error) {
    console.error("Parking the tab failed", error);
    element("failure").hidden = false;
    setBusy(false);
  }
}

function start() {
  const { losses, site, canTakeSignIn } = request;
  element("losses").hidden = !losses.length;
  element("loss-list").replaceChildren(
    ...losses.map(loss => {
      const item = document.createElement("li");
      document.l10n.setAttributes(item, "parking-loss", { loss });
      return item;
    })
  );
  document.l10n.setArgs(element("takes-sign-in"), { site });
  document.l10n.setArgs(element("no-sign-in"), { site });
  element("takes-sign-in").hidden = !canTakeSignIn;
  element("no-sign-in").hidden = canTakeSignIn;
  keepMessageInView(element("failure"));
  keepMessageInView(element("date-field"));
  element("reminder").addEventListener("change", showDateField);
  element("cancel").addEventListener("click", () => window.close());
  element("park").addEventListener("click", park);
  element("form").addEventListener("submit", event => {
    event.preventDefault();
    park();
  });
  element("note").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      park();
    }
  });
}

start();
