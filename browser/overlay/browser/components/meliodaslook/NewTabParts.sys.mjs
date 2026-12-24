const MOST_ON_RING = 11;
const KEY_COUNT = 9;

export function create(document, tag, className = "", ...children) {
  const element = document.createElement(tag);
  element.className = className;
  element.append(...children);
  return element;
}

function siteColor(url) {
  const { hostname } = new URL(url);
  const sum = [...hostname].reduce(
    (total, letter) => (total * 31 + letter.charCodeAt()) % 9973,
    7
  );
  return `hsl(${sum % 360} 36% 42%)`;
}

export function createHeader(document, { header, picture }) {
  const { hasOwnPicture, title, subtitle } = header;
  const logo = create(document, "div", "logo-picture");
  logo.classList.toggle("own", hasOwnPicture);
  if (hasOwnPicture && picture) {
    logo.style.backgroundImage = `url("${picture}")`;
  }
  const texts = [
    title && create(document, "h1", "logo-title", title),
    subtitle && create(document, "p", "logo-subtitle", subtitle),
  ].filter(Boolean);
  return create(document, "header", "logo-header", logo, ...texts);
}

function siteIcon(document, { id, name }, icons) {
  const box = create(document, "span", "site-icon");
  const icon = icons?.[id];
  if (!icons) {
    box.classList.add("waiting");
  } else if (icon) {
    const image = document.createElement("img");
    image.src = icon;
    image.alt = "";
    box.append(image);
  } else {
    box.classList.add("letter");
    box.append(name.charAt(0).toUpperCase());
  }
  return create(document, "span", "site-box", box);
}

function siteItem(document, site, number, page, translate) {
  const link = create(
    document,
    "a",
    "site-link",
    siteIcon(document, site, page.icons),
    create(
      document,
      "span",
      "site-texts",
      create(document, "span", "site-name", site.name),
      create(document, "span", "site-address", new URL(site.url).host)
    )
  );
  link.href = site.url;
  link.title = site.url;
  if (number <= KEY_COUNT) {
    const keys = page.usesOptionKey ? `⌥${number}` : `Ctrl+Alt+${number}`;
    link.append(create(document, "kbd", "site-key", keys));
  }
  const edit = create(document, "button", "site-edit");
  edit.dataset.edit = site.id;
  edit.setAttribute("aria-haspopup", "true");
  edit.setAttribute(
    "aria-label",
    translate("new-tab-edit-site", { name: site.name })
  );
  const item = create(document, "li", "site", link, edit);
  item.dataset.site = site.id;
  item.draggable = true;
  item.style.setProperty("--site-color", siteColor(site.url));
  return item;
}

function addItem(document, group, translate) {
  const icon = create(document, "span", "site-icon plus");
  const button = create(
    document,
    "button",
    "site-link",
    create(document, "span", "site-box", icon),
    create(
      document,
      "span",
      "site-texts",
      create(document, "span", "site-name", translate("new-tab-add"))
    )
  );
  button.dataset.add = group;
  button.setAttribute("aria-label", translate("new-tab-add-site"));
  const item = create(document, "li", "site add", button);
  item.dataset.site = `add-${group}`;
  return item;
}

function siteItems(document, page, translate) {
  return page.sites.map((site, index) =>
    siteItem(document, site, index + 1, page, translate)
  );
}

function createRing(document, page, translate) {
  const items = [
    ...siteItems(document, page, translate).slice(0, MOST_ON_RING),
    addItem(document, "", translate),
  ];
  items.forEach((item, index) =>
    item.style.setProperty("--angle", `${(index * 360) / items.length}deg`)
  );
  return create(document, "ul", "sites", ...items);
}

function createLists(document, page, translate) {
  const items = siteItems(document, page, translate);
  const groups = new Set(page.sites.map(({ group }) => group));
  const names = groups.size ? [...groups] : [""];
  const lists = names.map(name =>
    create(
      document,
      "section",
      "site-group",
      create(document, "h2", "", name || translate("new-tab-favourites")),
      create(
        document,
        "ul",
        "",
        ...items.filter((_item, index) => page.sites[index].group === name),
        addItem(document, name, translate)
      )
    )
  );
  return create(document, "div", "sites", ...lists);
}

export function createSites(document, page, translate) {
  if (page.design === "ring") {
    return createRing(document, page, translate);
  }
  if (page.design === "lists") {
    return createLists(document, page, translate);
  }
  return create(
    document,
    "ul",
    "sites",
    ...siteItems(document, page, translate),
    addItem(document, "", translate)
  );
}
