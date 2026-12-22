const ENGINE_NAME = "\u00b5Block";
const LOGGER_OWNER = "meliodas-site-fixer";
const LOGGER_IDLE_MS = 25 * 1000;
const NEEDED_FUNCTIONS = [
  "appendUserFilters",
  "clearInMemoryFilters",
  "loadFilterLists",
  "saveWhitelist",
  "toggleTrustedStatus",
];
const NEEDED_CHANNELS = ["dashboard", "loggerUI"];

function plainCopy(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function difference(items, excluded) {
  return items.filter(item => !excluded.includes(item));
}

export class HawkControlChild extends JSWindowActorChild {
  ownRules = [];
  ownFilters = [];
  ownTrusted = [];
  lastLogRead = 0;
  protectsChanges = false;

  get page() {
    return this.contentWindow.wrappedJSObject;
  }

  get engine() {
    return this.page[ENGINE_NAME];
  }

  get messaging() {
    return this.page.vAPI?.messaging;
  }

  receiveMessage({ name, data }) {
    switch (name) {
      case "Hawk:Status":
        return this.status(data);
      case "Hawk:Apply":
        return this.apply(data);
      case "Hawk:Persist":
        return this.persist(data);
      case "Hawk:Forget":
        return this.forget(data);
      case "Hawk:ReadLog":
        return this.readLog(data);
      case "Hawk:CloseLog":
        return this.ask("loggerUI", {
          what: "releaseView",
          ownerId: LOGGER_OWNER,
        });
      case "Hawk:ListNames":
        return this.listNames(data);
    }
    return undefined;
  }

  async ask(channel, message) {
    const { messaging } = this;
    const handler = channel
      ? messaging.listeners.get(channel).fn
      : messaging.defaultHandler;
    const reply = await handler(
      Cu.cloneInto(message, this.contentWindow),
      Cu.cloneInto({}, this.contentWindow)
    );
    if (reply === messaging.UNHANDLED) {
      throw new Error(`uBlock Origin no longer handles ${message.what}`);
    }
    return plainCopy(reply);
  }

  isSupported() {
    const { engine, messaging } = this;
    return (
      Boolean(engine) &&
      NEEDED_FUNCTIONS.every(name => typeof engine[name] === "function") &&
      typeof engine.trustedSites?.toggle === "function" &&
      Array.isArray(engine.inMemoryFilters) &&
      typeof messaging?.defaultHandler === "function" &&
      NEEDED_CHANNELS.every(name => messaging.listeners.has(name))
    );
  }

  async status({ url }) {
    if (!this.engine) {
      return { ready: false };
    }
    await this.engine.isReadyPromise;
    if (!this.isSupported()) {
      return {
        ready: true,
        supported: false,
        canTrust: typeof this.engine.toggleTrustedStatus === "function",
      };
    }
    const userFilters = await this.ask("dashboard", { what: "readUserFilters" });
    return {
      ready: true,
      supported: true,
      canTrust: true,
      trusted: Boolean(url) && this.engine.trustedSites.isTrusted(url),
      userFiltersEnabled: userFilters.enabled,
    };
  }

  changeRules(permanent, toAdd, toRemove) {
    return this.ask("dashboard", {
      what: "modifyRuleset",
      permanent,
      toAdd: toAdd.join("\n"),
      toRemove: toRemove.join("\n"),
    });
  }

  protectOwnChanges() {
    if (this.protectsChanges) {
      return;
    }
    this.protectsChanges = true;
    this.engine.clearInMemoryFilters = Cu.exportFunction(() => {
      this.setInMemoryFilters(this.ownFilters);
      this.engine.loadFilterLists();
    }, this.contentWindow);
    const saveWhitelist = this.engine.saveWhitelist;
    this.engine.saveWhitelist = Cu.exportFunction(() => {
      this.toggleOwnTrusted(false);
      saveWhitelist.call(this.engine);
      this.toggleOwnTrusted(true);
    }, this.contentWindow);
  }

  toggleOwnTrusted(state) {
    for (const url of this.ownTrusted) {
      this.engine.trustedSites.toggle(url, "", state);
    }
  }

  setInMemoryFilters(filters) {
    this.engine.inMemoryFilters = Cu.cloneInto(filters, this.contentWindow);
    this.engine.inMemoryFiltersCompiled = "";
  }

  replaceFilters(filters) {
    if (filters.join("\n") === this.ownFilters.join("\n")) {
      return false;
    }
    const others = difference(
      plainCopy(this.engine.inMemoryFilters),
      this.ownFilters
    );
    this.ownFilters = filters;
    this.setInMemoryFilters([...others, ...filters]);
    return true;
  }

  replaceTrusted(urls) {
    const { trustedSites } = this.engine;
    const added = difference(urls, this.ownTrusted).filter(
      url => trustedSites.toggle(url, "", true) === 1
    );
    const removed = difference(this.ownTrusted, urls);
    for (const url of removed) {
      trustedSites.toggle(url, "", false);
    }
    this.ownTrusted = [...difference(this.ownTrusted, removed), ...added];
    return added.length + removed.length > 0;
  }

  async apply({ rules, filters, trusted }) {
    this.protectOwnChanges();
    await this.changeRules(
      false,
      difference(rules, this.ownRules),
      difference(this.ownRules, rules)
    );
    this.ownRules = rules;
    const filtersChanged = this.replaceFilters(filters);
    const trustChanged = this.replaceTrusted(trusted);
    const pageScriptsReset = filtersChanged || trustChanged;
    if (pageScriptsReset) {
      await this.engine.loadFilterLists();
    }
    return { pageScriptsReset };
  }

  async persist({ rules, filters, trusted }) {
    if (rules.length) {
      await this.changeRules(true, rules, []);
      await this.changeRules(false, rules, []);
    }
    for (const url of trusted) {
      this.engine.toggleTrustedStatus(url, "", true);
    }
    if (!filters.length) {
      return;
    }
    const { content, enabled } = await this.ask("dashboard", {
      what: "readUserFilters",
    });
    const missing = difference(filters, content.split("\n"));
    if (enabled && missing.length) {
      await this.engine.appendUserFilters(missing.join("\n"));
    }
  }

  async forget({ rules, filters, trusted }) {
    if (rules.length) {
      await this.changeRules(true, [], rules);
      await this.changeRules(false, [], rules);
    }
    for (const url of trusted) {
      this.engine.toggleTrustedStatus(url, "", false);
    }
    if (!filters.length) {
      return;
    }
    const userFilters = await this.ask("dashboard", { what: "readUserFilters" });
    const lines = userFilters.content.split("\n");
    const kept = difference(lines, filters);
    if (kept.length < lines.length) {
      await this.ask("dashboard", {
        what: "writeUserFilters",
        content: kept.join("\n"),
        enabled: userFilters.enabled,
        trusted: userFilters.trusted,
      });
      await this.engine.loadFilterLists();
    }
  }

  async readLog({ tabId }) {
    const pageScriptsReset = Date.now() - this.lastLogRead > LOGGER_IDLE_MS;
    this.lastLogRead = Date.now();
    const { unavailable, entries = [] } = await this.ask("loggerUI", {
      what: "readAll",
      ownerId: LOGGER_OWNER,
    });
    if (unavailable) {
      return { busy: true, pageScriptsReset, entries: [] };
    }
    return {
      busy: false,
      pageScriptsReset,
      entries: entries
        .filter(Boolean)
        .map(entry => JSON.parse(entry))
        .filter(entry => entry.tabId === tabId && entry.filter)
        .map(({ realm, type, url, filter }) => ({ realm, type, url, filter })),
    };
  }

  async listNames({ rawFilter }) {
    const lists = await this.ask("", { what: "listsFromNetFilter", rawFilter });
    return Object.values(lists ?? {})
      .flat()
      .map(({ title }) => title);
  }
}
