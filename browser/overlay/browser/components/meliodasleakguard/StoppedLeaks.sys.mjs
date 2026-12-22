const stoppedByPage = new WeakMap();

function pageOf(browser) {
  return browser.browsingContext?.currentWindowGlobal;
}

export const StoppedLeaks = {
  add(browser, { company, kind, scrambled }) {
    const page = pageOf(browser);
    if (!page) {
      return;
    }
    const companies = stoppedByPage.get(page) ?? new Map();
    const stopped = companies.get(company) ?? new Map();
    stopped.set(`${kind} ${scrambled}`, { kind, scrambled });
    companies.set(company, stopped);
    stoppedByPage.set(page, companies);
  },

  list(browser) {
    const companies = stoppedByPage.get(pageOf(browser)) ?? new Map();
    return [...companies].map(([company, stopped]) => ({
      company,
      values: [...stopped.values()],
    }));
  },
};
