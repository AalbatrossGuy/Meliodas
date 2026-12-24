const PICTURE_TYPE = "image/webp";
const QUALITY = 0.82;
const TALLEST = 2;

export class ShelfPreviewChild extends JSWindowActorChild {
  receiveMessage({ name, data }) {
    if (name === "ShelfPreview:IsReady") {
      return Boolean(this.pdfReader?.getDocument);
    }
    return this.draw(data).catch(() => null);
  }

  async draw({ kind, bytes, width }) {
    return kind === "pdf"
      ? this.drawPdf(bytes, width)
      : this.drawPicture(bytes, width);
  }

  get page() {
    return Cu.waiveXrays(this.contentWindow);
  }

  get pdfReader() {
    return this.page.pdfjsLib;
  }

  canvasFor(width, height, scale) {
    const canvas = this.page.document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(
      1,
      Math.round(Math.min(height * scale, canvas.width * TALLEST))
    );
    return canvas;
  }

  async bytesOf(canvas) {
    const { promise, resolve } = Promise.withResolvers();
    canvas.toBlob(
      Cu.exportFunction(resolve, this.page),
      PICTURE_TYPE,
      QUALITY
    );
    const picture = await promise;
    return picture ? picture.arrayBuffer() : null;
  }

  async drawPdf(bytes, width) {
    const task = this.pdfReader.getDocument(
      Cu.cloneInto({ data: bytes, verbosity: 0 }, this.page)
    );
    try {
      const pdf = Cu.waiveXrays(await task.promise);
      const firstPage = Cu.waiveXrays(await pdf.getPage(1));
      const natural = firstPage.getViewport(
        Cu.cloneInto({ scale: 1 }, this.page)
      );
      const scale = width / natural.width;
      const canvas = this.canvasFor(natural.width, natural.height, scale);
      const options = new this.page.Object();
      options.canvas = canvas;
      options.viewport = firstPage.getViewport(
        Cu.cloneInto({ scale }, this.page)
      );
      options.intent = "print";
      await firstPage.render(options).promise;
      return await this.bytesOf(canvas);
    } finally {
      task.destroy();
    }
  }

  async drawPicture(bytes, width) {
    const { page } = this;
    const parts = Cu.cloneInto([bytes], page);
    const picture = await page.createImageBitmap(new page.Blob(parts));
    const scale = Math.min(1, width / picture.width);
    const canvas = this.canvasFor(picture.width, picture.height, scale);
    canvas
      .getContext("2d")
      .drawImage(
        picture,
        0,
        0,
        canvas.width,
        Math.round(picture.height * scale)
      );
    picture.close();
    return this.bytesOf(canvas);
  }
}
