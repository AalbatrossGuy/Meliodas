function secretDecoderRing() {
  return Cc["@mozilla.org/security/sdr;1"].getService(
    Ci.nsISecretDecoderRing
  );
}

export class EncryptedFile {
  constructor(fileName) {
    this.fileName = fileName;
  }

  get path() {
    return PathUtils.join(PathUtils.profileDir, this.fileName);
  }

  async read() {
    if (!(await IOUtils.exists(this.path))) {
      return {};
    }
    const sealed = await IOUtils.readJSON(this.path);
    const names = Object.keys(sealed);
    const values = await secretDecoderRing().asyncDecryptStrings(
      names.map(name => sealed[name])
    );
    return Object.fromEntries(names.map((name, index) => [name, values[index]]));
  }

  async write(texts) {
    const names = Object.keys(texts);
    const values = await secretDecoderRing().asyncEncryptStrings(
      names.map(name => texts[name])
    );
    const sealed = Object.fromEntries(
      names.map((name, index) => [name, values[index]])
    );
    await IOUtils.writeJSON(this.path, sealed, {
      tmpPath: `${this.path}.tmp`,
    });
  }

  remove() {
    return IOUtils.remove(this.path, { ignoreAbsent: true });
  }
}
