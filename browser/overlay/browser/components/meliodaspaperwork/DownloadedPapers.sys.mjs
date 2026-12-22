import { pdfText } from "moz-src:///browser/components/meliodaspaperwork/PdfText.sys.mjs";
import {
  assess,
  MIN_SCORE,
} from "moz-src:///browser/components/meliodaspaperwork/ReceiptRules.sys.mjs";
import {
  readFields,
  showsCardNumber,
} from "moz-src:///browser/components/meliodaspaperwork/ReceiptFields.sys.mjs";

const lazy = {};
ChromeUtils.defineESModuleGetters(lazy, {
  Downloads: "resource://gre/modules/Downloads.sys.mjs",
});

const MAX_PDF_BYTES = 30 * 1024 * 1024;

function isPdf({ contentType, target }) {
  return contentType === "application/pdf" || /\.pdf$/i.test(target.path);
}

async function readPaper({ source, target }) {
  const text = await pdfText(target.path);
  const headings = PathUtils.filename(target.path);
  const page = { text, headings, fieldCount: 0 };
  if (assess(page) < MIN_SCORE) {
    return null;
  }
  return {
    path: target.path,
    address: source.url,
    fields: readFields({ ...page, shop: "" }),
    hasCardNumber: showsCardNumber(text),
    pdfAddress: "",
  };
}

export class DownloadedPapers {
  constructor(onPaper) {
    this.onPaper = onPaper;
    this.handled = new WeakSet();
  }

  async start() {
    this.list = await lazy.Downloads.getList(lazy.Downloads.PUBLIC);
    await this.list.addView(this);
  }

  stop() {
    this.list?.removeView(this);
  }

  onDownloadAdded(download) {
    if (download.succeeded) {
      this.handled.add(download);
    }
  }

  onDownloadChanged(download) {
    if (!download.succeeded || this.handled.has(download)) {
      return;
    }
    this.handled.add(download);
    if (isPdf(download) && download.target.size <= MAX_PDF_BYTES) {
      readPaper(download)
        .then(paper => paper && this.onPaper(paper))
        .catch(console.error);
    }
  }
}
