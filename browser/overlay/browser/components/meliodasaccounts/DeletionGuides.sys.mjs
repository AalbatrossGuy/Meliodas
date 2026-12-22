const GUIDES_URL =
  "chrome://browser/content/meliodasaccounts/deletion-guides.json";

let loading = null;

async function load() {
  const response = await fetch(GUIDES_URL);
  return response.json();
}

export async function deletionGuide(site) {
  loading ??= load();
  const guide = (await loading)[site];
  return guide ? { difficulty: guide[0], url: guide[1] } : null;
}
