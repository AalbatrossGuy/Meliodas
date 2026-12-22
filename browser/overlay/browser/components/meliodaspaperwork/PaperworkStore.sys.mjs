import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";

const paperworkFile = new EncryptedFile("meliodas-paperwork.json");
const MAX_FILED = 5000;

export const PAPERWORK_CHANGED = "meliodas-paperwork:changed";

function filedKey({ shop, number }) {
  return `${shop}\n${number}`.toLowerCase();
}

export const PaperworkStore = {
  connection: null,
  filed: [],
  silencedSites: [],
  loading: null,
  pendingWrite: Promise.resolve(),

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    const { settings } = await paperworkFile.read();
    const saved = settings ? JSON.parse(settings) : {};
    this.connection = saved.connection ?? null;
    this.filed = saved.filed ?? [];
    this.silencedSites = saved.silencedSites ?? [];
  },

  save() {
    const { connection, filed, silencedSites } = this;
    const settings = JSON.stringify({ connection, filed, silencedSites });
    const write = () => paperworkFile.write({ settings });
    this.pendingWrite = this.pendingWrite.then(write, write);
    Services.obs.notifyObservers(null, PAPERWORK_CHANGED);
    return this.pendingWrite;
  },

  connect(connection) {
    this.connection = connection;
    return this.save();
  },

  disconnect() {
    this.connection = null;
    return this.save();
  },

  isSilenced(site) {
    return this.silencedSites.includes(site);
  },

  silence(site) {
    if (this.isSilenced(site)) {
      return undefined;
    }
    this.silencedSites.push(site);
    return this.save();
  },

  askEverywhere() {
    this.silencedSites = [];
    return this.save();
  },

  wasFiled(fields) {
    return Boolean(fields.number) && this.filed.includes(filedKey(fields));
  },

  rememberFiled(fields) {
    if (!fields.number || this.wasFiled(fields)) {
      return undefined;
    }
    this.filed = [...this.filed, filedKey(fields)].slice(-MAX_FILED);
    return this.save();
  },
};
