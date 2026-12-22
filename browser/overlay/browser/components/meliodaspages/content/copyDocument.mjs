const { removeActiveParts } = ChromeUtils.importESModule(
  "moz-src:///browser/components/meliodaspages/PageMarkup.sys.mjs"
);

const SHARED_COLORS = ["surface", "page", "text", "accent", "line"];
const STYLE = `
  :root { color-scheme: light dark; font: 18px/1.65 Georgia, serif; }
  body { max-width: 42em; margin: 0 auto; padding: 24px 24px 64px;
         background: var(--meliodas-surface);
         color: var(--meliodas-text); overflow-wrap: anywhere; }
  body.view { max-width: none; padding: 0; background: var(--meliodas-page); line-height: 0; }
  a { color: var(--meliodas-accent); }
  img { max-width: 100%; height: auto; }
  body.view img { display: block; width: 100%; max-width: 1000px; margin: 0 auto; }
  pre { overflow-x: auto; white-space: pre-wrap; }
  pre, code { font: 15px/1.5 ui-monospace, monospace; }
  p.plain { white-space: pre-wrap; }
  table { border-collapse: collapse; }
  td, th { padding: 4px 10px; border: 1px solid var(--meliodas-line); }
`;
const POLICY =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";

function pictureAddress(bytes) {
  return `data:image/webp;base64,${bytes.toBase64()}`;
}

function sharedColorRules() {
  const shared = getComputedStyle(document.documentElement);
  const rules = SHARED_COLORS.map(
    name => `--meliodas-${name}:${shared.getPropertyValue(`--meliodas-${name}`)};`
  );
  return `:root{${rules.join("")}}`;
}

function newDocument(title) {
  const page = document.implementation.createHTMLDocument(title);
  const policy = page.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = POLICY;
  const charset = page.createElement("meta");
  charset.setAttribute("charset", "utf-8");
  const style = page.createElement("style");
  style.textContent = sharedColorRules() + STYLE;
  page.head.prepend(charset, policy, style);
  return page;
}

function markup(page) {
  return `<!DOCTYPE html>${page.documentElement.outerHTML}`;
}

export async function articleDocument({ title, article, body }, pictureFor) {
  const page = newDocument(title);
  if (!article) {
    const text = page.createElement("p");
    text.className = "plain";
    text.textContent = body;
    page.body.append(text);
    return markup(page);
  }
  const content = new DOMParser().parseFromString(article, "text/html").body;
  removeActiveParts(content);
  for (const image of content.querySelectorAll("img")) {
    const bytes = await pictureFor(image.dataset.picture ?? "");
    image.removeAttribute("src");
    if (bytes) {
      image.src = pictureAddress(bytes);
    } else {
      image.remove();
    }
  }
  for (const link of content.querySelectorAll("a[href]")) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  page.body.append(...content.childNodes);
  return markup(page);
}

export async function viewDocument({ title, pictureNames }, pictureFor) {
  const page = newDocument(title);
  page.body.className = "view";
  for (const name of pictureNames.filter(known => known.startsWith("view-"))) {
    const bytes = await pictureFor(name);
    if (bytes) {
      const image = page.createElement("img");
      image.src = pictureAddress(bytes);
      image.alt = "";
      page.body.append(image);
    }
  }
  return page.body.childElementCount ? markup(page) : "";
}
