import { keepMessageInView } from "chrome://browser/content/meliodaslook/growDialog.mjs";

const {
  fields,
  hasCardNumber,
  isIncomplete,
  pdfAddress,
  wasFiled,
  openPdf,
  file,
  saveToDisk,
} = window.arguments[0];

const FIELD_NAMES = ["shop", "number", "date", "amount", "currency", "kind"];
const CHECKS = {
  date: /^(20\d\d-\d\d-\d\d)?$/,
  amount: /^(\d+(\.\d{1,2})?)?$/,
  currency: /^([A-Z]{3})?$/,
};

const element = id => document.getElementById(id);

function typedFields() {
  const typed = Object.fromEntries(
    FIELD_NAMES.map(name => [name, (element(name).value ?? "").trim()])
  );
  return { ...typed, currency: typed.currency.toUpperCase() };
}

function showFailure(reason) {
  document.l10n.setAttributes(element("failure"), "paperwork-failure", {
    reason,
  });
  element("failure").hidden = false;
}

function setBusy(isBusy) {
  for (const id of ["file", "save-to-disk"]) {
    element(id).disabled = isBusy;
  }
  document.l10n.setAttributes(
    element("file"),
    isBusy ? "paperwork-filing" : "paperwork-file"
  );
}

function updateFiledWarning() {
  element("filed-warning").hidden = !wasFiled(typedFields());
}

async function submit() {
  const typed = typedFields();
  const wrongField = Object.keys(CHECKS).find(
    name => !CHECKS[name].test(typed[name])
  );
  if (wrongField) {
    showFailure(`wrong-${wrongField}`);
    element(wrongField).focus();
    return;
  }
  element("failure").hidden = true;
  setBusy(true);
  try {
    await file(typed);
    window.close();
  } catch (error) {
    console.error("Filing failed", error.reason ?? error);
    showFailure(error.reason ?? "unknown");
    setBusy(false);
    document.l10n.setAttributes(element("file"), "paperwork-try-again");
  }
}

async function keepOnDisk() {
  try {
    if (await saveToDisk(typedFields())) {
      window.close();
    }
  } catch (error) {
    console.error("Saving the PDF failed", error);
    showFailure("disk");
  }
}

for (const name of FIELD_NAMES) {
  element(name).value = fields[name];
}
element("card-warning").hidden = !hasCardNumber;
element("seller-pdf").hidden = !pdfAddress;
updateFiledWarning();
isIncomplete.then(
  incomplete => {
    element("incomplete-warning").hidden = !incomplete;
  },
  () => {}
);
for (const id of ["failure", "filed-warning", "incomplete-warning"]) {
  keepMessageInView(element(id));
}
element("shop").addEventListener("input", updateFiledWarning);
element("number").addEventListener("input", updateFiledWarning);
element("file").addEventListener("click", submit);
element("save-to-disk").addEventListener("click", keepOnDisk);
element("cancel").addEventListener("click", () => window.close());
element("open-pdf").addEventListener("click", () => {
  openPdf();
  window.close();
});
element("form").addEventListener("submit", event => {
  event.preventDefault();
  submit();
});
