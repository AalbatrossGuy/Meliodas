import { EncryptedFile } from "moz-src:///browser/components/meliodassync/EncryptedFile.sys.mjs";
import { PaperworkStore } from "moz-src:///browser/components/meliodaspaperwork/PaperworkStore.sys.mjs";

const shelfFile = new EncryptedFile("meliodas-shelf.json");
const EMPTY = { immich: null, seafile: null, stirling: null };

export const SHELF_CHANGED = "meliodas-shelf:changed";

export const ShelfStore = {
  connections: { ...EMPTY },
  loading: null,
  pendingWrite: Promise.resolve(),

  init() {
    return (this.loading ??= this.load());
  },

  async load() {
    await PaperworkStore.init();
    const { connections } = await shelfFile.read();
    this.connections = {
      ...EMPTY,
      ...(connections ? JSON.parse(connections) : {}),
    };
  },

  save() {
    const connections = JSON.stringify(this.connections);
    const write = () => shelfFile.write({ connections });
    this.pendingWrite = this.pendingWrite.then(write, write);
    Services.obs.notifyObservers(null, SHELF_CHANGED);
    return this.pendingWrite;
  },

  connect(service, connection) {
    this.connections[service] = connection;
    return this.save();
  },

  disconnect(service) {
    return this.connect(service, null);
  },

  addLibrary(address, library) {
    const current = this.connections.seafile;
    const others =
      current?.address === address
        ? current.libraries.filter(({ id }) => id !== library.id)
        : [];
    return this.connect("seafile", {
      address,
      libraries: [...others, library],
    });
  },

  removeLibrary(id) {
    const { address, libraries } = this.connections.seafile;
    const others = libraries.filter(library => library.id !== id);
    return this.connect(
      "seafile",
      others.length ? { address, libraries: others } : null
    );
  },

  get paperless() {
    return PaperworkStore.connection;
  },

  get hasShelves() {
    const { immich, seafile } = this.connections;
    return Boolean(immich || seafile || this.paperless);
  },

  addresses() {
    return Object.values(this.connections)
      .filter(Boolean)
      .map(({ address }) => address);
  },
};
