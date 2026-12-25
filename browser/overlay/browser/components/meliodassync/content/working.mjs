const SHORTEST_SIGN_MS = 500;

let isWorking = false;

export async function whileWorking(button, action) {
  if (isWorking) {
    return;
  }
  isWorking = true;
  document.body.toggleAttribute("data-working", true);
  button.setAttribute("data-pressed", "");
  button.ariaBusy = "true";
  const shownLongEnough = new Promise(resolve =>
    setTimeout(resolve, SHORTEST_SIGN_MS)
  );
  try {
    await action();
  } finally {
    await shownLongEnough;
    isWorking = false;
    document.body.removeAttribute("data-working");
    button.removeAttribute("data-pressed");
    button.ariaBusy = null;
  }
}
