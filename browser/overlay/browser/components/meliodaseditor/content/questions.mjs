const element = id => document.getElementById(id);

function answerFrom(dialog) {
  return new Promise(resolve =>
    dialog.addEventListener("close", () => resolve(dialog.returnValue), {
      once: true,
    })
  );
}

export async function askName(titleId, name = "") {
  const dialog = element("name-question");
  const input = element("name-text");
  document.l10n.setAttributes(element("name-title"), titleId);
  input.value = name;
  dialog.returnValue = "";
  dialog.showModal();
  input.select();
  const answer = await answerFrom(dialog);
  return answer === "accept" ? input.value : null;
}

export async function askChoice(titleId, details, choiceIds) {
  const dialog = element("choice-question");
  element("choice-title").textContent = await document.l10n.formatValue(
    titleId,
    details
  );
  element("choice-buttons").replaceChildren(
    ...choiceIds.map(id => {
      const button = document.createElement("button");
      button.value = id;
      button.classList.toggle("primary", id !== "cancel");
      document.l10n.setAttributes(button, `editor-choice-${id}`);
      return button;
    })
  );
  dialog.returnValue = "";
  dialog.showModal();
  return answerFrom(dialog);
}
