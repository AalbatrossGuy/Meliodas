import {
  readerCopy,
  removeActiveParts,
} from "moz-src:///browser/components/meliodaspages/PageMarkup.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  ReaderMode: "moz-src:///toolkit/components/reader/ReaderMode.sys.mjs",
  setTimeout: "resource://gre/modules/Timer.sys.mjs",
});

const HTML = "http://www.w3.org/1999/xhtml";
const PICTURE_TYPE = "image/webp";
const QUALITIES = [0.7, 0.45, 0.25];
const MAX_WIDTH = 1000;
const MAX_PICTURES = 40;
const MAX_PICTURE_BYTES = 350 * 1024;
const MAX_TOTAL_BYTES = 6 * 1024 * 1024;
const MAX_TEXT_BYTES = 200 * 1024;
const MAX_ARTICLE_BYTES = 450 * 1024;
const MIN_ARTICLE_LENGTH = 400;
const PICTURE_WAIT_MS = 6000;

function startOf(text, maxBytes) {
  const { read } = new TextEncoder().encodeInto(text, new Uint8Array(maxBytes));
  return text.slice(0, read);
}

function byteLength(text) {
  return new TextEncoder().encode(text).length;
}

function timeLimit(milliseconds) {
  const { promise, resolve } = Promise.withResolvers();
  lazy.setTimeout(resolve, milliseconds, null);
  return promise;
}

export class PageCaptureChild extends JSWindowActorChild {
  receiveMessage({ name }) {
    switch (name) {
      case "PageCapture:Read":
        return this.read();
      case "PageCapture:ReadText":
        return this.readText();
    }
    return null;
  }

  async readText() {
    const article = await this.readArticle();
    const [visit] = this.contentWindow.performance.getEntriesByType(
      "navigation"
    );
    return { status: visit?.responseStatus ?? 0, article: article?.content };
  }

  async read() {
    const { document, contentWindow } = this;
    const text = document.body?.innerText ?? "";
    const root = document.documentElement;
    const article = await this.readArticle();
    const { content, pictures } = article
      ? await this.withPictures(article.content)
      : { content: "", pictures: [] };
    return {
      title: article?.title || document.title,
      byline: article?.byline ?? "",
      article: content,
      body: startOf(article?.textContent || text, MAX_TEXT_BYTES),
      pictures,
      width: contentWindow.innerWidth,
      height: Math.max(root.scrollHeight, contentWindow.innerHeight),
    };
  }

  async readArticle() {
    const article = await Promise.resolve(
      lazy.ReaderMode.parseDocument(readerCopy(this.document))
    ).catch(() => null);
    const isUseful =
      article?.textContent.trim().length >= MIN_ARTICLE_LENGTH &&
      byteLength(article.content) <= MAX_ARTICLE_BYTES;
    return isUseful ? article : null;
  }

  async withPictures(articleHtml) {
    const { body } = new DOMParser().parseFromString(articleHtml, "text/html");
    removeActiveParts(body);
    const images = [...body.querySelectorAll("img")];
    const deadline = timeLimit(PICTURE_WAIT_MS);
    const loaded = await Promise.all(
      images.map((image, index) =>
        index < MAX_PICTURES
          ? Promise.race([this.loadPicture(image.src), deadline])
          : null
      )
    );
    const pictures = [];
    let totalBytes = 0;
    for (const [index, image] of images.entries()) {
      const bytes = await this.shrink(loaded[index]);
      image.removeAttribute("src");
      if (!bytes || totalBytes + bytes.length > MAX_TOTAL_BYTES) {
        image.remove();
        continue;
      }
      totalBytes += bytes.length;
      const name = `picture-${pictures.length}`;
      image.setAttribute("data-picture", name);
      pictures.push({ name, bytes });
    }
    return { content: body.innerHTML, pictures };
  }

  async loadPicture(address) {
    if (!/^(https?|data):/.test(address)) {
      return null;
    }
    const picture = new this.contentWindow.Image();
    picture.src = address;
    try {
      await picture.decode();
      return picture;
    } catch {
      return null;
    }
  }

  async shrink(picture) {
    if (!picture?.naturalWidth || !picture.naturalHeight) {
      return null;
    }
    const scale = Math.min(1, MAX_WIDTH / picture.naturalWidth);
    const canvas = this.document.createElementNS(HTML, "canvas");
    canvas.width = Math.max(1, Math.round(picture.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(picture.naturalHeight * scale));
    canvas
      .getContext("2d")
      .drawImage(picture, 0, 0, canvas.width, canvas.height);
    for (const quality of QUALITIES) {
      const blob = await new Promise(resolve =>
        canvas.toBlob(resolve, PICTURE_TYPE, quality)
      );
      if (blob?.size <= MAX_PICTURE_BYTES) {
        return new Uint8Array(await blob.arrayBuffer());
      }
    }
    return null;
  }
}
