import { create } from "moz-src:///browser/components/meliodaslook/NewTabParts.sys.mjs";

const EDGE_GAP = 8;
const GROUPS_ID = "meliodas-site-groups";

export class NewTabMenu {
  #document;
  #translate;
  #ask;
  #panel = null;
  #opener = null;

  constructor(document, translate, ask) {
    this.#document = document;
    this.#translate = translate;
    this.#ask = ask;
    document.addEventListener("pointerdown", ({ target }) => {
      const isInside =
        this.#panel?.contains(target) || this.#opener?.contains(target);
      if (!isInside) {
        this.close();
      }
    });
    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && this.#panel) {
        const opener = this.#opener;
        this.close();
        opener.focus();
      }
    });
  }

  get opener() {
    return this.#opener;
  }

  close() {
    const panel = this.#panel;
    this.#panel = null;
    this.#opener?.removeAttribute("aria-expanded");
    this.#opener = null;
    if (!panel) {
      return;
    }
    panel.inert = true;
    const closing = panel.animate(
      [{}, { opacity: 0, transform: "translateY(-6px) scale(0.97)" }],
      this.#timing("--meliodas-closing")
    );
    closing.onfinish = () => panel.remove();
  }

  openChoices(opener, site, { design, sites }) {
    if (this.#opener === opener) {
      this.close();
      return;
    }
    const isColumn = design === "lists";
    const row =
      isColumn
        ? sites.filter(({ group }) => group === site.group)
        : sites;
    const index = row.findIndex(({ id }) => id === site.id);
    const moveTo = target => () =>
      this.#ask("Place", { id: site.id, targetId: target.id });
    const choices = [
      this.#choice("new-tab-edit", () =>
        this.openForm(opener, { design, sites, site })
      ),
      this.#choice(
        isColumn ? "new-tab-move-up" : "new-tab-move-left",
        row[index - 1] && moveTo(row[index - 1])
      ),
      this.#choice(
        isColumn ? "new-tab-move-down" : "new-tab-move-right",
        row[index + 1] && moveTo(row[index + 1])
      ),
      this.#choice("new-tab-remove", () =>
        this.#ask("Remove", { id: site.id })
      ),
    ];
    this.#open(opener, create(this.#document, "div", "choices", ...choices));
  }

  openForm(opener, { design, sites, site, group = "" }) {
    if (this.#opener === opener && !site) {
      this.close();
      return;
    }
    const address = this.#field("new-tab-address", "url", site?.url);
    address.querySelector("input").placeholder = "example.com";
    const name = this.#field("new-tab-name", "name", site?.name);
    const groupField = this.#field(
      "new-tab-group",
      "group",
      site?.group ?? group
    );
    groupField.hidden = design !== "lists";
    groupField.append(this.#knownGroups(sites));
    groupField.querySelector("input").setAttribute("list", GROUPS_ID);
    const problem = create(this.#document, "p", "problem");
    problem.setAttribute("role", "alert");
    const save = create(
      this.#document,
      "button",
      "save",
      this.#translate(site ? "new-tab-save" : "new-tab-add-site")
    );
    const form = create(
      this.#document,
      "form",
      "",
      address,
      name,
      groupField,
      problem,
      save
    );
    const valueOf = field => field.querySelector("input").value;
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const isSaved = await this.#ask(site ? "Edit" : "Add", {
        id: site?.id,
        address: valueOf(address),
        name: valueOf(name),
        group: valueOf(groupField),
      });
      problem.textContent = isSaved ? "" : this.#translate("new-tab-problem");
    });
    this.#open(opener, form);
  }

  #choice(textId, onChoose) {
    const button = create(
      this.#document,
      "button",
      "",
      this.#translate(textId)
    );
    button.disabled = !onChoose;
    button.addEventListener("click", onChoose);
    return button;
  }

  #field(textId, name, value = "") {
    const input = this.#document.createElement("input");
    input.type = "text";
    input.name = name;
    input.value = value;
    input.spellcheck = false;
    return create(
      this.#document,
      "label",
      "",
      create(this.#document, "span", "", this.#translate(textId)),
      input
    );
  }

  #knownGroups(sites) {
    const list = this.#document.createElement("datalist");
    list.id = GROUPS_ID;
    const groups = new Set(sites.map(({ group }) => group).filter(Boolean));
    for (const group of groups) {
      const option = this.#document.createElement("option");
      option.value = group;
      list.append(option);
    }
    return list;
  }

  #timing(duration) {
    const { body, defaultView } = this.#document;
    const style = defaultView.getComputedStyle(body);
    return {
      duration: parseFloat(style.getPropertyValue(duration)),
      easing: style.getPropertyValue("--meliodas-ease"),
    };
  }

  #open(opener, content) {
    this.close();
    const { body, defaultView } = this.#document;
    const panel = create(this.#document, "div", "site-menu", content);
    body.append(panel);
    const place = opener.getBoundingClientRect();
    const { offsetWidth, offsetHeight } = panel;
    const { innerWidth, innerHeight } = defaultView;
    const left = place.left + (place.width - offsetWidth) / 2;
    const farthest = innerWidth - offsetWidth - EDGE_GAP;
    const below = place.bottom + EDGE_GAP;
    const hasRoomBelow = below + offsetHeight + EDGE_GAP <= innerHeight;
    const top = hasRoomBelow ? below : place.top - offsetHeight - EDGE_GAP;
    panel.style.left = `${Math.max(EDGE_GAP, Math.min(left, farthest))}px`;
    panel.style.top = `${Math.max(EDGE_GAP, top)}px`;
    panel.animate(
      [{ opacity: 0, transform: "translateY(-6px) scale(0.97)" }, {}],
      this.#timing("--meliodas-smooth")
    );
    this.#panel = panel;
    this.#opener = opener;
    opener.setAttribute("aria-expanded", "true");
    panel.querySelector("input, button:enabled").focus();
  }
}
