import {
  assess,
  MIN_SCORE,
} from "moz-src:///browser/components/meliodaspaperwork/ReceiptRules.sys.mjs";
import {
  readFields,
  showsCardNumber,
} from "moz-src:///browser/components/meliodaspaperwork/ReceiptFields.sys.mjs";

const MAX_TEXT_LENGTH = 60 * 1000;
const MAX_HEADINGS = 8;
const MAX_PDF_PAGES = 5;
const IDLE_TIMEOUT_MS = 3000;
const FIELDS =
  "input:not([type=hidden], [type=search], [type=checkbox]), textarea, select";
const PDF_WORDS =
  /invoice|receipt|rechnung|quittung|facture|reçu|factura|recibo|fattura|ricevuta|factuur|bon\b|領収書|請求書|रसीद|इनवॉइस/i;
const PDF_VIEWER = "resource://pdf.js";
const PDF_ADDRESS = /pdf|download|invoice|receipt/i;

export class PaperworkChild extends JSWindowActorChild {
  receiveMessage({ name }) {
    switch (name) {
      case "Paperwork:Assess":
        return this.assessWhenIdle();
      case "Paperwork:Read":
        return this.read();
      case "Paperwork:PdfText":
        return this.pdfText();
      case "Paperwork:PdfBytes":
        return this.pdfBytes();
    }
    return undefined;
  }

  async assessWhenIdle() {
    await new Promise(resolve =>
      this.contentWindow.requestIdleCallback(resolve, {
        timeout: IDLE_TIMEOUT_MS,
      })
    );
    if (!this.contentWindow || !this.document.body) {
      return null;
    }
    const page = await this.pageText();
    return assess(page) >= MIN_SCORE ? this.details(page) : null;
  }

  async read() {
    return this.details(await this.pageText());
  }

  get isPdf() {
    return this.document.nodePrincipal.originNoSuffix === PDF_VIEWER;
  }

  async pageText() {
    const { body, title } = this.document;
    if (this.isPdf) {
      const text = (await this.pdfText()) ?? "";
      return { text, headings: title, fieldCount: 0 };
    }
    const visibleHeadings = [...this.document.querySelectorAll("h1, h2")]
      .filter(heading => heading.checkVisibility())
      .slice(0, MAX_HEADINGS)
      .map(heading => heading.innerText);
    return {
      text: body.innerText.slice(0, MAX_TEXT_LENGTH),
      headings: [title, ...visibleHeadings].join("\n"),
      fieldCount: [...this.document.querySelectorAll(FIELDS)].filter(field =>
        field.checkVisibility()
      ).length,
    };
  }

  details(page) {
    return {
      fields: readFields({ ...page, shop: this.shopName() }),
      hasCardNumber: showsCardNumber(page.text),
      isPdf: this.isPdf,
      pdfAddress: this.isPdf ? "" : this.pdfAddress(),
    };
  }

  shopName() {
    const named = this.document.querySelector(
      "meta[property='og:site_name'], meta[name='application-name']"
    );
    return named?.content.trim().slice(0, 100) ?? "";
  }

  pdfAddress() {
    const link = [...this.document.querySelectorAll("a[href]")].find(
      anchor =>
        PDF_WORDS.test(anchor.innerText) &&
        PDF_ADDRESS.test(anchor.href) &&
        /^https?:$/.test(anchor.protocol)
    );
    return link?.href ?? "";
  }

  async openPdf() {
    const viewer =
      this.isPdf && this.contentWindow.wrappedJSObject.PDFViewerApplication;
    if (!viewer) {
      return null;
    }
    await viewer.initializedPromise;
    return viewer.pdfDocument;
  }

  async pdfBytes() {
    const pdf = await this.openPdf();
    const bytes = Cu.waiveXrays(await pdf.getData());
    return Uint8Array.from(bytes);
  }

  async pdfText() {
    const pdf = await this.openPdf();
    if (!pdf) {
      return null;
    }
    const pages = [];
    for (let page = 1; page <= Math.min(pdf.numPages, MAX_PDF_PAGES); page++) {
      const pdfPage = Cu.waiveXrays(await pdf.getPage(page));
      const content = Cu.waiveXrays(await pdfPage.getTextContent());
      const lines = Array.from(
        content.items,
        ({ str, hasEOL }) => (str ?? "") + (hasEOL ? "\n" : " ")
      );
      pages.push(lines.join(""));
    }
    return pages.join("\n").slice(0, MAX_TEXT_LENGTH);
  }
}
