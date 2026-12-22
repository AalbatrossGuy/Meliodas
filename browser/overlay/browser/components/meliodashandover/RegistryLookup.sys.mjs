import {
  requestRecord,
  textOf,
} from "moz-src:///browser/components/meliodasdownloads/RecordRequest.sys.mjs";

const SERVERS_URL =
  "chrome://browser/content/meliodashandover/registry-servers.json";
const ANSWER_TYPE = "application/rdap+json";
const DAY_MS = 24 * 60 * 60 * 1000;
const TOO_MANY_REQUESTS = 429;
const ENDING_STATES = ["redemption period", "pending delete"];

function registrationDate({ events = [] }) {
  const registration = events.find(
    ({ eventAction }) => eventAction === "registration"
  );
  const date = Date.parse(registration?.eventDate);
  return date > 0 && date < Date.now() + DAY_MS ? date : 0;
}

function isEnding({ status = [] }) {
  return status.some(state => ENDING_STATES.includes(state));
}

function isRefused({ status }) {
  return status >= 400 && status < 500 && status !== TOO_MANY_REQUESTS;
}

export const RegistryLookup = {
  servers: {},
  hosts: new Set(),
  loading: null,

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    const response = await fetch(SERVERS_URL);
    this.servers = await response.json();
    this.hosts = new Set(
      Object.values(this.servers).map(address => new URL(address).hostname)
    );
  },

  serverFor(site) {
    const ending = site.split(".").at(-1);
    return Object.hasOwn(this.servers, ending) ? this.servers[ending] : "";
  },

  async find(site) {
    const server = this.serverFor(site);
    const record = await requestRecord(`${server}domain/${site}`, {
      accept: ANSWER_TYPE,
    });
    if (record && isRefused(record)) {
      return { registeredAt: 0, isEnding: false };
    }
    if (!record?.isFound) {
      return null;
    }
    const domain = JSON.parse(textOf(record));
    return { registeredAt: registrationDate(domain), isEnding: isEnding(domain) };
  },
};
