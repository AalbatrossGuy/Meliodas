export function clearMessages() {
  document.getElementById("messages").replaceChildren();
}

export function showMessage(id, details = {}, actions = []) {
  const container = document.getElementById("messages");
  const message = document.createElement("div");
  message.className = "message";
  const text = document.createElement("span");
  text.dataset.message = id;
  document.l10n.formatValue(id, details).then(formatted => {
    text.textContent = formatted;
  }, console.error);
  const buttons = [...actions, ["editor-dismiss", () => {}]].map(
    ([buttonId, act]) => {
      const button = document.createElement("button");
      document.l10n.setAttributes(button, buttonId);
      button.addEventListener("click", () => {
        message.remove();
        act();
      });
      return button;
    }
  );
  message.append(text, ...buttons);
  container.replaceChildren(message);
}
