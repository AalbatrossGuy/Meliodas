import { DraftStore } from "moz-src:///browser/components/meliodaseditor/DraftStore.sys.mjs";
import { SyncSettings } from "moz-src:///browser/components/meliodassync/SyncSettings.sys.mjs";

const STATE_FILE = "sync-state.sealed";
const MAX_SYNCED_BYTES = 500 * 1000;
const MAX_BYTES_PER_UNIT = 3;
const MAX_SEALED_BYTES = 6 * MAX_SYNCED_BYTES + 10000;
const MAX_ANCESTORS = 50;
const DRAFT_ID = /^[0-9a-f-]{36}$/;
const CONTENT_FIELDS = [
  "name",
  "language",
  "lineBreak",
  "source",
  "gitea",
  "text",
];

function newId() {
  return Services.uuid.generateUUID().toString().slice(1, -1);
}

function contentOf(draft) {
  return Object.fromEntries(
    CONTENT_FIELDS.map(field => [
      field,
      draft[field] ?? (field === "gitea" ? null : ""),
    ])
  );
}

async function fingerprintOf(draft) {
  const bytes = new TextEncoder().encode(JSON.stringify(contentOf(draft)));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return new Uint8Array(digest).toHex();
}

const LINE_BREAKS = ["\n", "\r\n", "\r", "mixed"];

function isOptional(value, isValid) {
  return value === undefined || value === null || isValid(value);
}

function isGiteaPlace(place) {
  return (
    typeof place === "object" &&
    ["repository", "branch", "path"].every(
      name => typeof place[name] === "string"
    )
  );
}

function hasValidExtras({ lineBreak, source, gitea }) {
  return (
    isOptional(lineBreak, value => LINE_BREAKS.includes(value)) &&
    isOptional(source, value => typeof value === "string") &&
    isOptional(gitea, isGiteaPlace)
  );
}

function isValidRemote(id, fields) {
  return (
    hasValidExtras(fields) &&
    DRAFT_ID.test(id) &&
    ["text", "name", "language", "revision"].every(
      field => typeof fields[field] === "string"
    ) &&
    Array.isArray(fields.ancestors)
  );
}

function nameWithDevice(name) {
  const device = `(${SyncSettings.deviceName})`;
  if (name.includes(device)) {
    return name;
  }
  const dot = name.lastIndexOf(".");
  return dot > 0
    ? `${name.slice(0, dot)} ${device}${name.slice(dot)}`
    : `${name} ${device}`.trim();
}

export function isTooLargeToSync(text) {
  return (
    text.length * MAX_BYTES_PER_UNIT > MAX_SYNCED_BYTES &&
    new TextEncoder().encode(text).length > MAX_SYNCED_BYTES
  );
}

export class DraftSync {
  static async start(page, { isFirstTime }) {
    const sync = new DraftSync(page);
    const stored = await DraftStore.loadDrafts({ maxBytes: MAX_SEALED_BYTES });
    const live = page?.liveDrafts() ?? { drafts: [], skippedIds: [] };
    sync.drafts = new Map(
      [...stored.drafts, ...live.drafts]
        .filter(({ path }) => !path)
        .map(draft => [draft.id, draft])
    );
    sync.skippedIds = new Set([...stored.skippedIds, ...live.skippedIds]);
    sync.openIds = new Set(
      page
        ? live.drafts.map(({ id }) => id)
        : (await DraftStore.loadSession()).openIds
    );
    sync.states = isFirstTime ? {} : await DraftStore.loadSyncState(STATE_FILE);
    return sync;
  }

  constructor(page) {
    this.page = page;
  }

  isLive(id) {
    return Boolean(this.page) && this.openIds.has(id);
  }

  saveStates() {
    return DraftStore.write(STATE_FILE, this.states);
  }

  async receive(id, fields) {
    if (fields.deleted) {
      await this.receiveRemoval(id);
      return;
    }
    const known = this.states[id];
    if (!isValidRemote(id, fields) || fields.revision === known?.revision) {
      return;
    }
    const { revision, ancestors } = fields;
    const remote = { ...contentOf(fields), id, updatedAt: fields.updatedAt };
    const fingerprint = await fingerprintOf(remote);
    if (this.skippedIds.has(id)) {
      return;
    }
    const local = this.drafts.get(id);
    this.states[id] = { revision, ancestors, fingerprint };
    if (!local) {
      await this.store({ ...remote, isElsewhere: true });
      return;
    }
    const localFingerprint = await fingerprintOf(local);
    if (localFingerprint === fingerprint) {
      return;
    }
    const isOutdated =
      localFingerprint === known?.fingerprint &&
      ancestors.includes(known.revision);
    if (isOutdated && (await this.replace(local, remote))) {
      return;
    }
    await this.keepBoth(local, remote);
  }

  async receiveRemoval(id) {
    const local = this.drafts.get(id);
    const known = this.states[id];
    delete this.states[id];
    if (!local || !known) {
      return;
    }
    const isUntouched =
      !this.openIds.has(id) &&
      (await fingerprintOf(local)) === known.fingerprint;
    if (isUntouched) {
      this.drafts.delete(id);
      await DraftStore.removeDraft(id);
      this.page?.draftRemoved(id);
    }
  }

  async store(draft) {
    this.drafts.set(draft.id, draft);
    await DraftStore.saveDraft(draft);
    this.page?.draftStored(draft);
  }

  async replace(local, remote) {
    if (this.isLive(local.id)) {
      const isReplaced = this.page.replaceDraft(local, remote);
      if (isReplaced) {
        this.drafts.set(local.id, { ...local, ...remote });
      }
      return isReplaced;
    }
    await this.store(this.merged(local, remote));
    return true;
  }

  merged(local, remote) {
    return this.openIds.has(local.id)
      ? { ...local, ...remote }
      : { ...remote, isElsewhere: true };
  }

  async keepBoth(local, remote) {
    const own = {
      ...local,
      id: newId(),
      name: nameWithDevice(local.name),
    };
    if (this.isLive(local.id)) {
      const live = this.page.keepBothDrafts(own, remote, local.id);
      this.openIds.add(own.id);
      this.drafts.set(own.id, live);
      this.drafts.set(remote.id, remote);
      return;
    }
    await this.store(own);
    await this.store(this.merged(local, remote));
  }

  async outgoing() {
    const changed = [];
    for (const [id, draft] of this.drafts) {
      const isSyncable = draft.text && !isTooLargeToSync(draft.text);
      const fingerprint = isSyncable && (await fingerprintOf(draft));
      const known = this.states[id];
      const isNew = ![known?.fingerprint, known?.refused].includes(fingerprint);
      if (isSyncable && isNew) {
        const revision = newId();
        const ancestors = known?.revision
          ? [known.revision, ...known.ancestors].slice(0, MAX_ANCESTORS)
          : [];
        changed.push({
          id,
          state: { revision, ancestors, fingerprint },
          fields: {
            ...contentOf(draft),
            revision,
            ancestors,
            updatedAt: draft.updatedAt,
          },
        });
      }
    }
    const removed = Object.keys(this.states)
      .filter(id => !this.drafts.has(id) && !this.skippedIds.has(id))
      .filter(id => this.states[id].revision)
      .map(id => ({ id, state: null, fields: { deleted: true } }));
    return [...changed, ...removed];
  }

  refused({ id, state }) {
    this.states[id] = { ...this.states[id], refused: state.fingerprint };
    this.page?.draftRefused(id);
  }

  sent({ id, state }) {
    if (state) {
      this.states[id] = state;
    } else {
      delete this.states[id];
    }
  }
}
