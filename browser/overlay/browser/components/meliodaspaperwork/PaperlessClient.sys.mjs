const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const API_VERSIONS = [10, 9];
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];
const POLL_INTERVAL_MS = 1500;
const POLL_LIMIT_MS = 90 * 1000;
const NUMBER_FIELD = { name: "Number", data_type: "string" };
const TOTAL_FIELD = { name: "Total", data_type: "monetary" };
const TAG_NAMES = { receipt: "receipt", invoice: "invoice" };
const MAX_NAME_LENGTH = 128;
const UNSUPPORTED_VERSION = 406;

export class PaperlessError extends Error {
  constructor(reason, detail = "") {
    super(`Paperless: ${reason} ${detail}`.trim());
    this.reason = reason;
  }
}

function pause(delayMs) {
  return new Promise(resolve => lazy.setTimeout(resolve, delayMs));
}

function shorten(text) {
  return text.slice(0, MAX_NAME_LENGTH);
}

function reasonFor(status) {
  if (status === 401) {
    return "wrong-key";
  }
  if (status === 403) {
    return "not-allowed";
  }
  return status === 413 ? "too-large" : "refused";
}

export function cleanAddress(text) {
  const typed = text.trim();
  const url = URL.parse(/^\w+:\/\//.test(typed) ? typed : `https://${typed}`);
  const isSafe =
    url?.protocol === "https:" ||
    (url?.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname));
  return isSafe ? url.origin + url.pathname.replace(/\/+$/, "") : "";
}

export class PaperlessClient {
  constructor({ address, accessKey }) {
    this.address = address;
    this.accessKey = accessKey;
    this.version = API_VERSIONS[0];
  }

  async send(path, options = {}) {
    let response;
    try {
      response = await fetch(this.address + path, {
        ...options,
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        headers: {
          ...options.headers,
          Accept: `application/json; version=${this.version}`,
          Authorization: `Token ${this.accessKey}`,
        },
      });
    } catch {
      throw new PaperlessError("unreachable");
    }
    if (
      response.status === UNSUPPORTED_VERSION &&
      this.version !== API_VERSIONS.at(-1)
    ) {
      this.version = API_VERSIONS.at(-1);
      return this.send(path, options);
    }
    if (!response.ok) {
      throw new PaperlessError(reasonFor(response.status));
    }
    try {
      return await response.json();
    } catch {
      throw new PaperlessError("not-paperless");
    }
  }

  async idOf(collection, entry) {
    const name = encodeURIComponent(entry.name);
    const { results } = await this.send(
      `/api/${collection}/?name__iexact=${name}&page_size=1000`
    );
    const existing = results?.find(
      result => result.name.toLowerCase() === entry.name.toLowerCase()
    );
    if (existing) {
      return existing.id;
    }
    const created = await this.send(`/api/${collection}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    });
    return created.id;
  }

  tagId(kind) {
    return this.idOf("tags", { name: TAG_NAMES[kind] });
  }

  async check() {
    await this.tagId("receipt");
    await this.tagId("invoice");
    await this.idOf("custom_fields", NUMBER_FIELD);
    await this.idOf("custom_fields", TOTAL_FIELD);
    await this.send("/api/correspondents/?page_size=1");
  }

  async customFields({ number, amount, currency }) {
    const values = {};
    if (number) {
      values[await this.idOf("custom_fields", NUMBER_FIELD)] = shorten(number);
    }
    if (amount) {
      values[await this.idOf("custom_fields", TOTAL_FIELD)] =
        currency + Number(amount).toFixed(2);
    }
    return values;
  }

  async upload({ bytes, title, fields }) {
    const form = new FormData();
    form.append(
      "document",
      new Blob([bytes], { type: "application/pdf" }),
      `${title.replace(/[^\p{L}\p{N} ._-]+/gu, " ").trim()}.pdf`
    );
    form.append("title", shorten(title));
    form.append("tags", await this.tagId(fields.kind));
    if (fields.date) {
      form.append("created", fields.date);
    }
    if (fields.shop) {
      form.append(
        "correspondent",
        await this.idOf("correspondents", { name: shorten(fields.shop) })
      );
    }
    const values = await this.customFields(fields);
    if (Object.keys(values).length) {
      form.append("custom_fields", JSON.stringify(values));
    }
    const taskId = await this.send("/api/documents/post_document/", {
      method: "POST",
      body: form,
    });
    return this.waitFor(taskId);
  }

  async waitFor(taskId) {
    const deadline = Date.now() + POLL_LIMIT_MS;
    while (Date.now() < deadline) {
      const reply = await this.send(
        `/api/tasks/?task_id=${encodeURIComponent(taskId)}`
      ).catch(error => {
        if (error.reason === "not-allowed") {
          return null;
        }
        throw error;
      });
      if (!reply) {
        return "sent";
      }
      const [task] = reply.results ?? reply;
      const status = task?.status?.toLowerCase();
      if (status === "success") {
        return "filed";
      }
      if (status === "failure" || status === "revoked") {
        throw new PaperlessError("not-accepted");
      }
      await pause(POLL_INTERVAL_MS);
    }
    return "sent";
  }
}
