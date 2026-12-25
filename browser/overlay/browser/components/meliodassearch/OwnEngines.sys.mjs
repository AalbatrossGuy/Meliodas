const EVERYWHERE = { allRegionsAndLocales: true };
const WIKIPEDIA = /^wikipedia/;
const ICON_ROOT = "chrome://browser/content/meliodaslook/logos";
const SHOWN_PREF = "meliodas.search.ownEnginesShown";

const ENGINES = [
  {
    id: "ddg",
    name: "DuckDuckGo",
    aliases: ["duckduckgo", "ddg"],
    search: ["https://duckduckgo.com/", "q"],
    suggestions: ["https://ac.duckduckgo.com/ac/", "q", { type: "list" }],
  },
  {
    id: "google",
    name: "Google",
    aliases: ["google"],
    search: ["https://www.google.com/search", "q"],
    suggestions: [
      "https://www.google.com/complete/search",
      "q",
      { client: "firefox" },
    ],
  },
  {
    id: "bing",
    name: "Bing",
    aliases: ["bing"],
    search: ["https://www.bing.com/search", "q"],
    suggestions: ["https://www.bing.com/osjson.aspx", "query"],
  },
  {
    id: "brave",
    name: "Brave Search",
    aliases: ["brave"],
    search: ["https://search.brave.com/search", "q"],
    suggestions: ["https://search.brave.com/api/suggest", "q"],
    icon: `${ICON_ROOT}/brave-search.png`,
  },
  {
    id: "startpage",
    name: "Startpage",
    aliases: ["startpage"],
    search: ["https://www.startpage.com/sp/search", "query"],
  },
  {
    id: "ecosia",
    name: "Ecosia",
    aliases: ["ecosia"],
    search: ["https://www.ecosia.org/search", "q"],
    suggestions: ["https://ac.ecosia.org/autocomplete", "q", { type: "list" }],
  },
  {
    id: "qwant",
    name: "Qwant",
    aliases: ["qwant"],
    search: ["https://www.qwant.com/", "q"],
  },
];

function address([base, searchTermParamName, params = {}]) {
  return {
    base,
    searchTermParamName,
    params: Object.entries(params).map(([name, value]) => ({ name, value })),
  };
}

function engineRecord({ id, name, aliases, search, suggestions }) {
  const urls = { search: address(search) };
  if (suggestions) {
    urls.suggestions = address(suggestions);
  }
  return {
    recordType: "engine",
    identifier: id,
    base: { name, aliases, classification: "general", urls },
    variants: [{ environment: EVERYWHERE }],
  };
}

function isWikipedia({ recordType, identifier }) {
  return recordType === "engine" && WIKIPEDIA.test(identifier);
}

export function withOwnEngines(configuration) {
  const locales = configuration.filter(
    ({ recordType }) => recordType === "availableLocales"
  );
  const ids = ENGINES.map(({ id }) => id);
  return [
    ...locales,
    ...ENGINES.map(engineRecord),
    ...configuration.filter(isWikipedia),
    {
      recordType: "defaultEngines",
      globalDefault: ids[0],
      specificDefaults: [],
    },
    {
      recordType: "engineOrders",
      orders: [{ environment: EVERYWHERE, order: [...ids, "wikipedia*"] }],
    },
  ];
}

export function ownEngineIcon(engineId) {
  return ENGINES.find(({ id }) => id === engineId)?.icon ?? null;
}

export async function showOwnEnginesOnce(searchService) {
  if (Services.prefs.getBoolPref(SHOWN_PREF, false)) {
    return;
  }
  await searchService.init();
  for (const { name } of ENGINES) {
    const engine = searchService.getEngineByName(name);
    if (engine?.hidden) {
      engine.hidden = false;
    }
  }
  Services.prefs.setBoolPref(SHOWN_PREF, true);
}
