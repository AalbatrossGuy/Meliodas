import {
  requestService,
  ShelfError,
} from "moz-src:///browser/components/meliodasshelf/ServiceRequest.sys.mjs";
import { ShelfFiles } from "moz-src:///browser/components/meliodasshelf/ShelfFiles.sys.mjs";

const KILOBYTE = 1024;
const TEST_SIZE = 100 * KILOBYTE;
const PDF_START = "%PDF";
const BLANK_PDF = [
  "%PDF-1.4",
  "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj",
  "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj",
  "3 0 obj<</Type/Page/Parent 2 0 R/Resources<<>>/MediaBox[0 0 200 200]>>endobj",
  "xref",
  "0 4",
  "0000000000 65535 f ",
  "0000000009 00000 n ",
  "0000000052 00000 n ",
  "0000000101 00000 n ",
  "trailer<</Size 4/Root 1 0 R>>",
  "startxref",
  "178",
  "%%EOF",
].join("\n");
const FIXED_CHOICES = {
  grayscale: "false",
  linearize: "false",
  normalize: "false",
  optimizeLevel: "5",
};

async function startsLikePdf(path) {
  const start = await IOUtils.read(path, { maxBytes: PDF_START.length });
  return new TextDecoder().decode(start) === PDF_START;
}

export class PdfShrinker {
  constructor({ address, accessKey }) {
    this.root = `${address}/api/v1`;
    this.headers = { "X-API-KEY": accessKey };
  }

  compress(file, maxBytes, signal) {
    const form = new FormData();
    form.append("fileInput", file);
    form.append(
      "expectedOutputSize",
      `${Math.floor(maxBytes / KILOBYTE)}KB`
    );
    for (const [name, choice] of Object.entries(FIXED_CHOICES)) {
      form.append(name, choice);
    }
    return requestService(`${this.root}/misc/compress-pdf`, {
      method: "POST",
      headers: this.headers,
      body: form,
      signal,
    });
  }

  async check() {
    const blankPage = new File([BLANK_PDF], "blank.pdf", {
      type: "application/pdf",
    });
    const response = await this.compress(blankPage, TEST_SIZE);
    const start = (await response.text()).slice(0, PDF_START.length);
    if (start !== PDF_START) {
      throw new ShelfError("unexpected-answer");
    }
  }

  async shrink(path, maxBytes, { onProgress, signal }) {
    const file = await File.createFromFileName(path);
    const response = await this.compress(file, maxBytes, signal);
    const smaller = await ShelfFiles.save(response, PathUtils.filename(path), {
      onProgress,
      signal,
    });
    const [before, after] = await Promise.all(
      [path, smaller].map(async file => (await IOUtils.stat(file)).size)
    );
    const isUsable = after < before && (await startsLikePdf(smaller));
    const [kept, dropped] = isUsable ? [smaller, path] : [path, smaller];
    await ShelfFiles.discard(dropped);
    return kept;
  }
}
