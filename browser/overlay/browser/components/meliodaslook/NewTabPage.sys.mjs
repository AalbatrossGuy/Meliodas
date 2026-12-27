import { NewTabClock } from "moz-src:///browser/components/meliodaslook/NewTabClock.sys.mjs";
import { NewTabMenu } from "moz-src:///browser/components/meliodaslook/NewTabMenu.sys.mjs";
import {
  createSites,
  siteIcon,
} from "moz-src:///browser/components/meliodaslook/NewTabParts.sys.mjs";

const RESOURCE = "browser/meliodasNewTab.ftl";

function placesOf(container) {
  return new Map(
    [...container.querySelectorAll("[data-site]")].map(item => [
      item.dataset.site,
      item.getBoundingClientRect(),
    ])
  );
}

function hasOnlyNewIcons(before, shown) {
  const withoutIcons = page => JSON.stringify({ ...page, icons: null });
  return Boolean(before) && withoutIcons(before) === withoutIcons(shown);
}

export class NewTabPage {
  #document;
  #ask;
  #menu;
  #clock;
  #top;
  #sites;
  #shown = null;
  #dragged = null;

  constructor(document, ask) {
    this.#document = document;
    this.#ask = ask;
    const l10n = new Localization([RESOURCE], true);
    this.translate = (id, args) => l10n.formatValueSync(id, args);
    this.#top = document.createElement("div");
    this.#top.id = "meliodas-new-tab-top";
    this.#sites = document.createElement("div");
    this.#sites.id = "meliodas-new-tab-sites";
    this.#menu = new NewTabMenu(document, this.translate, ask);
    this.#clock = new NewTabClock(document, this.translate);
    this.#top.append(this.#clock.greeting);
    const root = document.getElementById("root");
    root.before(this.#top);
    root.after(this.#sites);
    document.body.addEventListener("click", event => this.#onClick(event));
    document.body.addEventListener("dragstart", event => this.#onDrag(event));
    document.body.addEventListener("dragover", event => this.#onDragOver(event));
    document.body.addEventListener("drop", event => this.#onDrop(event));
  }

  show(shown) {
    const before = this.#shown;
    const isSame = JSON.stringify(before) === JSON.stringify(shown);
    if (isSame) {
      return;
    }
    this.#shown = shown;
    if (hasOnlyNewIcons(before, shown)) {
      this.#showIcons(before.icons);
      return;
    }
    this.#clock.show(shown);
    const hasNewSites =
      JSON.stringify(before?.sites) !== JSON.stringify(shown.sites);
    const hasNewDesign = before?.design !== shown.design;
    const place = this.#focusedPlace();
    if (before?.icons && (hasNewSites || hasNewDesign)) {
      this.#menu.close();
      this.#glide(!hasNewDesign);
    } else {
      this.#render();
    }
    this.#returnFocus(place);
  }

  #showIcons(before) {
    const { icons, sites } = this.#shown;
    for (const item of this.#items) {
      const site = sites.find(({ id }) => id === item.dataset.site);
      const hasNewIcon =
        site &&
        JSON.stringify(before?.[site.id]) !== JSON.stringify(icons[site.id]);
      if (hasNewIcon) {
        item
          .querySelector(".site-box")
          .replaceWith(siteIcon(this.#document, site, icons));
      }
    }
  }

  get #items() {
    return [...this.#document.querySelectorAll("[data-site]")];
  }

  #focusedPlace() {
    const holder = this.#menu.opener ?? this.#document.activeElement;
    const item = holder?.closest("[data-site]");
    return (
      item && {
        id: item.dataset.site,
        index: this.#items.indexOf(item),
        part: holder.matches("[data-edit]") ? ".site-edit" : ".site-link",
      }
    );
  }

  #returnFocus(place) {
    if (!place) {
      return;
    }
    const items = this.#items;
    const item =
      items.find(({ dataset }) => dataset.site === place.id) ??
      items[place.index] ??
      items.at(-1);
    const target = item?.querySelector(place.part) ?? item?.firstElementChild;
    target?.focus({ preventScroll: true });
  }

  #render() {
    const { design, showsSites } = this.#shown;
    const { body } = this.#document;
    const isRing = design === "ring" && showsSites;
    const list = showsSites
      ? [createSites(this.#document, this.#shown, this.translate)]
      : [];
    body.setAttribute("meliodas-design", design);
    body.toggleAttribute("meliodas-ring", isRing);
    this.#top.replaceChildren(
      this.#clock.greeting,
      ...(isRing ? list : [])
    );
    this.#sites.replaceChildren(...(isRing ? [] : list));
  }

  #glide(isSameDesign) {
    const { body, defaultView } = this.#document;
    const before = placesOf(body);
    this.#render();
    const style = defaultView.getComputedStyle(body);
    const timing = {
      duration: parseFloat(style.getPropertyValue("--meliodas-smooth")),
      easing: style.getPropertyValue("--meliodas-ease"),
    };
    for (const item of body.querySelectorAll("[data-site]")) {
      const from = isSameDesign && before.get(item.dataset.site);
      const to = item.getBoundingClientRect();
      item.animate(
        from
          ? [
              { translate: `${from.left - to.left}px ${from.top - to.top}px` },
              { translate: "0 0" },
            ]
          : [{ opacity: 0 }, { opacity: 1 }],
        timing
      );
    }
  }

  #siteOf(target) {
    const id = target.closest?.("[data-site]")?.dataset.site;
    return this.#shown.sites.find(site => site.id === id);
  }

  #onClick(event) {
    const { target } = event;
    const adder = target.closest("[data-add]");
    const editor = target.closest("[data-edit]");
    if (!adder && !editor) {
      return;
    }
    event.preventDefault();
    const { design, sites } = this.#shown;
    if (adder) {
      this.#menu.openForm(adder, { design, sites, group: adder.dataset.add });
    } else {
      this.#menu.openChoices(editor, this.#siteOf(editor), { design, sites });
    }
  }

  #onDrag(event) {
    const site = this.#siteOf(event.target);
    this.#dragged = site?.id ?? null;
  }

  #onDragOver(event) {
    if (this.#dragged && this.#siteOf(event.target)) {
      event.preventDefault();
    }
  }

  #onDrop(event) {
    const target = this.#siteOf(event.target);
    if (this.#dragged && target) {
      event.preventDefault();
      this.#ask("Place", {
        id: this.#dragged,
        targetId: target.id,
        joinsGroup: this.#shown.design === "lists",
      });
    }
    this.#dragged = null;
  }
}
